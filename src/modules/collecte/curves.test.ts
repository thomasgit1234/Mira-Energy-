import { describe, expect, it } from "vitest";
import type { EnergyType } from "@/lib/domain";
import { buildEnergyCurves, curveGaps, niceMax, pointsOfYear, segments, yearRanges, type CurveRecord } from "./curves";

const ENERGIES: EnergyType[] = ["ELECTRICITY", "GAS"];
/** Consommations FICTIVES : kWh par mois, dans l'ordre ; null = mois absent. */
const rec = (energyType: string, year: number, kwh: (number | null)[], validated = true): CurveRecord => ({
  energyType, year,
  months: kwh.flatMap((v, i) => (v === null ? [] : [{ month: i + 1, kwh: v, validated, source: "MANUAL" }])),
});
const full = (v: number) => Array.from({ length: 12 }, () => v);
const build = (r: CurveRecord[]) => buildEnergyCurves(r, ENERGIES);

describe("buildEnergyCurves", () => {
  it("un axe commun à toutes les énergies, 12 points par année, dans l'ordre du temps", () => {
    const { axisYears, curves } = build([rec("GAS", 2013, full(10)), rec("ELECTRICITY", 2011, full(100))]);
    expect(axisYears).toEqual([2011, 2012, 2013]);
    expect(curves.map((c) => [c.energyType, c.points.length])).toEqual([["ELECTRICITY", 36], ["GAS", 36]]);
    expect(curves[1].points[0]).toEqual({ year: 2011, month: 1, kwh: null, validated: false, source: null });
    expect(curves[1].points[24]).toEqual({ year: 2013, month: 1, kwh: 10, validated: true, source: "MANUAL" });
  });

  it("un mois absent reste un trou, un 0 saisi reste un 0", () => {
    const [c] = build([rec("ELECTRICITY", 2020, [5, null, 0, 7])]).curves;
    expect(c.points.slice(0, 4).map((p) => p.kwh)).toEqual([5, null, 0, 7]);
    expect(c.years).toEqual([{ year: 2020, totalKwh: 12, monthCount: 3 }]);
    expect(c.monthCount).toBe(3);
  });

  it("mois validés et non validés comptés à part", () => {
    const [c] = build([rec("ELECTRICITY", 2020, full(3)), rec("ELECTRICITY", 2021, [9, 4], false)]).curves;
    expect([c.monthCount, c.validatedCount]).toEqual([14, 12]);
  });

  it("énergie sans donnée : courbe vide, présente quand même ; énergie inconnue ignorée", () => {
    const { axisYears, curves } = build([rec("ELECTRICITY", 2020, full(1)), rec("FIOUL", 1999, full(1))]);
    expect(axisYears).toEqual([2020]);
    expect(curves[1]).toMatchObject({ energyType: "GAS", years: [], monthCount: 0 });
  });

  it("aucune donnée : axe vide, aucune valeur inventée", () => {
    expect(build([])).toMatchObject({ axisYears: [], curves: [{ points: [] }, { points: [] }] });
  });
});

describe("segments : jamais de ligne tracée par-dessus un trou", () => {
  it("coupe la courbe à chaque mois absent ; un mois isolé est une suite d'un point", () => {
    expect(segments([5, 6, null, 0, null, null, 8, 9].map((kwh) => ({ kwh })))).toEqual([[0, 1], [3], [6, 7]]);
    expect(segments([])).toEqual([]);
  });
});

describe("pointsOfYear, curveGaps, yearRanges, niceMax", () => {
  const { curves: [c] } = build([rec("ELECTRICITY", 2018, full(1)), rec("ELECTRICITY", 2019, [1, 1]), rec("ELECTRICITY", 2023, full(2))]);
  it("12 points pour une année, tous vides hors de l'axe", () => {
    expect(pointsOfYear(c, 2019).filter((p) => p.kwh !== null)).toHaveLength(2);
    expect(pointsOfYear(c, 1990).map((p) => p.kwh)).toEqual(Array(12).fill(null));
  });
  it("années incomplètes et années sans donnée entre la première et la dernière", () => {
    expect(curveGaps(c)).toEqual({ incomplete: [{ year: 2019, totalKwh: 2, monthCount: 2 }], missing: [2020, 2021, 2022] });
  });
  it("plages d'années et haut d'axe", () => {
    expect(yearRanges([2020, 2021, 2022, 2024])).toBe("2020-2022, 2024");
    expect(yearRanges([])).toBe("");
    expect([niceMax(0), niceMax(3900), niceMax(4400), niceMax(60)]).toEqual([4, 4000, 6000, 60]);
  });
});
