// Répartition de la consommation par usage, issue d'un audit énergétique (D29). Fonctions PURES : testées dans
// usage-breakdown.test.ts. L'accès base est dans repository.ts ; le formulaire dans UsageForm.tsx.
//
// - Une répartition par énergie de l'EFA : un pourcentage par usage (ENERGY_USES), total = 100 %.
// - Seuls le chauffage et le refroidissement sont corrigés du climat (méthode OPERAT, D10) et déclarés à part dans OPERAT.
// - Priorité : répartition saisie (audit ou estimation) > hypothèse Mira Énergie (usage-shares.ts, D21) > pas de correction.
import { ENERGY_TYPES, ENERGY_USES, MIN_YEAR, USAGE_SOURCES, type EnergyType, type EnergyUse, type UsageSource } from "@/lib/domain";
import type { UsageShares } from "./correction";
import { sharesFor } from "./usage-shares";

export const USE_LABELS: Record<EnergyUse, string> = {
  HEATING: "Chauffage",
  COOLING: "Refroidissement",
  VENTILATION: "Ventilation et CTA",
  HOT_WATER: "Eau chaude sanitaire",
  LIGHTING: "Éclairage",
  COOKING: "Cuisson",
  IT: "Bureautique et équipements",
  OTHER: "Autres usages",
};

export const USE_HINTS: Partial<Record<EnergyUse, string>> = {
  HEATING: "batterie chaude d'une CTA comprise",
  COOLING: "climatisation, froid commercial, batterie froide",
  VENTILATION: "moteurs des ventilateurs",
};

export const SOURCE_LABELS: Record<UsageSource, string> = { AUDIT: "Audit énergétique", ESTIMATION: "Estimation" };

/** Écart toléré sur le total (arrondis d'un rapport d'audit), en points de %. */
export const TOTAL_TOLERANCE = 0.5;

export type Breakdown = {
  energyType: EnergyType;
  source: UsageSource;
  auditYear: number | null;
  /** Pourcentages (0 à 100) ; un usage absent vaut 0. */
  percents: Partial<Record<EnergyUse, number>>;
};

export type BreakdownIssue = { field: string; message: string };

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Total des pourcentages saisis. */
export const breakdownTotal = (percents: Partial<Record<EnergyUse, number>>) =>
  round2(ENERGY_USES.reduce((s, u) => s + (percents[u] ?? 0), 0));

/** Contrôle d'une répartition saisie. `currentYear` borne l'année d'audit. */
export function checkBreakdown(b: Breakdown, currentYear: number): BreakdownIssue[] {
  const issues: BreakdownIssue[] = [];
  if (!ENERGY_TYPES.includes(b.energyType)) issues.push({ field: "energyType", message: `Énergie inconnue : ${b.energyType}.` });
  if (!USAGE_SOURCES.includes(b.source)) issues.push({ field: "source", message: "Origine inconnue (audit ou estimation)." });
  if (b.auditYear !== null && (!Number.isInteger(b.auditYear) || b.auditYear < MIN_YEAR || b.auditYear > currentYear)) {
    issues.push({ field: "auditYear", message: `Année de l'audit entre ${MIN_YEAR} et ${currentYear}.` });
  }
  for (const key of Object.keys(b.percents)) {
    if (!ENERGY_USES.includes(key as EnergyUse)) issues.push({ field: key, message: `Usage inconnu : ${key}.` });
  }
  for (const u of ENERGY_USES) {
    const v = b.percents[u];
    if (v === undefined) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100) issues.push({ field: u, message: `${USE_LABELS[u]} : entre 0 et 100 %.` });
  }
  if (issues.length === 0) {
    const total = breakdownTotal(b.percents);
    if (Math.abs(total - 100) > TOTAL_TOLERANCE) issues.push({ field: "total", message: `Le total fait ${total} % : il doit faire 100 %.` });
  }
  return issues;
}

/** Parts de la correction climatique (fractions de 1). Le reste (ventilation, ECS…) n'est pas corrigé. */
export function breakdownShares(percents: Partial<Record<EnergyUse, number>>): UsageShares {
  const total = breakdownTotal(percents) || 100; // ramène à 100 % les arrondis tolérés
  const heating = (percents.HEATING ?? 0) / total;
  const cooling = (percents.COOLING ?? 0) / total;
  return { heating, cooling, other: Math.max(0, 1 - heating - cooling) };
}

export type SharesOrigin = "SAISIE" | "HYPOTHESE";
export type ResolvedShares = { shares: UsageShares; origin: SharesOrigin };

/** Parts retenues pour une énergie : répartition saisie, sinon hypothèse D21, sinon null (énergie non corrigée). */
export function resolveShares(
  category: string | null,
  energyType: string,
  entered: Partial<Record<string, UsageShares>> | undefined,
): ResolvedShares | null {
  const own = entered?.[energyType];
  if (own) return { shares: own, origin: "SAISIE" };
  const assumed = sharesFor(category, energyType);
  return assumed ? { shares: assumed, origin: "HYPOTHESE" } : null;
}

/** Lignes en base (une par usage) → répartitions par énergie. */
export function groupBreakdowns(
  rows: readonly { energyType: string; usage: string; percent: number; auditYear: number | null; source: string }[],
): Breakdown[] {
  const byEnergy = new Map<string, Breakdown>();
  for (const r of rows) {
    if (!ENERGY_TYPES.includes(r.energyType as EnergyType) || !ENERGY_USES.includes(r.usage as EnergyUse)) continue;
    const b = byEnergy.get(r.energyType) ?? {
      energyType: r.energyType as EnergyType,
      source: (USAGE_SOURCES.includes(r.source as UsageSource) ? r.source : "AUDIT") as UsageSource,
      auditYear: r.auditYear,
      percents: {},
    };
    b.percents[r.usage as EnergyUse] = r.percent;
    byEnergy.set(r.energyType, b);
  }
  return ENERGY_TYPES.flatMap((e) => (byEnergy.has(e) ? [byEnergy.get(e)!] : []));
}

/** Répartitions → parts de correction par énergie (pour correctYear). */
export function sharesByEnergy(breakdowns: readonly Breakdown[]): Record<string, UsageShares> {
  return Object.fromEntries(breakdowns.map((b) => [b.energyType, breakdownShares(b.percents)]));
}
