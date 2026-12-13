// Répartition par usage (D29) — lecture et écriture en base. Les règles sont dans usage-breakdown.ts (pures).
// Serveur uniquement : ne pas importer ce fichier depuis un composant client.
import { z } from "zod";
import { db } from "@/lib/db";
import { ENERGY_TYPES, ENERGY_USES, USAGE_SOURCES, maxYear, type EnergyType } from "@/lib/domain";
import { getCurrentUser } from "@/lib/session";
import { resolveUserEfaId, userCanAccessEfa } from "@/modules/batiment";
import { checkBreakdown, groupBreakdowns, type Breakdown, type BreakdownIssue } from "./usage-breakdown";
import { ACTIVITY_LABELS, efaCategory, sharesFor } from "./usage-shares";

export class UsageError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly issues: BreakdownIssue[] = [],
  ) {
    super(message);
    this.name = "UsageError";
  }
}

export type UsageEnergy = {
  energyType: EnergyType;
  /** Années où l'énergie a des consommations dans Mira. */
  years: number[];
  breakdown: Breakdown | null;
  /** Hypothèse Mira Énergie (D21) appliquée faute de saisie, en % ; null si aucune. */
  assumption: { heating: number; cooling: number } | null;
};

export type UsageContext = {
  efaId: string;
  buildingLabel: string;
  activityLabel: string | null;
  energies: UsageEnergy[];
};

export async function loadUsageContext(efaId?: string): Promise<UsageContext> {
  const user = await getCurrentUser();
  if (!user) throw new UsageError(401, "Aucun utilisateur connecté (lancez `npm run demo` pour créer le compte de démonstration).");
  const id = await resolveUserEfaId(user.id, efaId);
  if (!id && efaId) throw new UsageError(404, "EFA introuvable.");
  const efa = id === null ? null : await db.eFA.findUnique({
    where: { id },
    include: {
      building: true,
      surfaces: { select: { categoryCode: true } },
      consumptions: { select: { year: true, energyType: true } },
      usageShares: { select: { energyType: true, usage: true, percent: true, auditYear: true, source: true } },
    },
  });
  if (!efa) throw new UsageError(404, "Aucun bâtiment rattaché à cet utilisateur (lancez `npm run db:seed`).");
  const category = efaCategory(efa.surfaces);
  const breakdowns = groupBreakdowns(efa.usageShares);
  return {
    efaId: efa.id,
    buildingLabel: `${efa.building.address}, ${efa.building.postcode} ${efa.building.city}`,
    activityLabel: category ? ACTIVITY_LABELS[category] ?? category : null,
    energies: ENERGY_TYPES.map((energyType) => {
      const s = sharesFor(category, energyType);
      return {
        energyType,
        years: [...new Set(efa.consumptions.filter((c) => c.energyType === energyType).map((c) => c.year))].sort((a, b) => a - b),
        breakdown: breakdowns.find((b) => b.energyType === energyType) ?? null,
        assumption: s ? { heating: Math.round(s.heating * 1000) / 10, cooling: Math.round(s.cooling * 1000) / 10 } : null,
      };
    }),
  };
}

const saveSchema = z.object({
  efaId: z.string().min(1),
  energyType: z.enum(ENERGY_TYPES),
  source: z.enum(USAGE_SOURCES),
  auditYear: z.number().int().nullable(),
  // null (champ vide) → 0 : un usage non renseigné ne consomme rien.
  percents: z.partialRecord(z.enum(ENERGY_USES), z.number().nullable().transform((v) => v ?? 0)),
});
const deleteSchema = z.object({ efaId: z.string().min(1), energyType: z.enum(ENERGY_TYPES) });

async function checkAccess(efaId: string) {
  const user = await getCurrentUser();
  if (!user) throw new UsageError(401, "Aucun utilisateur connecté.");
  // Cloisonnement (9.3, D22) : « inexistante » et « pas la vôtre » donnent la même réponse.
  if (!(await userCanAccessEfa(user.id, efaId))) throw new UsageError(404, "EFA introuvable.");
}

/** Remplace la répartition d'une énergie de l'EFA, APRÈS contrôle. Rien n'est écrit si elle est refusée. */
export async function saveUsageBreakdown(raw: unknown): Promise<Breakdown> {
  const parsed = saveSchema.safeParse(raw);
  if (!parsed.success) throw new UsageError(400, "Requête invalide.");
  const { efaId, ...b } = parsed.data;
  await checkAccess(efaId);
  const issues = checkBreakdown(b, maxYear());
  if (issues.length > 0) throw new UsageError(422, "La répartition est refusée.", issues);
  const rows = ENERGY_USES.filter((u) => (b.percents[u] ?? 0) > 0);
  await db.$transaction([
    db.usageShare.deleteMany({ where: { efaId, energyType: b.energyType } }),
    db.usageShare.createMany({
      data: rows.map((usage) => ({ efaId, energyType: b.energyType, usage, percent: b.percents[usage]!, auditYear: b.auditYear, source: b.source })),
    }),
  ]);
  return { ...b, percents: Object.fromEntries(rows.map((u) => [u, b.percents[u]!])) };
}

/** Supprime la répartition d'une énergie : l'hypothèse D21 (ou aucune correction) s'applique de nouveau. */
export async function deleteUsageBreakdown(raw: unknown): Promise<void> {
  const parsed = deleteSchema.safeParse(raw);
  if (!parsed.success) throw new UsageError(400, "Requête invalide.");
  await checkAccess(parsed.data.efaId);
  await db.usageShare.deleteMany({ where: parsed.data });
}
