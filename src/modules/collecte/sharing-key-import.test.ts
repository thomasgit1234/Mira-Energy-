// D33 — preuve de bout en bout (sans base réelle) : un compteur commun importé UNE fois est écrit sur chaque EFA selon la clé
// SAISIE AVEC LES EFA (lue en base, jamais reçue du navigateur), par saveConsumption, toujours non validé.
// La base est simulée en mémoire ; la règle d'écriture est la VRAIE planMonthWrites (celle de saveConsumption).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SaveConsumptionInput } from "@/lib/consumption-writer";

// M. Dupont possède le bâtiment b1 (restaurant + bureaux) et le bâtiment b2 (entrepôt). Le locataire n'occupe que les bureaux.
type Efa = { id: string; buildingId: string; users: string[]; occupants: string[]; meterSharePercent: number | null };
let EFAS: Efa[] = [];
let currentUser = { id: "dupont", role: "OWNER" };
const store = new Map<string, { kwh: number; validated: boolean }>(); // « efa|année|énergie|mois »
const calls: SaveConsumptionInput[] = [];

vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: vi.fn(async () => currentUser) },
    eFA: {
      findMany: vi.fn(async () => EFAS.filter((e) => e.users.includes(currentUser.id) || e.occupants.includes(currentUser.id)).map((e) => ({
        id: e.id, building: { users: e.users.map((id) => ({ id })) }, occupants: e.occupants.map((id) => ({ id })),
      }))),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const efa = EFAS.find((e) => e.id === where.id);
        if (!efa) return null;
        const siblings = EFAS.filter((e) => e.buildingId === efa.buildingId).sort((a, b) => a.id.localeCompare(b.id));
        return { building: { efAs: siblings.map((e) => ({ id: e.id, meterSharePercent: e.meterSharePercent })) } };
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
const kwh = (efa: string, m: number) => store.get(`${efa}|2025|ELECTRICITY|${m}`)?.kwh;
/** Parts saisies avec les EFA du bâtiment b1. */
function shares(resto: number | null, bureaux: number | null) {
  EFAS = [
    { id: "bureaux", buildingId: "b1", users: ["dupont"], occupants: ["locataire"], meterSharePercent: bureaux },
    { id: "entrepot", buildingId: "b2", users: ["dupont"], occupants: [], meterSharePercent: null },
    { id: "resto", buildingId: "b1", users: ["dupont"], occupants: [], meterSharePercent: resto },
  ];
}

async function refused(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await p;
  } catch (e) {
    if (e instanceof CollecteError) return { status: e.status, message: e.message };
    throw e;
  }
  throw new Error("aurait dû être refusé");
}

describe("compteur commun : une importation, réparti selon la clé saisie avec les EFA", () => {
  beforeEach(() => {
    store.clear();
    calls.length = 0;
    currentUser = { id: "dupont", role: "OWNER" };
    shares(60, 40);
  });

  it("CSV : chaque mois est réparti selon les parts des EFA (60 / 40), total conservé, non validé, clé gardée en trace", async () => {
    const r = await importRows({ efaId: "resto", rows, shared: true });
    expect([kwh("bureaux", 1), kwh("resto", 1), kwh("bureaux", 2), kwh("resto", 2)]).toEqual([1600, 2400, 1200.4, 1800.6]);
    expect(calls.every((c) => c.validated === false && c.source === "PDF")).toBe(true);
    expect(calls[0].rawData).toEqual({ sharedMeter: { percent: 40, key: [{ efaId: "bureaux", percent: 40 }, { efaId: "resto", percent: 60 }] } });
    expect(r.shares).toEqual([
      { efaId: "bureaux", percent: 40, writtenCount: 2, skippedCount: 0 },
      { efaId: "resto", percent: 60, writtenCount: 2, skippedCount: 0 },
    ]);
  });

  it("une autre clé saisie (3/4 - 1/4) donne une autre répartition : rien n'est figé", async () => {
    shares(75, 25);
    await importRows({ efaId: "bureaux", rows, shared: true });
    expect([kwh("resto", 1), kwh("bureaux", 1)]).toEqual([3000, 1000]);
  });

  it("un mois VALIDÉ d'une des EFA n'est pas écrasé ; l'autre EFA reçoit quand même sa part", async () => {
    store.set("bureaux|2025|ELECTRICITY|1", { kwh: 999, validated: true });
    const r = await importRows({ efaId: "resto", rows, shared: true });
    expect([kwh("resto", 1), kwh("bureaux", 1)]).toEqual([2400, 999]);
    expect(r.shares?.find((s) => s.efaId === "bureaux")).toMatchObject({ writtenCount: 1, skippedCount: 1 });
  });

  it("export Enedis : l'année est répartie par jours, puis chaque mois selon la clé ; le total annuel est conservé", async () => {
    await saveEnedis({ efaId: "resto", years: [{ year: "2025", kwh: "36500" }], shared: true });
    const total = (efa: string) => Math.round([...store].filter(([k]) => k.startsWith(`${efa}|`)).reduce((s, [, v]) => s + v.kwh, 0) * 100) / 100;
    expect([total("resto"), total("bureaux")]).toEqual([21900, 14600]);
    expect(calls[0].rawData).toMatchObject({ spread: "ANNUAL", annualKwh: 36500, sharedMeter: { percent: 40 } });
  });

  it("sans « compteur commun » : comportement inchangé (une seule EFA)", async () => {
    const r = await importRows({ efaId: "resto", rows });
    expect([kwh("resto", 1), kwh("bureaux", 1)]).toEqual([4000, undefined]);
    expect(r.shares).toBeUndefined();
  });

  it("refuse une clé incomplète ou une EFA sans part : rien n'est écrit", async () => {
    shares(70, 20);
    expect(await refused(importRows({ efaId: "resto", rows, shared: true })))
      .toEqual({ status: 422, message: "Répartition impossible : Les parts des EFA totalisent 90 % au lieu de 100 % : corrigez-les sur la page Bâtiment." });
    shares(100, null);
    expect((await refused(importRows({ efaId: "resto", rows, shared: true }))).status).toBe(422);
    shares(60, 40);
    expect((await refused(importRows({ efaId: "entrepot", rows, shared: true }))).message).toContain("Pas de compteur commun");
    expect(calls).toHaveLength(0);
  });

  it("une clé envoyée par le navigateur est ignorée : seule la clé saisie avec les EFA compte", async () => {
    await importRows({ efaId: "resto", rows, shared: true, split: [{ efaId: "resto", percent: "99" }, { efaId: "bureaux", percent: "1" }] });
    expect(kwh("resto", 1)).toBe(2400);
  });

  it("cloisonnement : le locataire des bureaux ne peut pas écrire sur le restaurant par la répartition (404)", async () => {
    currentUser = { id: "locataire", role: "TENANT" };
    expect(await refused(importRows({ efaId: "bureaux", rows, shared: true }))).toEqual({ status: 404, message: "EFA introuvable." });
    expect(calls).toHaveLength(0);
  });
});
