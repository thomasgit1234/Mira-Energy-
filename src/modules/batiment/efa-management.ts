// Phase 01 — créer, modifier, supprimer une EFA ; ajouter un bâtiment ; rattacher un compte locataire (D27). Serveur uniquement.
// Accès : propriétaire ou administrateur, et seulement sur ses propres bâtiments (D22). EFA hors périmètre = 404.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser, type CurrentUser } from "@/lib/session";
import { USER_ROLE_LABELS, canEditBuilding, isUserRole } from "./access";
import { assertRnbFree, loadZoneTable, saveBuildingSchema } from "./building";
import { validateBuildingInput, type BuildingIssue } from "./building-form";
import { isDeletionConfirmed } from "./building-deletion";
import { deletionProblem, newEfaId, validateEfaInput, type EfaData, type EfaIssue } from "./efa-form";
import { userCanAccessEfa } from "./efa-selection";
import { BatimentError } from "./site";
import { readStations, type Station } from "./stations-source";
import type { DepartmentZone } from "./zone-rules";

export class EfaSaveError extends BatimentError {
  constructor(
    status: number,
    message: string,
    public readonly issues: EfaIssue[] = [],
    public readonly buildingIssues: BuildingIssue[] = [],
  ) {
    super(status, message);
  }
}

const efaFields = { entityType: z.string().max(40), role: z.string().max(40), siret: z.string().max(40), surface: z.union([z.string().max(40), z.number()]), meterShare: z.string().max(20).optional() };
const createSchema = z.object({ efaId: z.string().min(1), ...efaFields });
const updateSchema = z.object({ id: z.string().min(1), ...efaFields });
const idSchema = z.object({ id: z.string().min(1) });
const deleteBuildingSchema = z.object({ buildingId: z.string().min(1).max(100), confirm: z.string().max(40) });
const occupantSchema = z.object({ id: z.string().min(1), email: z.string().trim().min(3).max(200) });
const buildingSchema = z.object({ building: saveBuildingSchema.omit({ efaId: true }).extend({ stationCode: z.string().max(20) }), efa: z.object(efaFields) });

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw new EfaSaveError(400, "Requête invalide.");
  return r.data;
}

async function editor(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new EfaSaveError(401, "Aucun utilisateur connecté (lancez `npm run demo` pour créer le compte de démonstration).");
  if (!canEditBuilding(user)) {
    const role = isUserRole(user.role) ? USER_ROLE_LABELS[user.role] : user.role;
    throw new EfaSaveError(403, `Modification refusée : un ${role} ne gère pas les EFA (seul le propriétaire le peut).`);
  }
  return user;
}

/** EFA de l'utilisateur, avec son bâtiment et les surfaces des autres EFA. */
async function ownedEfa(user: CurrentUser, id: string) {
  const efa = (await userCanAccessEfa(user.id, id))
    ? await db.eFA.findUnique({
      where: { id },
      include: {
        surfaces: { select: { surfaceM2: true } },
        building: { select: { id: true, surfaceTotal: true, efAs: { select: { id: true, surfaceTotal: true } } } },
        _count: { select: { consumptions: true } },
      },
    })
    : null;
  if (!efa) throw new EfaSaveError(404, "EFA introuvable.");
  return efa;
}

function accept(check: ReturnType<typeof validateEfaInput>): EfaData {
  if (!check.ok) throw new EfaSaveError(422, "Enregistrement refusé : corrigez les points signalés.", check.issues);
  return check.data;
}

/** Ajoute une EFA au bâtiment de l'EFA `efaId`. */
export async function createEfa(body: unknown): Promise<{ id: string }> {
  const user = await editor();
  const { efaId, ...input } = parse(createSchema, body);
  const { building } = await ownedEfa(user, efaId);
  const data = accept(validateEfaInput(input, { buildingSurface: building.surfaceTotal, otherSurfaces: building.efAs.map((e) => e.surfaceTotal), lineSum: null }));
  return db.eFA.create({ data: { id: newEfaId(Date.now(), randomUUID()), buildingId: building.id, ...data }, select: { id: true } });
}

/** Modifie type, rôle, SIRET et surface. Ni les lignes de surface, ni les consommations, ni l'année de référence ne changent. */
export async function updateEfa(body: unknown): Promise<{ id: string }> {
  const user = await editor();
  const { id, ...input } = parse(updateSchema, body);
  const efa = await ownedEfa(user, id);
  const data = accept(validateEfaInput(input, {
    buildingSurface: efa.building.surfaceTotal, otherSurfaces: efa.building.efAs.filter((e) => e.id !== id).map((e) => e.surfaceTotal),
    lineSum: efa.surfaces.length === 0 ? null : efa.surfaces.reduce((s, l) => s + l.surfaceM2, 0),
  }));
  return db.eFA.update({ where: { id }, data, select: { id: true } });
}

