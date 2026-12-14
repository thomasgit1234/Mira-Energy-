// D34 — suppression d'un bâtiment côté serveur (base simulée) : propriétaire seulement, mot de confirmation exigé,
// jamais le bâtiment d'un autre. La cascade (EFA, surfaces, consommations…) est assurée par le schéma (onDelete: Cascade, D3).
import { beforeEach, describe, expect, it, vi } from "vitest";

const buildings = new Map<string, string[]>(); // bâtiment → propriétaires
let currentUser: { id: string; email: string; role: string } = { id: "dupont", email: "demo@example.com", role: "OWNER" };

vi.mock("@/lib/db", () => ({
  db: {
    building: {
      deleteMany: vi.fn(async ({ where }: { where: { id: string; users: { some: { id: string } } } }) => {
        const owners = buildings.get(where.id);
        if (!owners || !owners.includes(where.users.some.id)) return { count: 0 };
        buildings.delete(where.id);
        return { count: 1 };
      }),
      count: vi.fn(async ({ where }: { where: { users: { some: { id: string } } } }) =>
        [...buildings.values()].filter((o) => o.includes(where.users.some.id)).length),
    },
  },
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: vi.fn(async () => currentUser) }));

const { deleteBuilding, EfaSaveError } = await import("./efa-management");

async function refused(body: unknown): Promise<{ status: number; message: string }> {
  try {
    await deleteBuilding(body);
  } catch (e) {
    if (e instanceof EfaSaveError) return { status: e.status, message: e.message };
    throw e;
  }
  throw new Error("aurait dû être refusé");
}

describe("suppression d'un bâtiment (D34)", () => {
  beforeEach(() => {
    buildings.clear();
    buildings.set("laon", ["dupont"]);
    buildings.set("autre", ["quelqu-un"]);
    currentUser = { id: "dupont", email: "demo@example.com", role: "OWNER" };
  });

  it("le propriétaire supprime son bâtiment après avoir tapé SUPPRIMER", async () => {
    expect(await deleteBuilding({ buildingId: "laon", confirm: " SUPPRIMER " })).toEqual({ remainingBuildings: 0 });
    expect(buildings.has("laon")).toBe(false);
  });

  it("sans le mot exact : refusé, rien n'est supprimé", async () => {
    expect(await refused({ buildingId: "laon", confirm: "supprimer" })).toEqual({ status: 422, message: "Suppression refusée : tapez SUPPRIMER pour confirmer." });
    expect(buildings.has("laon")).toBe(true);
  });

  it("le bâtiment d'un autre : 404, sans dire qu'il existe", async () => {
    expect(await refused({ buildingId: "autre", confirm: "SUPPRIMER" })).toEqual({ status: 404, message: "Bâtiment introuvable." });
    expect(buildings.has("autre")).toBe(true);
  });

  it("un locataire ne supprime jamais un bâtiment : 403", async () => {
    currentUser = { id: "dupont", email: "locataire.demo@example.com", role: "TENANT" };
    expect((await refused({ buildingId: "laon", confirm: "SUPPRIMER" })).status).toBe(403);
    expect(buildings.has("laon")).toBe(true);
  });

  it("requête mal formée : 400", async () => {
    expect((await refused({ confirm: "SUPPRIMER" })).status).toBe(400);
  });
});
