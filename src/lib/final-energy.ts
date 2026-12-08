// Coefficients de conversion en énergie finale (D25). PUR : testé dans final-energy.test.ts. SEUL endroit où ils sont écrits.
//
// Source : arrêté du 10 avril 2020, annexe I « Facteurs de conversion en énergie finale des énergies consommées »
// (en vigueur depuis le 1er février 2024, version lue au 24 mars 2026) :
//   https://www.legifrance.gouv.fr/loda/id/JORFTEXT000041842389/2026-03-24
//   « 1 kWh d'énergie électrique » = 1 · « 1 kWh (PCS) de gaz naturel (méthane) issu des réseaux » = 0,90 · « 1 kg de gaz propane » = 12,66
//
// Ce ne sont PAS des coefficients d'énergie primaire : les objectifs du décret tertiaire portent sur l'énergie FINALE.
// Les kWh stockés restent ceux des factures ; la conversion se fait au moment d'additionner les énergies.
import type { EnergyType } from "./domain";

export type FinalEnergyFactor = { factor: number; unit: string; reason: string };

export const FINAL_ENERGY_FACTORS: Record<EnergyType, FinalEnergyFactor> = {
  ELECTRICITY: { factor: 1, unit: "kWh", reason: "1 kWh électrique = 1 kWh" },
  GAS: { factor: 0.9, unit: "kWh PCS", reason: "1 kWh PCS de gaz naturel = 0,90 kWh PCI" },
  // 1 kg de propane = 12,66 kWh PCI : déjà appliqué en lisant les factures (propane-consumption.ts). Ne pas l'appliquer deux fois.
  PROPANE: { factor: 1, unit: "kWh PCI", reason: "déjà converti : 1 kg de propane = 12,66 kWh PCI" },
};

export const FINAL_ENERGY_SOURCE = "arrêté du 10 avril 2020, annexe I";
export const FINAL_ENERGY_URL = "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000041842389/2026-03-24";

/** Coefficient d'une énergie, ou null si elle est inconnue (jamais 1 par défaut). */
export function finalEnergyFactor(energyType: string): number | null {
  return Object.hasOwn(FINAL_ENERGY_FACTORS, energyType) ? FINAL_ENERGY_FACTORS[energyType as EnergyType].factor : null;
}
