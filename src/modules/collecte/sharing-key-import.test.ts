// D33 — preuve de bout en bout (sans base réelle) : un compteur partagé importé UNE fois est écrit sur chaque EFA de la clé,
// par saveConsumption, toujours non validé ; la clé est refusée si une EFA n'est pas accessible ou pas du même bâtiment.
// La base est simulée en mémoire ; la règle d'écriture est la VRAIE planMonthWrites (celle de saveConsumption).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SaveConsumptionInput } from "@/lib/consumption-writer";

// M. Dupont possède le bâtiment b1 (restaurant + bureaux) et le bâtiment b2 (entrepôt). Le locataire n'occupe que les bureaux.
const EFAS = [
  { id: "resto", buildingId: "b1", users: ["dupont"], occupants: [] as string[] },
  { id: "bureaux", buildingId: "b1", users: ["dupont"], occupants: ["locataire"] },
  { id: "entrepot", buildingId: "b2", users: ["dupont"], occupants: [] as string[] },
];
let currentUser = { id: "dupont", role: "OWNER" };
const store = new Map<string, { kwh: number; validated: boolean }>(); // « efa|année|énergie|mois »
const calls: SaveConsumptionInput[] = [];

vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: vi.fn(async () => currentUser) },
    eFA: {
      findMany: vi.fn(async (args: { where: { id?: { in: string[] } } }) => {
        if (args.where.id) return EFAS.filter((e) => args.where.id!.in.includes(e.id)).map((e) => ({ buildingId: e.buildingId }));
        return EFAS.filter((e) => e.users.includes(currentUser.id) || e.occupants.includes(currentUser.id)).map((e) => ({
          id: e.id, building: { users: e.users.map((id) => ({ id })) }, occupants: e.occupants.map((id) => ({ id })),
        }));
      }),
    },
  },
}));

vi.mock("@/lib/session", () => ({ getCurrentUser: vi.fn(async () => ({ ...currentUser, email: "demo@example.com" })) }));

vi.mock("@/lib/consumption-writer", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/consumption-writer")>();
  return {
    ...real,
    saveConsumption: vi.fn(async (input: SaveConsumptionInput) => {
      calls.push(input);
      const validated = input.validated ?? false;
      const key = (m: number) => `${input.efaId}|${input.year}|${input.energyType}|${m}`;
      const existing = [...Array(12).keys()].map((i) => i + 1).filter((m) => store.has(key(m)))
        .map((m) => ({ month: m, kwh: store.get(key(m))!.kwh, validated: store.get(key(m))!.validated }));
      const plan = real.planMonthWrites(existing, input.months, validated);
      for (const m of plan.toWrite) store.set(key(m.month), { kwh: m.kwh, validated });
      return { consumptionId: "c", writtenMonths: plan.toWrite.map((m) => m.month), skipped: plan.skipped };
    }),
  };
});

const { importRows, CollecteError } = await import("./repository");
const { saveEnedis } = await import("./enedis-repository");

const rows = [
  { year: "2025", month: "1", energy: "électricité", kwh: "4000" },
  { year: "2025", month: "2", energy: "électricité", kwh: "3001" },
];
const quarter = [{ efaId: "resto", percent: "3/4" }, { efaId: "bureaux", percent: "1/4" }];
const kwh = (efa: string, m: number) => store.get(`${efa}|2025|ELECTRICITY|${m}`)?.kwh;

async function refused(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await p;
  } catch (e) {
    if (e instanceof CollecteError) return { status: e.status, message: e.message };
    throw e;
  }
  throw new Error("aurait dû être refusé");
}

describe("compteur partagé : une importation, deux EFA (clé 3/4 - 1/4)", () => {
  beforeEach(() => {
    store.clear();
    calls.length = 0;
    currentUser = { id: "dupont", role: "OWNER" };
  });

  it("CSV : chaque mois est réparti 3/4 - 1/4, total conservé, non validé, clé gardée en trace", async () => {
    const r = await importRows({ efaId: "resto", rows, split: quarter });
    expect([kwh("resto", 1), kwh("bureaux", 1), kwh("resto", 2), kwh("bureaux", 2)]).toEqual([3000, 1000, 2250.75, 750.25]);
    expect(calls.every((c) => c.validated === false && c.source === "PDF")).toBe(true);
    expect(calls[0].rawData).toEqual({ sharedMeter: { percent: 75, key: [{ efaId: "resto", percent: 75 }, { efaId: "bureaux", percent: 25 }] } });
    expect(r.shares).toEqual([
      { efaId: "resto", percent: 75, writtenCount: 2, skippedCount: 0 },
      { efaId: "bureaux", percent: 25, writtenCount: 2, skippedCount: 0 },
    ]);
  });

  it("un mois VALIDÉ d'une des EFA n'est pas écrasé ; l'autre EFA reçoit quand même sa part", async () => {
    store.set("bureaux|2025|ELECTRICITY|1", { kwh: 999, validated: true });
    const r = await importRows({ efaId: "resto", rows, split: quarter });
    expect([kwh("resto", 1), kwh("bureaux", 1)]).toEqual([3000, 999]);
    expect(r.shares?.find((s) => s.efaId === "bureaux")).toMatchObject({ writtenCount: 1, skippedCount: 1 });
  });

  it("export Enedis : l'année est répartie par jours, puis chaque mois selon la clé ; le total annuel est conservé", async () => {
    await saveEnedis({ efaId: "resto", years: [{ year: "2025", kwh: "36500" }], split: quarter });
    const total = (efa: string) => [...store].filter(([k]) => k.startsWith(`${efa}|`)).reduce((s, [, v]) => s + v.kwh, 0);
    expect([Math.round(total("resto") * 100) / 100, Math.round(total("bureaux") * 100) / 100]).toEqual([27375, 9125]);
    expect(calls[0].rawData).toMatchObject({ spread: "ANNUAL", annualKwh: 36500, sharedMeter: { percent: 75 } });
  });

  it("sans clé : comportement inchangé (une seule EFA)", async () => {
    const r = await importRows({ efaId: "resto", rows });
    expect([kwh("resto", 1), kwh("bureaux", 1)]).toEqual([4000, undefined]);
    expect(r.shares).toBeUndefined();
  });

  it("refuse une clé fausse, une EFA d'un autre bâtiment, une clé sans l'EFA choisie : rien n'est écrit", async () => {
    expect(await refused(importRows({ efaId: "resto", rows, split: [{ efaId: "resto", percent: "70" }, { efaId: "bureaux", percent: "20" }] })))
      .toEqual({ status: 422, message: "Clé de répartition refusée : Les parts totalisent 90 % au lieu de 100 %." });
    expect((await refused(importRows({ efaId: "resto", rows, split: [{ efaId: "resto", percent: "50" }, { efaId: "entrepot", percent: "50" }] }))).message)
      .toBe("Clé de répartition refusée : toutes les EFA doivent appartenir au même bâtiment.");
    expect((await refused(importRows({ efaId: "entrepot", rows, split: quarter }))).message).toBe("Clé de répartition refusée : l'EFA choisie n'en fait pas partie.");
    expect(calls).toHaveLength(0);
  });

  it("cloisonnement : le locataire ne peut pas écrire sur le restaurant par une clé (404)", async () => {
    currentUser = { id: "locataire", role: "TENANT" };
    expect(await refused(importRows({ efaId: "bureaux", rows, split: [{ efaId: "bureaux", percent: "25" }, { efaId: "resto", percent: "75" }] })))
      .toEqual({ status: 404, message: "EFA introuvable." });
    expect(calls).toHaveLength(0);
  });
});
