// Site de l'utilisateur courant : bâtiment et EFA, lus en base. Serveur uniquement.
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { canEditBuilding, isUserRole, USER_ROLE_LABELS } from "./access";
import { efaLabel, pickEfaId } from "./efa-choice";
import { rememberedEfaId, userEfaIds } from "./efa-selection";

/**
 * Tranche d'altitude du site de démo (Laon) pour le Cabs : « < 400 m », À CONFIRMER (IGN).
 * Constante isolée (D15) : pas de champ en base ; sera remplacée quand la tâche 1.1 saura lire l'altitude.
 */
export const SITE_ALTITUDE_BAND = "<400" as const;
export const SITE_ALTITUDE_NOTE = "altitude à confirmer (IGN)";

export class BatimentError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "BatimentError";
  }
}

export type SiteEfa = {
  id: string;
  entityType: string;
  role: string;
  /** Libellé lisible : activité OPERAT · surface · rôle (sélecteur d'EFA). */
  label: string;
  /** Surface de l'EFA, repli sur celle du bâtiment (D14). */
  surfaceTotal: number;
  lines: { categoryCode: string; subCategoryCode: string; surfaceM2: number }[];
  /** Part de l'EFA dans le compteur commun du bâtiment (%, D33) ; null = pas de compteur commun. */
  meterSharePercent: number | null;
};

export type UserSite = {
  /** Utilisateur courant et ses droits (cloisonnement 9.3, D22). */
  user: { email: string; role: string; roleLabel: string; canEditBuilding: boolean };
  buildingId: string;
  postcode: string;
  city: string;
  /** EFA affichée par les pages (choix du sélecteur, sinon la première). */
  selectedEfaId: string;
  /** EFA du bâtiment VISIBLES par l'utilisateur (un locataire ne voit que la sienne), triées par id. */
  efas: SiteEfa[];
  /** Bâtiments où l'utilisateur a au moins une EFA visible (la première sert de lien), dans l'ordre des EFA. */
  buildings: { id: string; label: string; efaId: string }[];
};

/** Bâtiment de l'EFA choisie (efaId, sinon cookie du sélecteur, sinon première EFA). EFA d'un autre utilisateur → 404. */
export async function loadUserSite(efaId?: string): Promise<UserSite> {
  const user = await getCurrentUser();
  if (!user) throw new BatimentError(401, "Aucun utilisateur connecté (lancez `npm run demo` pour créer le compte de démonstration).");
  const visible = await userEfaIds(user.id); // cloisonnement 9.3 (D22)
  const selectedEfaId = pickEfaId(visible, efaId, efaId ? undefined : await rememberedEfaId());
  if (!selectedEfaId) {
    throw new BatimentError(404, efaId ? "EFA introuvable." : "Aucun bâtiment rattaché à cet utilisateur (lancez `npm run db:seed`).");
  }
  const selected = await db.eFA.findUniqueOrThrow({ where: { id: selectedEfaId }, select: { buildingId: true } });
  const building = await db.building.findUniqueOrThrow({
    where: { id: selected.buildingId },
    include: { efAs: { orderBy: { id: "asc" }, include: { surfaces: { orderBy: { surfaceM2: "desc" } } } } },
  });
  const mine = await db.eFA.findMany({ where: { id: { in: visible } }, orderBy: { id: "asc" }, select: { id: true, building: { select: { id: true, address: true, postcode: true, city: true } } } });
  const buildings = new Map<string, UserSite["buildings"][number]>();
  for (const e of mine) if (!buildings.has(e.building.id)) buildings.set(e.building.id, { id: e.building.id, label: `${e.building.address}, ${e.building.postcode} ${e.building.city}`, efaId: e.id });
  const categories = await db.referenceData.findMany({ where: { type: "CATEGORY" }, select: { code: true, label: true } });
  const categoryLabels = Object.fromEntries(categories.map((c) => [c.code, c.label]));
  return {
    user: { email: user.email, role: user.role, roleLabel: isUserRole(user.role) ? USER_ROLE_LABELS[user.role] : user.role, canEditBuilding: canEditBuilding(user) },
    selectedEfaId,
    buildingId: building.id,
    buildings: [...buildings.values()],
    postcode: building.postcode,
    city: building.city,
    efas: building.efAs.filter((e) => visible.includes(e.id)).map((e) => {
      const surfaceTotal = e.surfaceTotal ?? building.surfaceTotal;
      const lines = e.surfaces.map((s) => ({ categoryCode: s.categoryCode, subCategoryCode: s.subCategoryCode, surfaceM2: s.surfaceM2 }));
      return { id: e.id, entityType: e.entityType, role: e.role, label: efaLabel({ role: e.role, surfaceTotal, lines }, categoryLabels), surfaceTotal, lines, meterSharePercent: e.meterSharePercent };
    }),
  };
}
