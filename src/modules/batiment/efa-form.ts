// Phase 01 — création et modification d'une EFA. Fonctions PURES, partagées par le formulaire (contrôle en direct) et le serveur
// (contrôle avant écriture) : testées dans efa-form.test.ts.
//
// Règles :
// - type d'entité et rôle : valeurs de src/lib/domain.ts ; SIRET facultatif (14 chiffres ; clé de contrôle fausse = avertissement) ;
// - surface propre obligatoire ; la somme des surfaces des EFA ne dépasse pas celle du bâtiment ;
// - une autre EFA sans surface propre compte pour tout le bâtiment (D14) : il faut la renseigner avant d'en ajouter une ;
// - si la surface ne correspond plus aux lignes de surface, un AVERTISSEMENT le dit (le Cabs devient non calculable) ;
// - part du compteur commun (D33) facultative : vide = l'EFA ne partage pas de compteur ; sinon un % dans ]0 ; 100].
import { ENTITY_TYPES, EFA_ROLES, type EfaRole, type EntityType } from "@/lib/domain";
import { hasValidKey } from "@/lib/siret";
import { checkMeterShare } from "@/lib/sharing-key";
import { parseSurface } from "./building-form";

export const ENTITY_LABELS: Record<EntityType, string> = {
  SASU: "Société (SASU)", SCI: "SCI", COLLECTIVITE: "Collectivité", PARTICULAR: "Particulier",
};
export const EFA_ROLE_LABELS: Record<EfaRole, string> = {
  OWNER_OCCUPIER: "Propriétaire occupant", LANDLORD: "Bailleur (propriétaire non occupant)", TENANT: "Locataire (preneur à bail)",
};

/** meterShare : part de l'EFA dans le compteur commun du bâtiment (%, D33) ; vide ou absent = pas de compteur commun. */
export type EfaInput = { entityType: string; role: string; siret: string; surface: string | number; meterShare?: string };
export type EfaData = { entityType: EntityType; role: EfaRole; siret: string | null; surfaceTotal: number; meterSharePercent: number | null };
export type EfaField = keyof EfaInput;
export type EfaIssue = { field: EfaField; message: string };
export type EfaCheck = { ok: true; data: EfaData; warnings: string[] } | { ok: false; issues: EfaIssue[]; warnings: string[] };

/** `otherSurfaces` : surfaces propres des AUTRES EFA du bâtiment (toutes, même celles d'un autre occupant). */
export type EfaContext = { buildingSurface: number; otherSurfaces: (number | null)[]; /** Somme des lignes de surface de l'EFA ; null = aucune ligne. */ lineSum: number | null };

const m2 = (v: number) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(v)} m²`;
const isOneOf = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v);

export function validateEfaInput(input: EfaInput, ctx: EfaContext): EfaCheck {
  const issues: EfaIssue[] = [];
  const warnings: string[] = [];
  const siret = input.siret.replace(/\s/g, "");
  const surface = parseSurface(input.surface);

  if (!isOneOf(ENTITY_TYPES, input.entityType)) issues.push({ field: "entityType", message: "Choisissez le type d'entité." });
  if (!isOneOf(EFA_ROLES, input.role)) issues.push({ field: "role", message: "Choisissez le rôle : propriétaire occupant, bailleur ou locataire." });
  if (siret !== "" && !/^\d{14}$/.test(siret)) issues.push({ field: "siret", message: "Un SIRET compte 14 chiffres (laissez vide s'il n'est pas connu)." });
  else if (siret !== "" && !hasValidKey(siret)) warnings.push("SIRET : clé de contrôle fausse, vérifiez la saisie.");

  if (!Number.isFinite(surface) || surface <= 0) issues.push({ field: "surface", message: "Surface invalide : un nombre de m² supérieur à 0." });
  else if (ctx.otherSurfaces.includes(null)) {
    issues.push({ field: "surface", message: "Une autre EFA de ce bâtiment n'a pas de surface propre (elle compte pour tout le bâtiment) : renseignez-la d'abord." });
  } else {
    const others = ctx.otherSurfaces.reduce<number>((s, v) => s + (v ?? 0), 0);
    if (surface + others > ctx.buildingSurface + 1e-9) {
      const free = Math.max(0, ctx.buildingSurface - others);
      issues.push({
        field: "surface",
        message: `Surface trop grande : il reste ${m2(free)} sur les ${m2(ctx.buildingSurface)} du bâtiment. Réduisez-la, ou corrigez la surface du bâtiment.`,
      });
    }
    if (ctx.lineSum !== null && Math.abs(ctx.lineSum - surface) > 0.01) {
      warnings.push(`Les surfaces par activité totalisent ${m2(ctx.lineSum)} : à mettre à jour dans « Surfaces », sinon le Cabs n'est pas calculable.`);
    }
  }
  const share = checkMeterShare(input.meterShare);
  if (!share.ok) issues.push({ field: "meterShare", message: share.message });
  if (issues.length > 0 || !share.ok) return { ok: false, issues, warnings };
  return {
    ok: true,
    data: { entityType: input.entityType as EntityType, role: input.role as EfaRole, siret: siret === "" ? null : siret, surfaceTotal: surface, meterSharePercent: share.percent },
    warnings,
  };
}

// Identifiants -----------------------------------------------------------------------------------------------------

/**
 * Les EFA créées dans l'application portent un identifiant « n… », trié APRÈS ceux du seed (UUID hexadécimaux) et par date de création :
 * la démo démarre toujours sur le restaurant (D18), et db:seed ne les prend jamais pour le site de démonstration.
 */
export const APP_EFA_PREFIX = "n";
export const newEfaId = (now: number, unique: string) => `${APP_EFA_PREFIX}${now.toString(36).padStart(9, "0")}-${unique}`;

/** Raison de refuser la suppression d'une EFA, ou null. Les consommations ne disparaissent jamais par ricochet. */
export function deletionProblem(e: { consumptionCount: number }): string | null {
  return e.consumptionCount > 0
    ? `Cette EFA a des consommations (${e.consumptionCount} année(s) × énergie) : supprimez-les d'abord dans Consommations › Supprimer.`
    : null;
}
