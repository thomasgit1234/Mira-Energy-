import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseConsumptionCsv, validateImportRows } from "./csv-import";
import { backupCsv, groupForDeletion, previewDeletion } from "./deletion-rules";

// Base simulée : vérifie l'accès, la confirmation et le filtre transmis à la base (valeurs fictives).
type Month = { id: number; consumptionId: string; source: string; validated: boolean };
let months: Month[] = [];
let years: { id: string; efaId: string; year: number; energyType: string; validated: boolean }[] = [];
const match = (m: Month, w: Partial<Month>) => Object.entries(w).every(([k, v]) => m[k as keyof Month] === v);
const tx = {
  consumption: {
    findUnique: vi.fn(async ({ where: { efaId_year_energyType: k } }) => years.find((y) => y.efaId === k.efaId && y.year === k.year && y.energyType === k.energyType) ?? null),
    delete: vi.fn(async ({ where }) => { years = years.filter((y) => y.id !== where.id); }),
    update: vi.fn(async ({ where, data }) => { Object.assign(years.find((y) => y.id === where.id)!, data); }),
  },
  consumptionMonth: {
    deleteMany: vi.fn(async ({ where }) => { const n = months.length; months = months.filter((m) => !match(m, where)); return { count: n - months.length }; }),
    count: vi.fn(async ({ where }) => months.filter((m) => match(m, where)).length),
    findMany: vi.fn(async ({ where }) => months.filter((m) => match(m, where))),
  },
};
vi.mock("@/lib/db", () => ({
  db: {
    $transaction: async (f: (t: typeof tx) => unknown) => f(tx),
    eFA: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (where.id === "mienne" ? { id: "mienne", occupants: [], building: { users: [{ id: "moi" }] } } : null)) },
  },
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: vi.fn(async () => ({ id: "moi", email: "demo@example.com", role: "OWNER" })) }));
// Après le cloisonnement (9.3), l'accès passe par userCanAccessEfa : même réponse ici.
vi.mock("@/modules/batiment", async (original) => ({ ...(await original<object>()), userCanAccessEfa: async (_: string, id: string) => id === "mienne" }));
const { removeConsumptions } = await import("./deletion");

const request = (over: object = {}) => ({
  efaId: "mienne", includeValidated: false, confirm: "SUPPRIMER", selections: [{ year: 2019, energyType: "GAS", source: "PDF" }], ...over,
});

beforeEach(() => {
  years = [{ id: "g19", efaId: "mienne", year: 2019, energyType: "GAS", validated: true }, { id: "e19", efaId: "mienne", year: 2019, energyType: "ELECTRICITY", validated: false }];
  months = [
    { id: 1, consumptionId: "g19", source: "PDF", validated: false }, { id: 2, consumptionId: "g19", source: "PDF", validated: true },
    { id: 3, consumptionId: "g19", source: "MANUAL", validated: false }, { id: 4, consumptionId: "e19", source: "PDF", validated: false },
  ];
});

describe("suppression", () => {
  it("ne touche que la sélection ; un mois validé est conservé sans demande explicite", async () => {
    expect(await removeConsumptions(request())).toEqual({ deletedMonths: 1, keptValidated: 1, deletedYears: 0 });
    expect(months.map((m) => m.id)).toEqual([2, 3, 4]);
    expect(years.find((y) => y.id === "g19")!.validated).toBe(true);
  });
  it("mois validés compris : supprimés, et l'indicateur de l'année suit ce qui reste", async () => {
    expect(await removeConsumptions(request({ includeValidated: true }))).toMatchObject({ deletedMonths: 2, keptValidated: 0, deletedYears: 0 });
    expect(years.find((y) => y.id === "g19")!.validated).toBe(false);
  });
  it("plus aucun mois : l'année disparaît ; sélection inexistante : rien", async () => {
    expect(await removeConsumptions(request({ selections: [{ year: 2019, energyType: "ELECTRICITY", source: "PDF" }, { year: 1999, energyType: "GAS", source: "PDF" }] }))).toEqual({ deletedMonths: 1, keptValidated: 0, deletedYears: 1 });
    expect(years.map((y) => y.id)).toEqual(["g19"]);
  });
  it("sans le mot de confirmation, sans sélection, ou sur l'EFA d'un autre : refusé, rien n'est supprimé", async () => {
    for (const bad of [{ confirm: "oui" }, { confirm: undefined }, { selections: [] }, { includeValidated: undefined }]) {
      await expect(removeConsumptions(request(bad))).rejects.toMatchObject({ status: 400 });
    }
    await expect(removeConsumptions(request({ efaId: "autre" }))).rejects.toMatchObject({ status: 404 });
    expect(months).toHaveLength(4);
  });
});

describe("liste, aperçu et sauvegarde", () => {
  const groups = groupForDeletion([
    { year: 2018, energyType: "GAS", months: [{ month: 2, kwh: 20, validated: true, source: "PDF" }, { month: 1, kwh: 10.5, validated: false, source: "PDF" }, { month: 3, kwh: 5, validated: false, source: "MANUAL" }] },
    { year: 2019, energyType: "PROPANE", months: [{ month: 1, kwh: 7, validated: false, source: "PDF" }] },
  ]);
  it("un groupe par année, énergie et origine ; année récente d'abord", () => {
    expect(groups.map((g) => [g.year, g.energyType, g.source, g.months.map((m) => m.month)])).toEqual([[2019, "PROPANE", "PDF", [1]], [2018, "GAS", "MANUAL", [3]], [2018, "GAS", "PDF", [1, 2]]]);
  });
  it("aperçu avec et sans les mois validés", () => {
    expect(previewDeletion(groups, false)).toEqual({ months: 3, kwh: 23, keptValidated: 1, years: [2018, 2019] });
    expect(previewDeletion(groups, true)).toMatchObject({ months: 4, keptValidated: 0 });
  });
  it("la sauvegarde se réimporte telle quelle par l'import CSV", () => {
    const check = validateImportRows(parseConsumptionCsv(backupCsv(groups)).rows, new Date("2026-12-01"));
    expect(check.ok).toBe(true);
    expect(check.rows.map((r) => r.value?.kwh)).toEqual([10.5, 20, 5, 7]);
  });
});
