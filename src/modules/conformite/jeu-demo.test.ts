// Jeu de démonstration du jury (phase 10, docs/DEMO-JURY.md) : chiffres attendus, recalculés avec les VRAIES fonctions de
// l'application (énergie finale, correction climatique Saint-Quentin, année de référence, Crelat, Cabs, verdict).
// Si une règle de calcul change, ce test dit quels chiffres du guide de démonstration sont à mettre à jour.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import { ENERGY_USES, type EnergyUse } from "@/lib/domain";
import { buildYearIndicators, CLIMATE_FILE, readClimateFile, sharesByEnergy, type Breakdown, type ConsumptionInput } from "@/modules/climat";
import { parseEnergy } from "@/modules/collecte";
import { suggestReferenceYear, buildComparatorRows } from "@/modules/comparateur";
import { computeCabs, computeCrelat, evaluateVerdict, pickCurrentYear, CABS_FILE, readCabsFile } from "@/modules/conformite";

const DIR = "public/exemples/jeu-demo";
const climate = readClimateFile(join(process.cwd(), CLIMATE_FILE)).rows;
const cabsRows = readCabsFile(join(process.cwd(), CABS_FILE)).rows;

/** CSV d'import (annee;mois;energie;kwh) → consommations par année et énergie, comme après l'import 2.1. */
function load(...files: string[]): ConsumptionInput[] {
  const byKey = new Map<string, ConsumptionInput>();
  for (const f of files) {
    for (const r of parseCsv(readFileSync(join(DIR, f), "utf8"))) {
      const energyType = parseEnergy(r.energie);
      if (!energyType) throw new Error(`énergie inconnue : ${r.energie}`);
      const key = `${r.annee}|${energyType}`;
      const c = byKey.get(key) ?? { year: Number(r.annee), energyType, months: [] };
      c.months.push({ month: Number(r.mois), kwh: Number(r.kwh) });
      byKey.set(key, c);
    }
  }
  return [...byKey.values()];
}

/** Répartitions par usage de l'audit énergétique FICTIF, à saisir sur /usages pendant la démonstration (docs/DEMO-JURY.md). */
const DEMO_AUDIT: Record<"restaurant" | "bureaux", Breakdown[]> = {
  restaurant: [
    { energyType: "ELECTRICITY", source: "AUDIT", auditYear: 2024,
      percents: { HEATING: 20, COOLING: 5, VENTILATION: 12, HOT_WATER: 8, LIGHTING: 15, COOKING: 25, IT: 3, OTHER: 12 } },
    { energyType: "GAS", source: "AUDIT", auditYear: 2024, percents: { COOKING: 75, HOT_WATER: 25 } },
  ],
  bureaux: [
    { energyType: "ELECTRICITY", source: "AUDIT", auditYear: 2024,
      percents: { HEATING: 25, VENTILATION: 10, HOT_WATER: 5, LIGHTING: 25, IT: 30, OTHER: 5 } },
    { energyType: "PROPANE", source: "AUDIT", auditYear: 2024, percents: { HEATING: 90, HOT_WATER: 10 } },
  ],
};

function scenario(consumptions: ConsumptionInput[], category: string, code: string, surfaceM2: number, audit?: Breakdown[]) {
  const indicators = buildYearIndicators({
    climateRows: climate, consumptions, category, surfaceM2, enteredShares: audit ? sharesByEnergy(audit) : undefined,
  });
  const rows = buildComparatorRows(indicators);
  const suggestion = suggestReferenceYear(rows);
  const crelat = computeCrelat(suggestion?.consumptionKwh);
  const cabs = computeCabs(cabsRows, [{ code, surfaceM2 }], "H1a", "<400");
  const current = pickCurrentYear(indicators);
  const verdict = evaluateVerdict({ crelat, cabs, currentKwh: current?.consumptionKwh ?? null, currentYear: current?.year ?? null, referenceYear: suggestion?.year ?? null });
  const year = (y: number) => indicators.find((i) => i.year === y)!;
  return { indicators, suggestion, crelat, cabs, current, verdict, year };
}

const round = (v: number | null | undefined) => (v === null || v === undefined ? v : Math.round(v));

