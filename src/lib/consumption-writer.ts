// COUCHE D'ÉCRITURE COMMUNE DES CONSOMMATIONS (phase 02).
//
// Les 5 modes de collecte (import PDF, saisie manuelle, export espace client, API simulée…)
// écrivent TOUS par `saveConsumption`. Chaque mode n'a donc qu'à produire une liste de
// mois { month, kwh } : il ne touche jamais directement aux tables Consumption / ConsumptionMonth.
// C'est ce qui permet de développer les modes en parallèle sans se marcher dessus.
//
// Règles (décision D4 dans docs/DECISIONS.md) :
//  - une seule ligne Consumption par (EFA, année, énergie) ;
//  - chaque mois garde sa propre `source` ;
//  - une valeur DÉJÀ VALIDÉE par l'utilisateur n'est jamais écrasée par une valeur non validée.
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { CONSUMPTION_SOURCES, ENERGY_TYPES, MIN_YEAR, maxYear } from "@/lib/domain";

export const monthInputSchema = z.object({
  month: z.number().int().min(1).max(12),
  kwh: z.number().finite().min(0),
  confidence: z.number().min(0).max(1).nullable().optional(), // score OCR, si le mode en fournit un
});

export const saveConsumptionSchema = z.object({
  efaId: z.string().min(1),
  year: z.number().int().min(MIN_YEAR).max(maxYear()),
  energyType: z.enum(ENERGY_TYPES),
  source: z.enum(CONSUMPTION_SOURCES),
  months: z.array(monthInputSchema).min(1).max(12),
  validated: z.boolean().default(false), // true = l'utilisateur a relu et validé ces valeurs
  rawData: z.unknown().optional(), // métadonnées brutes (facture, export) — stockées dans Consumption.data
});

export type SaveConsumptionInput = z.input<typeof saveConsumptionSchema>;
export type MonthInput = z.infer<typeof monthInputSchema>;

export type ExistingMonth = { month: number; kwh: number; validated: boolean };
export type SkippedMonth = { month: number; reason: "ALREADY_VALIDATED" | "DUPLICATE_IN_INPUT" };
export type MonthWritePlan = { toWrite: MonthInput[]; skipped: SkippedMonth[] };

/**
 * Décide quels mois écrire (fonction pure, testée dans consumption-writer.test.ts).
 * - un mois présent deux fois dans la saisie : le premier est gardé, les suivants sont ignorés ;
 * - un mois déjà validé en base n'est écrasé que si la nouvelle valeur est elle aussi validée.
 */
export function planMonthWrites(existing: ExistingMonth[], incoming: MonthInput[], incomingValidated: boolean): MonthWritePlan {
  const existingByMonth = new Map(existing.map((m) => [m.month, m]));
  const seen = new Set<number>();
  const toWrite: MonthInput[] = [];
  const skipped: SkippedMonth[] = [];

  for (const m of incoming) {
    if (seen.has(m.month)) {
      skipped.push({ month: m.month, reason: "DUPLICATE_IN_INPUT" });
      continue;
    }
    seen.add(m.month);
    const current = existingByMonth.get(m.month);
    if (current?.validated && !incomingValidated) {
      skipped.push({ month: m.month, reason: "ALREADY_VALIDATED" });
      continue;
    }
    toWrite.push(m);
  }
  return { toWrite, skipped };
}

export type SaveConsumptionResult = {
  consumptionId: string;
  writtenMonths: number[];
  skipped: SkippedMonth[];
};

export async function saveConsumption(rawInput: SaveConsumptionInput): Promise<SaveConsumptionResult> {
  const input = saveConsumptionSchema.parse(rawInput);

  return db.$transaction(async (tx) => {
    const consumption = await tx.consumption.upsert({
      where: { efaId_year_energyType: { efaId: input.efaId, year: input.year, energyType: input.energyType } },
      create: {
        efaId: input.efaId,
        year: input.year,
        energyType: input.energyType,
        source: input.source,
        data: (input.rawData ?? {}) as Prisma.InputJsonValue,
        validated: input.validated,
      },
      update: {
        source: input.source, // dernière source utilisée ; la vérité reste ConsumptionMonth.source
        ...(input.rawData !== undefined ? { data: input.rawData as Prisma.InputJsonValue } : {}),
        ...(input.validated ? { validated: true } : {}),
      },
    });

    const existing = await tx.consumptionMonth.findMany({
      where: { consumptionId: consumption.id },
      select: { month: true, kwh: true, validated: true },
    });
    const plan = planMonthWrites(existing, input.months, input.validated);

    for (const m of plan.toWrite) {
      await tx.consumptionMonth.upsert({
        where: { consumptionId_year_month: { consumptionId: consumption.id, year: input.year, month: m.month } },
        create: {
          consumptionId: consumption.id,
          year: input.year,
          month: m.month,
          kwh: m.kwh,
          source: input.source,
          confidence: m.confidence ?? null,
          validated: input.validated,
        },
        update: { kwh: m.kwh, source: input.source, confidence: m.confidence ?? null, validated: input.validated },
      });
    }

    return { consumptionId: consumption.id, writtenMonths: plan.toWrite.map((m) => m.month), skipped: plan.skipped };
  });
}

// ---------------------------------------------------------------------------------------------------------------------------
// SUPPRESSION (seul endroit qui supprime des consommations). Une sélection = une année × une énergie × une origine.
// Un mois validé n'est supprimé que si includeValidated est demandé explicitement.
export const deleteConsumptionSchema = z.object({
  efaId: z.string().min(1),
  selections: z
    .array(z.object({ year: z.number().int().min(1900).max(2200), energyType: z.string().min(1).max(40), source: z.string().min(1).max(40) }))
    .min(1)
    .max(2000),
  includeValidated: z.boolean(),
});

export type DeleteConsumptionInput = z.input<typeof deleteConsumptionSchema>;
export type DeleteConsumptionResult = { deletedMonths: number; keptValidated: number; deletedYears: number };

/** Tout ou rien (transaction) : en cas d'erreur, rien n'est supprimé. */
export async function deleteConsumption(rawInput: DeleteConsumptionInput): Promise<DeleteConsumptionResult> {
  const input = deleteConsumptionSchema.parse(rawInput);
  return db.$transaction(
    async (tx) => {
      const result: DeleteConsumptionResult = { deletedMonths: 0, keptValidated: 0, deletedYears: 0 };
      for (const s of input.selections) {
        const consumption = await tx.consumption.findUnique({
          where: { efaId_year_energyType: { efaId: input.efaId, year: s.year, energyType: s.energyType } },
          select: { id: true },
        });
        if (!consumption) continue;
        const mine = { consumptionId: consumption.id, source: s.source };
        result.deletedMonths += (await tx.consumptionMonth.deleteMany({ where: input.includeValidated ? mine : { ...mine, validated: false } })).count;
        if (!input.includeValidated) result.keptValidated += await tx.consumptionMonth.count({ where: { ...mine, validated: true } });

        // Plus aucun mois : la ligne annuelle disparaît aussi. Sinon son indicateur « validé » suit les mois restants.
        const left = await tx.consumptionMonth.findMany({ where: { consumptionId: consumption.id }, select: { validated: true } });
        if (left.length === 0) {
          await tx.consumption.delete({ where: { id: consumption.id } });
          result.deletedYears++;
        } else {
          await tx.consumption.update({ where: { id: consumption.id }, data: { validated: left.some((m) => m.validated) } });
        }
      }
      return result;
    },
    { timeout: 30_000 },
  );
}
