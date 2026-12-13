// Tâche 1.1 — le bâtiment est-il concerné par le décret tertiaire ? Fonction PURE : testée dans assujettissement.test.ts.
//
// Règle (Code de la construction et de l'habitation, art. R. 174-22) : bâtiment dont la surface de plancher consacrée à des
// activités tertiaires est supérieure ou égale à 1 000 m². Simplification du prototype : la surface utilisée est la surface
// du bâtiment saisie sur la fiche ; le cumul de plusieurs bâtiments d'un même site (autre cas d'assujettissement) n'est pas traité.
export const SUBJECT_THRESHOLD_M2 = 1000;
export const SUBJECT_SOURCE = "Code de la construction et de l'habitation, art. R. 174-22 (décret tertiaire)";

export type SubjectStatus = "ASSUJETTI" | "NON_ASSUJETTI" | "INCONNU";
export type Subjection = { status: SubjectStatus; message: string };

const m2 = (v: number) => `${v.toLocaleString("fr-FR").replace(/[  ]/g, " ")} m²`;

/** Phrase d'assujettissement à partir de la surface tertiaire (m²). */
export function subjection(surfaceM2: number | null | undefined): Subjection {
  if (typeof surfaceM2 !== "number" || !Number.isFinite(surfaceM2) || surfaceM2 <= 0) {
    return { status: "INCONNU", message: "Surface non renseignée : impossible de dire si le bâtiment est assujetti au décret tertiaire." };
  }
  const threshold = m2(SUBJECT_THRESHOLD_M2);
  return surfaceM2 >= SUBJECT_THRESHOLD_M2
    ? { status: "ASSUJETTI", message: `${m2(surfaceM2)} de tertiaire, au-delà du seuil de ${threshold} : bâtiment assujetti au décret tertiaire.` }
    : { status: "NON_ASSUJETTI", message: `${m2(surfaceM2)} de tertiaire, sous le seuil de ${threshold} : bâtiment non assujetti (sauf cumul avec d'autres bâtiments du site).` };
}
