import { describe, expect, it } from "vitest";
import { buildBuildingModel, LEVEL_RANGE, type BuildingEfaInput } from "./building-model";

const efa = (id: string, surfaceM2: number, status: BuildingEfaInput["status"] = null): BuildingEfaInput =>
  ({ id, label: id, surfaceM2, status, kwhPerM2: null });

describe("buildBuildingModel", () => {
  it("site de Laon : 1 700 m², restaurant 1 200 m² et bureaux 500 m² → 5 niveaux, 4 + 1, aucune autre surface", () => {
    const m = buildBuildingModel(1700, [efa("resto", 1200, "NON_CONFORME"), efa("bureaux", 500, "CONFORME")]);
    expect(m.segments.map((s) => [s.key, s.levels, s.tone])).toEqual([["resto", 4, "ko"], ["bureaux", 1, "ok"]]);
    expect(m.levels).toEqual([0, 0, 0, 0, 1]);
    expect(m.segments[0].share).toBeCloseTo(1200 / 1700);
  });

  it("la surface non attribuée devient « autres surfaces », dessinée en haut", () => {
    const m = buildBuildingModel(2000, [efa("a", 1000)]);
    expect(m.segments.map((s) => [s.key, s.efaId, s.tone])).toEqual([["a", "a", "none"], ["autres", null, "other"]]);
    expect(m.levels.at(-1)).toBe(1);
    expect(m.levels.length).toBe(6); // 2 000 / 350 ≈ 5,7
  });

  it("une petite EFA garde au moins un niveau, et le total reste dans les bornes", () => {
    const m = buildBuildingModel(10_000, [efa("grande", 9_900), efa("petite", 100)]);
    expect(m.levels.length).toBe(LEVEL_RANGE.max);
    expect(m.segments.find((s) => s.key === "petite")?.levels).toBe(1);
  });

  it("plus d'EFA que de niveaux possibles : un niveau chacune", () => {
    const many = Array.from({ length: 9 }, (_, i) => efa(`e${i}`, 100));
    const m = buildBuildingModel(900, many);
    expect(m.segments.every((s) => s.levels === 1)).toBe(true);
    expect(m.levels.length).toBe(9);
  });

  it("surface absente ou invalide : bâtiment neutre de 3 niveaux, jamais d'erreur", () => {
    const m = buildBuildingModel(0, [efa("a", Number.NaN)]);
    expect(m.levels.length).toBe(LEVEL_RANGE.min);
    expect(m.segments.reduce((s, x) => s + x.levels, 0)).toBe(3);
  });

  it("des EFA plus grandes que le bâtiment : le total suit la somme des EFA", () => {
    const m = buildBuildingModel(500, [efa("a", 600), efa("b", 400)]);
    expect(m.totalM2).toBe(1000);
    expect(m.segments.map((s) => s.key)).toEqual(["a", "b"]);
  });
});
