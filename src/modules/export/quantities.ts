// Phase 08 — consommations de Mira (kWh par mois) → quantités à déclarer, dans l'unité d'achat attendue par OPERAT. PUR.
// OPERAT attend des consommations BRUTES : ni correction climatique ni coefficient d'énergie finale (il les applique lui-même).
import type { EnergyType } from "@/lib/domain";
import { PROPANE_KWH_PER_KG } from "@/modules/collecte/propane-consumption";
import { formatOperatNumber } from "./operat-format";
import type { ContextConsumption } from "./project";

/** Énergie de Mira → énergie OPERAT. Le propane est stocké en kWh PCI (kg × 12,66, D23) et se déclare en kg. */
export const TO_OPERAT: Record<EnergyType, { key: string; divideBy: number }> = {
  ELECTRICITY: { key: "elec", divideBy: 1 },
  GAS: { key: "gaz_nat_reseaux_kWh", divideBy: 1 },
  PROPANE: { key: "gaz_propane_kg", divideBy: PROPANE_KWH_PER_KG },
};

/** Bornes incluses, AAAA-MM-JJ. */
export type Period = { start: string; end: string };

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

/** Douze mois à partir d'un jour. */
export function yearFrom(start: string): Period {
  const [y, m, d] = start.split("-").map(Number);
  return { start, end: iso(y + 1, m, d - 1) };
}

/** Déclaration annuelle (RG 2.2) : cadre commençant de janvier à juillet → année N ; d'août à décembre → commence en N−1. */
export const annualPeriod = (year: number, month: number, day: number): Period => yearFrom(iso(month <= 7 ? year : year - 1, month, day));

export type Quantity = {
  key: string;
  energyType: string;
  kwh: number;
  /** Quantité dans l'unité OPERAT, au dixième (« 1234,5 »). */
  value: string;
  /** MM/AAAA. */
  missingMonths: string[];
  unvalidatedMonths: number;
  /** Total annuel réparti par jour alors que la période n'est pas l'année civile : valeur approchée. */
  spreadOutsideYear: boolean;
};
export type QuantityResult = { quantities: Quantity[]; unknownEnergies: string[]; /** La période commence un 1er du mois. */ wholeMonths: boolean };

/** Quantités de la période. Une énergie sans aucun mois dans la période n'est pas déclarée. */
export function quantitiesFor(consumptions: readonly ContextConsumption[], period: Period): QuantityResult {
  const [y0, m0, d0] = period.start.split("-").map(Number);
  const months = Array.from({ length: 12 }, (_, i) => ({ year: y0 + Math.floor((m0 - 1 + i) / 12), month: ((m0 - 1 + i) % 12) + 1 }));
  const quantities: Quantity[] = [];
  const unknownEnergies: string[] = [];
  for (const energyType of [...new Set(consumptions.map((c) => c.energyType))].sort()) {
    const rows = consumptions.filter((c) => c.energyType === energyType);
    const found = months.map((p) => rows.find((c) => c.year === p.year)?.months.find((m) => m.month === p.month));
    if (found.every((m) => m === undefined)) continue;
    if (!Object.hasOwn(TO_OPERAT, energyType)) {
      unknownEnergies.push(energyType);
      continue;
    }
    const { key, divideBy } = TO_OPERAT[energyType as EnergyType];
    const kwh = found.reduce((s, m) => s + (m?.kwh ?? 0), 0);
    quantities.push({
      key, energyType, kwh, value: formatOperatNumber((kwh / divideBy).toFixed(6)),
      missingMonths: months.filter((_, i) => found[i] === undefined).map((p) => `${String(p.month).padStart(2, "0")}/${p.year}`),
      unvalidatedMonths: found.filter((m) => m !== undefined && !m.validated).length,
      spreadOutsideYear: m0 !== 1 && rows.some((c) => c.annualSpread && months.some((p) => p.year === c.year)),
    });
  }
  return { quantities, unknownEnergies, wholeMonths: d0 === 1 };
}
