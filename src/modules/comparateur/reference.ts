// Tâches 5.1 à 5.3 — comparateur d'années et année de référence.
// Fonctions PURES (aucun accès base) : testées dans reference.test.ts.
//
// Règles du cadrage Mira (9 octobre) :
// - l'année de référence est une année PLEINE de 12 mois, entre 2010 et 2019 inclus ; jamais une moyenne ;
// - 2020 et 2021 se déclarent sur OPERAT mais sont exclues comme référence et du suivi des objectifs ;
// - comparaison et suggestion sur consommations BRUTES : somme de toutes les énergies, chacune × son coefficient d'énergie
//   finale (src/lib/final-energy.ts, D25 ; calcul dans le module climat) ; la consommation corrigée du climat
//   (module climat) est affichée à côté, pour information (D10, D11).
import type { CorrectionStatus, YearEnergy, YearIndicator, YearStatus } from "@/modules/climat";

export const REFERENCE_PERIOD = { from: 2010, to: 2019 } as const;
export const EXCLUDED_YEARS: readonly number[] = [2020, 2021];

/** Bandeau de démonstration : supprimer cette constante (ou la mettre à null) quand les données seront réelles. */
export const DEMO_BANNER: string | null = "Données de démonstration fictives.";
export const SUGGESTION_HELP = "L'année où vous avez le plus consommé est souvent la plus favorable.";
export const RAW_NOTICE = "Le choix se fait sur la consommation brute, toutes énergies additionnées en énergie finale ; la consommation corrigée du climat est affichée à côté, pour information.";
export const SUGGESTED_LABEL = "Année la plus consommatrice (suggérée)";

export const INELIGIBLE_REASONS = {
  EXCLUDED: "2020 et 2021 : exclues du suivi des objectifs",
  OUT_OF_PERIOD: "hors période de référence 2010-2019",
  NO_CONSUMPTION: "pas de consommation",
  INCOMPLETE: "année incomplète",
} as const;

/** Une année peut-elle servir de référence ? (2010 ≤ année ≤ 2019) */
export function isReferenceYearEligible(year: number): boolean {
  return Number.isInteger(year) && year >= REFERENCE_PERIOD.from && year <= REFERENCE_PERIOD.to;
}

type RowLike = Pick<YearIndicator, "year" | "status">;

/**
 * Ligne éligible = année de la période ET statut « OK » de buildYearIndicators (module climat), c'est-à-dire
 * année complète (chaque énergie présente a ses 12 mois). Le critère n'est pas recodé ici.
 * Une année non corrigeable du climat reste éligible : la référence se choisit sur la consommation brute (D11).
 */
export function isEligibleRow(row: RowLike): boolean {
  return isReferenceYearEligible(row.year) && row.status === "OK";
}

/** Raison pour laquelle l'année ne peut pas servir de référence, ou null si elle le peut. */
export function ineligibleReason(row: RowLike): string | null {
  if (EXCLUDED_YEARS.includes(row.year)) return INELIGIBLE_REASONS.EXCLUDED;
  if (!isReferenceYearEligible(row.year)) return INELIGIBLE_REASONS.OUT_OF_PERIOD;
  if (row.status === "PAS_DE_CONSOMMATION") return INELIGIBLE_REASONS.NO_CONSUMPTION;
  if (row.status === "ANNEE_INCOMPLETE") return INELIGIBLE_REASONS.INCOMPLETE;
  return null;
}

export type ComparatorRow = {
  year: number;
  /** Détail par énergie (kWh facturés, coefficient, kWh d'énergie finale) ; vide sans consommation. */
  energies: YearEnergy[];
  /** Énergies présentes d'autres années mais absentes de celle-ci : le total peut être incomplet (signalé, pas bloquant). */
  missingEnergies: string[];
  /** Consommation brute (kWh d'énergie finale). */
  consumptionKwh: number | null;
  /** Consommation corrigée du climat (kWh) ; null si pas de consommation ou année non corrigeable. */
  correctedKwh: number | null;
  /** null si pas de consommation. */
  correction: CorrectionStatus | null;
  status: YearStatus;
  eligible: boolean;
  ineligibleReason: string | null;
  isSuggested: boolean;
};

