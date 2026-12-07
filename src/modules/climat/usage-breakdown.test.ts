import { describe, expect, it } from "vitest";
import { correctYear } from "./correction";
import { buildYearIndicators } from "./indicators";
import {
  breakdownShares, breakdownTotal, checkBreakdown, groupBreakdowns, resolveShares, sharesByEnergy, type Breakdown,
} from "./usage-breakdown";

// Répartition fictive, du type de celle d'un rapport d'audit (valeurs inventées pour le test).
const AUDIT: Breakdown = {
  energyType: "ELECTRICITY", source: "AUDIT", auditYear: 2024,
  percents: { HEATING: 30, COOLING: 10, VENTILATION: 15, HOT_WATER: 5, LIGHTING: 20, COOKING: 0, IT: 15, OTHER: 5 },
};

describe("checkBreakdown", () => {
  it("accepte une répartition qui fait 100 %", () => {
    expect(breakdownTotal(AUDIT.percents)).toBe(100);
    expect(checkBreakdown(AUDIT, 2026)).toEqual([]);
  });

  it("tolère les arrondis d'un rapport (± 0,5 point)", () => {
    expect(checkBreakdown({ ...AUDIT, percents: { ...AUDIT.percents, OTHER: 5.4 } }, 2026)).toEqual([]);
  });

  it("refuse un total différent de 100 %", () => {
    const issues = checkBreakdown({ ...AUDIT, percents: { HEATING: 60, LIGHTING: 20 } }, 2026);
    expect(issues).toEqual([{ field: "total", message: "Le total fait 80 % : il doit faire 100 %." }]);
  });

  it("refuse une part négative ou au-delà de 100 %, un usage ou une énergie inconnus", () => {
    const issues = checkBreakdown(
      { ...AUDIT, energyType: "FIOUL" as never, percents: { HEATING: -10, COOLING: 110, PISCINE: 0 } as never }, 2026,
    );
    expect(issues.map((i) => i.field)).toEqual(["energyType", "PISCINE", "HEATING", "COOLING"]);
  });

  it("borne l'année de l'audit (2010 → année en cours)", () => {
    expect(checkBreakdown({ ...AUDIT, auditYear: 2027 }, 2026)).toEqual([{ field: "auditYear", message: "Année de l'audit entre 2010 et 2026." }]);
    expect(checkBreakdown({ ...AUDIT, auditYear: null }, 2026)).toEqual([]);
  });
});

describe("breakdownShares", () => {
  it("ne garde que chauffage et refroidissement pour la correction ; le reste n'est pas corrigé", () => {
    const s = breakdownShares(AUDIT.percents);
    expect(s.heating).toBeCloseTo(0.3);
    expect(s.cooling).toBeCloseTo(0.1);
    expect(s.other).toBeCloseTo(0.6);
  });

  it("ramène un total arrondi (100,4 %) à 100 %", () => {
    const s = breakdownShares({ HEATING: 50.2, OTHER: 50.2 });
    expect(s.heating).toBeCloseTo(0.5);
    expect(s.heating + s.cooling + s.other).toBeCloseTo(1);
  });
});

describe("resolveShares : saisie > hypothèse D21 > aucune", () => {
  const entered = sharesByEnergy([AUDIT]);

  it("la répartition saisie l'emporte sur l'hypothèse", () => {
    expect(resolveShares("CAP18", "ELECTRICITY", entered)).toMatchObject({ origin: "SAISIE", shares: { heating: 0.3 } });
  });

  it("sans saisie pour l'énergie : hypothèse D21 (restaurant, électricité = 25 % de chauffage)", () => {
    expect(resolveShares("CAP18", "ELECTRICITY", {})).toEqual({ origin: "HYPOTHESE", shares: { heating: 0.25, cooling: 0, other: 0.75 } });
  });

  it("ni saisie ni hypothèse : null (énergie non corrigée)", () => {
    expect(resolveShares(null, "ELECTRICITY", undefined)).toBeNull();
  });

  it("la saisie suffit même si l'activité de l'EFA est inconnue", () => {
    expect(resolveShares(null, "ELECTRICITY", entered)?.origin).toBe("SAISIE");
  });
});

describe("groupBreakdowns", () => {
  it("regroupe les lignes en base par énergie et ignore les codes inconnus", () => {
    const rows = [
      { energyType: "GAS", usage: "HEATING", percent: 80, auditYear: 2023, source: "AUDIT" },
      { energyType: "GAS", usage: "HOT_WATER", percent: 20, auditYear: 2023, source: "AUDIT" },
      { energyType: "ELECTRICITY", usage: "LIGHTING", percent: 100, auditYear: null, source: "ESTIMATION" },
      { energyType: "GAS", usage: "PISCINE", percent: 5, auditYear: 2023, source: "AUDIT" },
      { energyType: "FIOUL", usage: "HEATING", percent: 100, auditYear: null, source: "AUDIT" },
    ];
    expect(groupBreakdowns(rows)).toEqual([
      { energyType: "ELECTRICITY", source: "ESTIMATION", auditYear: null, percents: { LIGHTING: 100 } },
      { energyType: "GAS", source: "AUDIT", auditYear: 2023, percents: { HEATING: 80, HOT_WATER: 20 } },
    ]);
  });
});

describe("correction climatique avec la répartition saisie", () => {
  const coefficients = { year: 2023, heating: { value: 1.2, clamped: false }, cooling: { value: 0.8, clamped: false } };
  const energies = [{ energyType: "ELECTRICITY", months: [{ month: 1, kwh: 1000 }] }];

  it("1 000 kWh, 30 % chauffage × 1,2 + 10 % refroidissement × 0,8 + 60 % non corrigés = 1 040 kWh", () => {
    const r = correctYear({ year: 2023, energies, category: "CAP18", coefficients, enteredShares: sharesByEnergy([AUDIT]) });
    expect(r.correctedKwh).toBe(1040);
    expect(r.energies[0].sharesOrigin).toBe("SAISIE");
  });

  it("sans saisie, l'hypothèse D21 s'applique (25 % × 1,2 + 75 % = 1 050 kWh)", () => {
    const r = correctYear({ year: 2023, energies, category: "CAP18", coefficients });
    expect(r.correctedKwh).toBe(1050);
    expect(r.energies[0].sharesOrigin).toBe("HYPOTHESE");
  });

  it("buildYearIndicators expose l'origine des parts par énergie", () => {
    const climateRows = Array.from({ length: 24 }, (_, i) => ({ year: 2001 + i, heatingDegreeDays: 2000, coolingDegreeDays: 100 }));
    const rows = buildYearIndicators({
      climateRows, consumptions: [{ year: 2023, energyType: "ELECTRICITY", months: [{ month: 1, kwh: 500 }] }],
      category: "CAP04", surfaceM2: 500, enteredShares: sharesByEnergy([AUDIT]),
    });
    expect(rows[0].sharesOrigins).toEqual({ ELECTRICITY: "SAISIE" });
  });
});
