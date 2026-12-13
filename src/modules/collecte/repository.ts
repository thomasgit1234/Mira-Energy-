// Tâches 2.2 et 2.1 — accès base du module « collecte » (lecture de l'existant, saisie manuelle, import).
// Les règles sont dans manual.ts (pures) ; l'écriture passe UNIQUEMENT par saveConsumption.
// Serveur uniquement : ne pas importer ce fichier depuis un composant client (types seulement).
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { resolveUserEfaId, userCanAccessEfa } from "@/modules/batiment";
import { saveConsumption, type SaveConsumptionInput, type SkippedMonth } from "@/lib/consumption-writer";
import { MIN_YEAR, maxYear, type EnergyType } from "@/lib/domain";
import { isEnergyType, validateManualEntry, type EntryIssue } from "./manual";
import { MAX_IMPORT_ROWS, summarizeImport, toImportSaveInputs, validateImportRows, type ImportSummary } from "./csv-import";
import { MAX_SHARE_PARTS, checkSharingKey, splitMonths, type SharePart } from "./sharing-key";

export class CollecteError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly issues: unknown[] = [],
  ) {
    super(message);
    this.name = "CollecteError";
  }
}

/** Une ligne du tableau « données déjà collectées ». */
export type CollectedYear = {
  year: number;
  energyType: EnergyType;
  monthCount: number;
  validatedCount: number;
  totalKwh: number;
  sources: string[];
  /** Vrai si des mois viennent d'un total ANNUEL réparti à parts égales par jour (export Enedis) : profil mensuel forfaitaire. */
  annualSpread: boolean;
};

export type CollecteContext = {
  efaId: string;
  buildingLabel: string;
  minYear: number;
  maxYear: number;
  collected: CollectedYear[];
};

export type MonthState = { kwh: number; source: string; validated: boolean };

export type YearState = {
  efaId: string;
  year: number;
  energyType: EnergyType;
  /** 12 cases (janvier → décembre) ; null = mois absent en base. */
  months: (MonthState | null)[];
};

export type SaveReport = {
  /** EFA écrite (renseignée quand un compteur partagé est réparti sur plusieurs EFA). */
  efaId?: string;
  year: number;
  energyType: EnergyType;
  writtenMonths: number[];
  skipped: SkippedMonth[];
};

/** EFA choisie de l'utilisateur courant (efaId, sinon sélecteur d'EFA, sinon la première). */
async function requireUserEfa(efaId?: string) {
  const user = await getCurrentUser();
  if (!user) throw new CollecteError(401, "Aucun utilisateur connecté (lancez `npm run demo` pour créer le compte de démonstration).");
  const id = await resolveUserEfaId(user.id, efaId);
  if (!id && efaId) throw new CollecteError(404, "EFA introuvable.");
  const efa = id === null ? null : await db.eFA.findUnique({ where: { id }, include: { building: true } });
  if (!efa) throw new CollecteError(404, "Aucun bâtiment rattaché à cet utilisateur (lancez `npm run db:seed`).");
  return { user, efa };
}

/** Vérifie que l'EFA appartient à l'utilisateur courant (cloisonnement, cf. 9.3). */
export async function assertEfaOwnedByCurrentUser(efaId: string): Promise<void> {
  const user = await getCurrentUser();
  if (!user) throw new CollecteError(401, "Aucun utilisateur connecté.");
  // Règle unique du cloisonnement (D22) ; on ne distingue pas « inexistante » et « pas la vôtre ».
  if (!(await userCanAccessEfa(user.id, efaId))) throw new CollecteError(404, "EFA introuvable.");
}