/** Supprime une EFA sans consommation (et ses lignes de surface). La dernière EFA d'un bâtiment emporte le bâtiment. */
export async function deleteEfa(body: unknown): Promise<{ buildingDeleted: boolean }> {
  const user = await editor();
  const { id } = parse(idSchema, body);
  const efa = await ownedEfa(user, id);
  const problem = deletionProblem({ consumptionCount: efa._count.consumptions });
  if (problem) throw new EfaSaveError(409, problem);
  return db.$transaction(async (tx) => {
    // Condition répétée dans la requête : une consommation ajoutée entre-temps bloque la suppression.
    const { count } = await tx.eFA.deleteMany({ where: { id, consumptions: { none: {} } } });
    if (count === 0) throw new EfaSaveError(409, "Cette EFA vient de recevoir des consommations : elle n'a pas été supprimée.");
    const building = await tx.building.deleteMany({ where: { id: efa.building.id, efAs: { none: {} } } });
    return { buildingDeleted: building.count > 0 };
  });
}

/**
 * Supprime un bâtiment ENTIER (D34) : EFA, surfaces, consommations (validées comprises), répartitions par usage et
 * rattachements des locataires disparaissent en cascade (schéma, D3). Propriétaire seulement (403), sur ses bâtiments (404),
 * et après le mot de confirmation (422). Renvoie le nombre de bâtiments qui lui restent.
 */
export async function deleteBuilding(body: unknown): Promise<{ remainingBuildings: number }> {
  const user = await editor();
  const { buildingId, confirm } = parse(deleteBuildingSchema, body);
  if (!isDeletionConfirmed(confirm)) throw new EfaSaveError(422, "Suppression refusée : tapez SUPPRIMER pour confirmer.");
  const { count } = await db.building.deleteMany({ where: { id: buildingId, users: { some: { id: user.id } } } });
  if (count === 0) throw new EfaSaveError(404, "Bâtiment introuvable.");
  return { remainingBuildings: await db.building.count({ where: { users: { some: { id: user.id } } } }) };
}

/** Crée un bâtiment rattaché à l'utilisateur, avec sa première EFA (un bâtiment sans EFA serait invisible dans les autres pages). */
export async function createBuilding(body: unknown): Promise<{ efaId: string }> {
  const user = await editor();
  const { building, efa } = parse(buildingSchema, body);
  const check = validateBuildingInput(building, { efaSurfaces: [], stationCode: null, stationCodes: readStations().map((s) => s.code) });
  const first = validateEfaInput(efa, { buildingSurface: check.ok ? check.data.surfaceTotal : Number.POSITIVE_INFINITY, otherSurfaces: [], lineSum: null });
  if (!check.ok || !first.ok) {
    throw new EfaSaveError(422, "Enregistrement refusé : corrigez les points signalés.", first.ok ? [] : first.issues, check.ok ? [] : check.issues);
  }
  await assertRnbFree(check.data.rnbId);
  const efaId = newEfaId(Date.now(), randomUUID());
  await db.building.create({
    data: { ...check.data, climateZone: building.stationCode, users: { connect: { id: user.id } }, efAs: { create: { id: efaId, ...first.data } } },
  });
  return { efaId };
}

/** Rattache un compte locataire existant à une EFA : il ne verra qu'elle (D22). */
export async function attachOccupant(body: unknown): Promise<void> {
  const user = await editor();
  const { id, email } = parse(occupantSchema, body);
  await ownedEfa(user, id);
  const tenant = await db.user.findUnique({ where: { email: email.toLowerCase() }, select: { id: true, role: true } });
  if (tenant?.role !== "TENANT") throw new EfaSaveError(404, "Aucun compte locataire avec cette adresse.");
  await db.eFA.update({ where: { id }, data: { occupants: { connect: { id: tenant.id } } } });
}

export async function detachOccupant(body: unknown): Promise<void> {
  const user = await editor();
  const { id, email } = parse(occupantSchema, body);
  await ownedEfa(user, id);
  await db.eFA.update({ where: { id }, data: { occupants: { disconnect: { email } } } });
}

export type NewBuildingContext = { stations: Station[]; departmentZones: DepartmentZone[] | null; zoneTableProblem: string | null };

/** De quoi afficher le formulaire « nouveau bâtiment » ; null si l'utilisateur n'a pas le droit d'en créer un. */
export async function loadNewBuildingContext(): Promise<NewBuildingContext | null> {
  const user = await getCurrentUser();
  if (!user || !canEditBuilding(user)) return null;
  const zones = loadZoneTable();
  return { stations: readStations(), departmentZones: zones.rows, zoneTableProblem: zones.problem };
}
