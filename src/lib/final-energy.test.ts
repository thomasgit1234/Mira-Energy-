import { describe, expect, it } from "vitest";
import { buildYearIndicators } from "@/modules/climat";
import { buildComparatorRows, suggestReferenceYear } from "@/modules/comparateur";
import { ENERGY_TYPES } from "./domain";
import { FINAL_ENERGY_FACTORS, finalEnergyFactor } from "./final-energy";

// Consommations fictives ; coefficients de l'arrêté.
const year = (y: number, energyType: string, kwh: number, count = 12) => ({ year: y, energyType, months: Array.from({ length: count }, (_, i) => ({ month: i + 1, kwh })) });
const build = (consumptions: ReturnType<typeof year>[]) => buildYearIndicators({ climateRows: null, consumptions, category: null, surfaceM2: null });

describe("coefficients d'énergie finale", () => {
  it("électricité 1, gaz PCS 0,90, propane 1 (déjà en PCI) ; énergie inconnue : null, jamais 1", () => {
    expect(ENERGY_TYPES.map(finalEnergyFactor)).toEqual([1, 0.9, 1]);
    expect([finalEnergyFactor("FIOUL"), finalEnergyFactor("toString")]).toEqual([null, null]);
    expect(Object.keys(FINAL_ENERGY_FACTORS).sort()).toEqual([...ENERGY_TYPES].sort());
  });
  it("somme pondérée de toutes les énergies, détail conservé, mois pondérés aussi", () => {
    const [r] = build([year(2015, "ELECTRICITY", 100), year(2015, "GAS", 200), year(2015, "PROPANE", 10)]);
    expect(r.consumptionKwh).toBe(1200 + 2160 + 120);
    expect(r.energies).toEqual([
      { energyType: "ELECTRICITY", billedKwh: 1200, factor: 1, finalKwh: 1200 },
      { energyType: "GAS", billedKwh: 2400, factor: 0.9, finalKwh: 2160 },
      { energyType: "PROPANE", billedKwh: 120, factor: 1, finalKwh: 120 },
    ]);
    expect(r.months[0].rawKwh).toBe(290);
    expect(r.months.reduce((s, m) => s + m.rawKwh, 0)).toBeCloseTo(r.consumptionKwh!, 6);
  });
  it("énergie sans coefficient : l'année n'est pas comparable", () => {
    expect(build([year(2015, "ELECTRICITY", 100), year(2015, "FIOUL", 100)])[0]).toMatchObject({ status: "ANNEE_INCOMPLETE", consumptionKwh: 1200 });
  });
});

describe("année de référence = la plus consommatrice en énergie finale", () => {
  it("le coefficient peut changer l'année suggérée", () => {
    // Facturé : 2015 = 12 000 + 0 = 12 000 ; 2016 = 1 200 + 11 400 = 12 600. En énergie finale, 2016 = 1 200 + 10 260 = 11 460.
    const rows = build([year(2015, "ELECTRICITY", 1000), year(2016, "ELECTRICITY", 100), year(2016, "GAS", 950)]);
    expect(suggestReferenceYear(rows)).toEqual({ year: 2015, consumptionKwh: 12000 });
  });
  it("une énergie absente une année est signalée ; une année sans donnée ne l'est pas", () => {
    const rows = buildComparatorRows(build([year(2015, "ELECTRICITY", 100), year(2016, "ELECTRICITY", 100), year(2016, "GAS", 100)]), 2016);
    const missing = (y: number) => rows.find((r) => r.year === y)!.missingEnergies;
    expect([missing(2015), missing(2016), missing(2014)]).toEqual([["GAS"], [], []]);
  });
});