export async function loadCollecteContext(efaId?: string): Promise<CollecteContext> {
  const { efa } = await requireUserEfa(efaId);
  const consumptions = await db.consumption.findMany({
    where: { efaId: efa.id },
    include: { months: { select: { kwh: true, validated: true, source: true } } },
    orderBy: [{ year: "desc" }, { energyType: "asc" }],
  });
  return {
    efaId: efa.id,
    buildingLabel: `${efa.building.address}, ${efa.building.postcode} ${efa.building.city}`,
    minYear: MIN_YEAR,
    maxYear: maxYear(),
    collected: consumptions
      .filter((c) => isEnergyType(c.energyType))
      .map((c) => ({
        year: c.year,
        energyType: c.energyType as EnergyType,
        monthCount: c.months.length,
        validatedCount: c.months.filter((m) => m.validated).length,
        totalKwh: Math.round(c.months.reduce((s, m) => s + m.kwh, 0) * 100) / 100,
        sources: [...new Set(c.months.map((m) => m.source))].sort(),
        annualSpread: (c.data as { spread?: unknown } | null)?.spread === "ANNUAL" && c.months.some((m) => m.source === "ENEDIS_EXPORT"),
      })),
  };
}

export async function loadYear(year: number, energyType: string, efaId?: string): Promise<YearState> {
  if (!Number.isInteger(year) || year < MIN_YEAR || year > maxYear()) throw new CollecteError(400, "Année invalide.");
  if (!isEnergyType(energyType)) throw new CollecteError(400, "Énergie invalide.");
  const { efa } = await requireUserEfa(efaId);
  const consumption = await db.consumption.findUnique({
    where: { efaId_year_energyType: { efaId: efa.id, year, energyType } },
    include: { months: true },
  });
  const months: (MonthState | null)[] = Array.from({ length: 12 }, () => null);
  for (const m of consumption?.months ?? []) {
    if (m.month >= 1 && m.month <= 12) months[m.month - 1] = { kwh: m.kwh, source: m.source, validated: m.validated };
  }
  return { efaId: efa.id, year, energyType, months };
}

export const manualEntrySchema = z.object({
  efaId: z.string().min(1),
  year: z.number().int(),
  energyType: z.string(),
  months: z.array(z.string().max(40)).length(12),
  validated: z.boolean(),
});

/**
 * Saisie manuelle (mode 2) : contrôle, puis écriture via saveConsumption (source MANUAL).
 * Un mois déjà validé n'est remplacé que si `validated` est vrai (règle D4, dans saveConsumption).
 */
export async function saveManualEntry(rawInput: unknown): Promise<SaveReport> {
  const parsed = manualEntrySchema.safeParse(rawInput);
  if (!parsed.success) throw new CollecteError(400, "Requête invalide.");
  const { efaId, year, energyType, months, validated } = parsed.data;

  await assertEfaOwnedByCurrentUser(efaId);

  const result = validateManualEntry({ year, energyType, months });
  if (!result.ok) throw new CollecteError(422, "La saisie est refusée.", result.issues satisfies EntryIssue[]);

  const saved = await saveConsumption({
    efaId,
    year,
    energyType: energyType as EnergyType,
    source: "MANUAL",
    months: result.months,
    validated,
  });
  return { year, energyType: energyType as EnergyType, writtenMonths: saved.writtenMonths, skipped: saved.skipped };
}

/** Clé de répartition envoyée par le navigateur (optionnelle) : [{ efaId, percent }] en texte, recontrôlée ici. */
export const sharingKeySchema = z.array(z.object({ efaId: z.string().min(1).max(100), percent: z.string().max(20) })).max(MAX_SHARE_PARTS).optional();

export const importSchema = z.object({
  efaId: z.string().min(1),
  rows: z
    .array(z.object({ year: z.string().max(40), month: z.string().max(40), energy: z.string().max(40), kwh: z.string().max(40) }))
    .min(1)
    .max(MAX_IMPORT_ROWS),
  split: sharingKeySchema, // compteur partagé (D33) : répartition des mêmes lignes sur plusieurs EFA
  // Pas de champ « validated » : un import n'est JAMAIS une validation. Si le client en envoie un,
  // zod l'ignore (clé inconnue retirée) et les mois sont écrits non validés.
});

/** Part d'une EFA après répartition d'un compteur partagé (D33). */
export type ShareReport = { efaId: string; percent: number; writtenCount: number; skippedCount: number };
export type ImportResult = { reports: SaveReport[]; summary: ImportSummary; shares?: ShareReport[] };