/**
 * Lignes du comparateur : toutes les années 2010 à 2019 (une année absente des indicateurs est complétée en
 * « pas de consommation »), puis les années postérieures présentes, en lecture seule et non éligibles.
 */
export function buildComparatorRows(indicators: YearIndicator[], suggestedYear: number | null = null): ComparatorRow[] {
  const byYear = new Map(indicators.map((r) => [r.year, r]));
  const later = indicators.filter((r) => r.year > REFERENCE_PERIOD.to).map((r) => r.year);
  const years = [
    ...Array.from({ length: REFERENCE_PERIOD.to - REFERENCE_PERIOD.from + 1 }, (_, i) => REFERENCE_PERIOD.from + i),
    ...[...new Set(later)].sort((a, b) => a - b),
  ];
  const known = [...new Set(indicators.flatMap((r) => r.energies.map((e) => e.energyType)))].sort();
  return years.map((year) => {
    const r = byYear.get(year);
    const energies = r?.energies ?? [];
    const row: RowLike = { year, status: r?.status ?? "PAS_DE_CONSOMMATION" };
    const reason = ineligibleReason(row);
    return {
      year,
      energies,
      missingEnergies: energies.length === 0 ? [] : known.filter((k) => !energies.some((e) => e.energyType === k)),
      consumptionKwh: r?.consumptionKwh ?? null,
      correctedKwh: r?.correctedKwh ?? null,
      correction: r?.correction ?? null,
      status: row.status,
      eligible: reason === null,
      ineligibleReason: reason,
      isSuggested: suggestedYear !== null && year === suggestedYear && reason === null,
    };
  });
}

/**
 * 5.2 — Année suggérée : la plus CONSOMMATRICE parmi les années éligibles (2010-2019, complètes).
 * Égalité : l'année la plus ancienne (hypothèse). Jamais de moyenne : on renvoie une seule année réelle.
 * Calculée côté serveur uniquement, puis transmise telle quelle à l'interface.
 */
export function suggestReferenceYear(
  rows: (RowLike & { consumptionKwh: number | null })[],
): { year: number; consumptionKwh: number } | null {
  let best: { year: number; consumptionKwh: number } | null = null;
  for (const r of rows) {
    if (!isEligibleRow(r) || r.consumptionKwh === null || !Number.isFinite(r.consumptionKwh)) continue;
    if (!best || r.consumptionKwh > best.consumptionKwh || (r.consumptionKwh === best.consumptionKwh && r.year < best.year)) {
      best = { year: r.year, consumptionKwh: r.consumptionKwh };
    }
  }
  return best;
}

export type ReferenceChoiceCode = "HORS_PERIODE" | "PAS_DE_DONNEES" | "ANNEE_INCOMPLETE";
export type ReferenceChoiceResult = { ok: true } | { ok: false; code: ReferenceChoiceCode; message: string };

/**
 * 5.3 — L'année choisie peut-elle devenir l'année de référence ? Même règle que isEligibleRow, avec un code d'erreur. */
export function validateReferenceChoice(year: unknown, rows: RowLike[]): ReferenceChoiceResult {
  if (typeof year !== "number" || !Number.isInteger(year) || !isReferenceYearEligible(year)) {
    const message = typeof year === "number" && EXCLUDED_YEARS.includes(year)
      ? `${year} : 2020 et 2021 se déclarent sur OPERAT mais sont exclues comme année de référence et du suivi des objectifs.`
      : `L'année de référence doit être comprise entre ${REFERENCE_PERIOD.from} et ${REFERENCE_PERIOD.to}.`;
    return { ok: false, code: "HORS_PERIODE", message };
  }
  const row = rows.find((r) => r.year === year);
  if (!row || row.status === "PAS_DE_CONSOMMATION") {
    return { ok: false, code: "PAS_DE_DONNEES", message: `Aucune consommation enregistrée pour ${year}.` };
  }
  if (row.status === "ANNEE_INCOMPLETE") {
    return { ok: false, code: "ANNEE_INCOMPLETE", message: `${year} est incomplète : il faut 12 mois pour chaque énergie.` };
  }
  return { ok: true };
}

const kwhFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/** « 266 500 » (kWh arrondis à l'unité) ; « — » si absent. */
export function formatKwh(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "—" : kwhFormat.format(value);
}