describe("jeu de démonstration — restaurant (1 200 m², SCAP1803, électricité + gaz)", () => {
  const all = load("restaurant-2010-2025.csv", "restaurant-2026-electricite.csv", "restaurant-2026-gaz-plan-b.csv");
  const s = scenario(all, "CAP18", "SCAP1803", 1200);

  it("2010, l'année la plus froide, est l'année la plus consommatrice : Créf et objectifs Crelat", () => {
    expect(s.suggestion).toEqual({ year: 2010, consumptionKwh: 401545.2 });
    expect(s.crelat.ok && [2030, 2040, 2050].map((m) => round(s.crelat.ok ? s.crelat.objectives[m as 2030] : 0))).toEqual([240927, 200773, 160618]);
  });

  it("Cabs 232 kWh/m²/an → 278 400 kWh/an ; suivi 2025 = 253 942 kWh : CONFORME par le Cabs seulement", () => {
    expect(s.cabs.ok && s.cabs.objectiveKwh).toBe(278400);
    expect(s.current).toEqual({ year: 2025, consumptionKwh: 253942.3 });
    expect(s.verdict.milestones.map((m) => m.status)).toEqual(["CONFORME", "CONFORME", "CONFORME"]);
    expect(s.verdict.main.message).toBe("Conforme par l'objectif en valeur absolue (Cabs).");
    const crelat = s.verdict.main.crelat;
    expect(crelat.calculable && crelat.met === false && round(crelat.gapKwh)).toBe(13015);
  });

  it("2020 et 2021 sont présentes mais exclues ; 2026 est incomplète (11 mois, non corrigeable)", () => {
    expect(s.year(2026)).toMatchObject({ status: "ANNEE_INCOMPLETE", monthCount: 11, correction: "NON_CORRIGEABLE", consumptionKwh: 224437.5 });
    expect(round(s.year(2020).consumptionKwh)).toBe(256567);
  });

  it("correction climatique (hypothèses D21, puis audit saisi sur /usages)", () => {
    expect([2010, 2025].map((y) => round(s.year(y).correctedKwh))).toEqual([391933, 258180]);
    const audit = scenario(all, "CAP18", "SCAP1803", 1200, DEMO_AUDIT.restaurant);
    expect([2010, 2025].map((y) => round(audit.year(y).correctedKwh))).toEqual([395570, 255268]);
    expect(audit.year(2025).correctedKwhPerM2).toBe(212.72);
    expect(audit.verdict.main.status).toBe("CONFORME"); // la conformité reste sur la consommation brute
  });
});

describe("jeu de démonstration — bureaux (500 m², SCAP0401, électricité + propane)", () => {
  const all = load("bureaux-2010-2026.csv");
  const s = scenario(all, "CAP04", "SCAP0401", 500);

  it("Créf 2010 et objectifs", () => {
    expect(s.suggestion).toEqual({ year: 2010, consumptionKwh: 105192 });
    expect(s.crelat.ok && round(s.crelat.objectives[2030])).toBe(63115);
  });

  it("suivi 2025 = 71 589 kWh : NON CONFORME (Crelat 63 115, Cabs 53 500)", () => {
    expect(s.cabs.ok && s.cabs.objectiveKwh).toBe(53500);
    expect(s.current).toEqual({ year: 2025, consumptionKwh: 71589 });
    expect(s.verdict.milestones.map((m) => m.status)).toEqual(["NON_CONFORME", "NON_CONFORME", "NON_CONFORME"]);
    const { crelat, cabs } = s.verdict.main;
    expect([crelat.calculable && round(crelat.gapKwh), cabs.calculable && round(cabs.gapKwh)]).toEqual([8474, 18089]);
  });

  it("correction climatique : le propane (100 % chauffage, D21) est le plus sensible au climat", () => {
    expect([2010, 2025].map((y) => round(s.year(y).correctedKwh))).toEqual([95061, 76319]);
    const audit = scenario(all, "CAP04", "SCAP0401", 500, DEMO_AUDIT.bureaux);
    expect([2010, 2025].map((y) => round(audit.year(y).correctedKwh))).toEqual([95876, 75960]);
  });
});

it("les parts de l'audit fictif totalisent 100 % par énergie", () => {
  for (const b of [...DEMO_AUDIT.restaurant, ...DEMO_AUDIT.bureaux]) {
    expect(Object.values(b.percents).reduce((a, p) => a + (p ?? 0), 0)).toBe(100);
    expect(Object.keys(b.percents).every((u) => ENERGY_USES.includes(u as EnergyUse))).toBe(true);
  }
});