/**
 * Clé de répartition d'un compteur partagé (D33) : contrôle pur, puis cloisonnement. L'EFA choisie doit en faire partie, et
 * toutes les EFA doivent être accessibles à l'utilisateur ET dans le même bâtiment (un compteur ne dessert qu'un bâtiment).
 */
async function resolveSharingKey(efaId: string, parts: { efaId: string; percent: string }[]): Promise<SharePart[]> {
  const check = checkSharingKey(parts);
  if (!check.ok) throw new CollecteError(422, `Clé de répartition refusée : ${check.issues.map((i) => i.message).join(" ")}`, check.issues);
  if (!check.parts.some((p) => p.efaId === efaId)) throw new CollecteError(422, "Clé de répartition refusée : l'EFA choisie n'en fait pas partie.");
  for (const p of check.parts) await assertEfaOwnedByCurrentUser(p.efaId);
  const efas = await db.eFA.findMany({ where: { id: { in: check.parts.map((p) => p.efaId) } }, select: { buildingId: true } });
  if (new Set(efas.map((e) => e.buildingId)).size !== 1) throw new CollecteError(422, "Clé de répartition refusée : toutes les EFA doivent appartenir au même bâtiment.");
  return check.parts;
}

/**
 * Écrit les lots, sur l'EFA choisie, ou répartis selon la clé sur chaque EFA de la clé. Toujours par saveConsumption :
 * un mois validé d'une EFA n'est jamais écrasé. La clé est gardée dans Consumption.data (sharedMeter) pour la traçabilité.
 */
async function writeBatches(inputs: SaveConsumptionInput[], key: SharePart[] | null): Promise<ImportResult> {
  const reports: SaveReport[] = [];
  for (const input of inputs) {
    const targets = key
      ? splitMonths(input.months, key).map((t) => ({
        ...input, efaId: t.efaId, months: t.months,
        rawData: { ...((input.rawData as object | undefined) ?? {}), sharedMeter: { percent: t.percent, key: key.map((k) => ({ efaId: k.efaId, percent: k.percent })) } },
      }))
      : [input];
    for (const t of targets) {
      const saved = await saveConsumption(t);
      reports.push({ ...(key ? { efaId: t.efaId } : {}), year: t.year, energyType: t.energyType as EnergyType, writtenMonths: saved.writtenMonths, skipped: saved.skipped });
    }
  }
  const result: ImportResult = { reports, summary: summarizeImport(reports) };
  if (key) {
    result.shares = key.map((k) => {
      const mine = summarizeImport(reports.filter((r) => r.efaId === k.efaId));
      return { efaId: k.efaId, percent: k.percent, writtenCount: mine.writtenCount, skippedCount: mine.skippedCount };
    });
  }
  return result;
}

/** Saisie de la clé, puis écriture (CSV, export Enedis). */
export async function saveWithSharingKey(efaId: string, split: { efaId: string; percent: string }[] | undefined, inputs: SaveConsumptionInput[]): Promise<ImportResult> {
  const key = split && split.length > 0 ? await resolveSharingKey(efaId, split) : null;
  return writeBatches(inputs, key);
}

/**
 * Import de fichier (mode 1, tâche 2.1) : les lignes relues et corrigées par l'utilisateur sont
 * recontrôlées ici, puis écrites lot par lot (une année × une énergie) via saveConsumption,
 * TOUJOURS avec validated = false (toImportSaveInputs) : un mois déjà validé n'est jamais écrasé.
 * Source « PDF » = mode 1 « import PDF/Excel » (src/lib/domain.ts).
 */
export async function importRows(rawInput: unknown): Promise<ImportResult> {
  const parsed = importSchema.safeParse(rawInput);
  if (!parsed.success) throw new CollecteError(400, "Requête invalide.");
  const { efaId, rows, split } = parsed.data;

  await assertEfaOwnedByCurrentUser(efaId);

  const check = validateImportRows(rows);
  if (!check.ok) {
    const issues = check.rows.flatMap((r, i) => r.issues.map((x) => ({ line: i + 1, ...x })));
    throw new CollecteError(422, `Import refusé : ${check.errorCount} ligne(s) en erreur.`, issues);
  }

  return saveWithSharingKey(efaId, split, toImportSaveInputs(efaId, check.batches));
}
