// Phase 01 / phase 10 — suppression d'un bâtiment entier (par exemple pour ressaisir le site avant la démonstration).
// Fonctions PURES, partagées par le bouton (contrôle en direct) et le serveur : testées dans building-deletion.test.ts.
//
// Règles (D34) : réservé au propriétaire ; il faut taper le mot de confirmation ; la suppression emporte, en cascade,
// les EFA, leurs surfaces par activité, leurs consommations (validées comprises), leurs répartitions par usage et les
// rattachements des locataires. Rien n'est récupérable : l'écran le dit, chiffres à l'appui, avant le clic.
export const BUILDING_CONFIRM_WORD = "SUPPRIMER";

export type BuildingContents = { efaCount: number; consumptionCount: number; surfaceLineCount: number; occupantCount: number };

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Ce qui disparaît avec le bâtiment, en français. */
export function deletionSummary(c: BuildingContents): string[] {
  const lines = [plural(c.efaCount, "EFA", "EFA")];
  if (c.surfaceLineCount > 0) lines.push(plural(c.surfaceLineCount, "ligne de surface par activité", "lignes de surface par activité"));
  lines.push(c.consumptionCount > 0
    ? `${plural(c.consumptionCount, "année × énergie", "années × énergie")} de consommations, mois validés compris`
    : "aucune consommation");
  if (c.occupantCount > 0) lines.push(plural(c.occupantCount, "rattachement de compte locataire (le compte lui-même est conservé)", "rattachements de comptes locataires (les comptes eux-mêmes sont conservés)"));
  return lines;
}

/** Le mot tapé autorise-t-il la suppression ? (majuscules exigées, espaces autour tolérés) */
export const isDeletionConfirmed = (typed: string) => typed.trim() === BUILDING_CONFIRM_WORD;
