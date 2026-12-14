// Tâches 1.1 / 1.2 — fiche bâtiment : lecture et enregistrement. Serveur uniquement.
// Les règles sont dans building-form.ts (pures) ; ici on charge, on contrôle l'accès et on écrit.
// Le bâtiment modifié est TOUJOURS celui de l'EFA choisie (même règle que les autres pages : loadUserSite).
import { join } from "node:path";
import { z } from "zod";
import { db } from "@/lib/db";
import { validateBuildingInput, zoneForPostcode, type BuildingIssue } from "./building-form";
import { BatimentError, SITE_ALTITUDE_BAND, SITE_ALTITUDE_NOTE, loadUserSite } from "./site";
import { DEPARTMENT_ZONES_FILE, readDepartmentZones } from "./zone-climatique";
import { readStations, type Station } from "./stations-source";
import type { DepartmentZone, ZoneResult } from "./zone-rules";

export type SheetEfa = {
  id: string;
  label: string;
  role: string;
  entityType: string;
  siret: string | null;
  ownSurface: number | null;
  /** Part de l'EFA dans le compteur commun du bâtiment (%, D33) ; null = pas de compteur commun. */
  meterSharePercent: number | null;
  /** Somme des lignes de surface ; null = aucune ligne. */
  lineSum: number | null;
  /** Nombre de lignes de surface par activité. */
  lineCount: number;
  /** Nombre d'années × énergies enregistrées : une EFA qui en a ne se supprime pas. */
  consumptionCount: number;
  /** Comptes locataires rattachés (9.3) ; vide pour qui ne peut pas modifier. */
  occupants: string[];
};

export type BuildingSheet = {
  buildingId: string;
  selectedEfaId: string;
  address: string;
  postcode: string;
  city: string;
  rnbId: string | null;
  surfaceTotal: number;
  /** Station de la correction climatique (Building.climateZone, D16). */
  stationCode: string;
  /** Tâche 1.2 : zone déduite du code postal, ou raison. */
  zone: ZoneResult;
  altitudeBand: string;
  altitudeNote: string;
  efas: SheetEfa[];
  /** Tous les bâtiments de l'utilisateur (une EFA visible de chacun, pour y aller). */
  buildings: { id: string; label: string; efaId: string }[];
  stations: Station[];
  /** Table département → zone, pour recalculer la zone dans le formulaire ; null si illisible. */
  departmentZones: DepartmentZone[] | null;
  zoneTableProblem: string | null;
  /** Cloisonnement (9.3, D22) : seuls le propriétaire et l'administrateur modifient la fiche. */
  canEdit: boolean;
  userRoleLabel: string;
};

export class BuildingSaveError extends BatimentError {
  constructor(status: number, message: string, public readonly issues: BuildingIssue[] = []) {
    super(status, message);
  }
}

export function loadZoneTable(): { rows: DepartmentZone[] | null; problem: string | null } {
  try {
    const t = readDepartmentZones(join(process.cwd(), DEPARTMENT_ZONES_FILE));
    return t.issues.length > 0 ? { rows: null, problem: `Table département → zone invalide : ${t.issues.join(" ; ")}` } : { rows: t.rows, problem: null };
  } catch (e) {
    return { rows: null, problem: e instanceof Error ? e.message : "Table département → zone illisible." };
  }
}

/** Fiche du bâtiment de l'EFA choisie (efaId, sinon sélecteur, sinon première EFA). */
export async function loadBuildingSheet(efaId?: string): Promise<BuildingSheet> {
  const site = await loadUserSite(efaId);
  const building = await db.building.findUniqueOrThrow({
    where: { id: site.buildingId },
    include: { efAs: { orderBy: { id: "asc" }, select: { id: true, surfaceTotal: true, siret: true, meterSharePercent: true, occupants: { select: { email: true }, orderBy: { email: "asc" } }, _count: { select: { consumptions: true } } } } },
  });
  const table = loadZoneTable();
  const details = new Map(building.efAs.map((e) => [e.id, e]));
  return {
    buildingId: building.id,
    selectedEfaId: site.selectedEfaId,
    address: building.address,
    postcode: building.postcode,
    city: building.city,
    rnbId: building.rnbId,
    surfaceTotal: building.surfaceTotal,
    stationCode: building.climateZone,
    zone: zoneForPostcode(table.rows, building.postcode, table.problem ?? undefined),
    altitudeBand: SITE_ALTITUDE_BAND,
    altitudeNote: SITE_ALTITUDE_NOTE,
    efas: site.efas.map((e) => {
      const d = details.get(e.id);
      return {
        id: e.id, label: e.label, role: e.role, entityType: e.entityType, siret: d?.siret ?? null, ownSurface: d?.surfaceTotal ?? null, meterSharePercent: d?.meterSharePercent ?? null,
        lineSum: e.lines.length === 0 ? null : e.lines.reduce((s, l) => s + l.surfaceM2, 0), lineCount: e.lines.length, consumptionCount: d?._count.consumptions ?? 0,
        occupants: site.user.canEditBuilding ? (d?.occupants ?? []).map((u) => u.email) : [],
      };
    }),
    buildings: site.buildings,
    stations: readStations(),
    departmentZones: table.rows,
    zoneTableProblem: table.problem,
    canEdit: site.user.canEditBuilding,
    userRoleLabel: site.user.roleLabel,
  };
}

/** ID-RNB unique sur la plateforme (409). */
export async function assertRnbFree(rnbId: string | null, buildingId?: string): Promise<void> {
  if (!rnbId) return;
  const other = await db.building.findFirst({ where: { rnbId, NOT: { id: buildingId ?? "" } }, select: { id: true } });
  if (!other) return;
  throw new BuildingSaveError(409, "Cet ID-RNB est déjà rattaché à un autre bâtiment.", [
    { field: "rnbId", message: "Cet ID-RNB est déjà rattaché à un autre bâtiment de la plateforme." },
  ]);
}

export const saveBuildingSchema = z.object({
  efaId: z.string().min(1).optional(),
  address: z.string().max(500),
  postcode: z.string().max(20),
  city: z.string().max(200),
  rnbId: z.string().max(40).nullable().transform((v) => v ?? ""),
  surfaceTotal: z.union([z.string().max(40), z.number()]),
  stationCode: z.string().max(20).optional(),
});

/** Enregistre adresse, code postal, ville, ID-RNB, surface et station du bâtiment de l'EFA choisie. Ne touche pas aux EFA. */
export async function saveBuilding(body: unknown): Promise<BuildingSheet> {
  const parsed = saveBuildingSchema.safeParse(body);
  if (!parsed.success) throw new BuildingSaveError(400, "Requête invalide : adresse, code postal, ville, ID-RNB et surface attendus.");
  const { efaId, ...input } = parsed.data;
  const sheet = await loadBuildingSheet(efaId); // 401 / 404 si l'EFA n'est pas à l'utilisateur
  if (!sheet.canEdit) {
    throw new BuildingSaveError(403, `Modification refusée : un ${sheet.userRoleLabel} ne modifie pas la fiche bâtiment (seul le propriétaire le peut).`);
  }
  const check = validateBuildingInput(input, { efaSurfaces: sheet.efas.map((e) => e.ownSurface), stationCode: sheet.stationCode, stationCodes: sheet.stations.map((s) => s.code) });
  if (!check.ok) throw new BuildingSaveError(422, "Enregistrement refusé : corrigez les points signalés.", check.issues);

  await assertRnbFree(check.data.rnbId, sheet.buildingId);
  await db.building.update({ where: { id: sheet.buildingId }, data: check.data });
  return loadBuildingSheet(sheet.selectedEfaId);
}
