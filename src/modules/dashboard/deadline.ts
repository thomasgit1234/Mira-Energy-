// Règles 7 et 8 du cadrage — prochaine échéance de déclaration OPERAT, calculée à partir de la date du jour. PUR : deadline.test.ts.
//
// Règle (Code de la construction et de l'habitation, art. R. 174-27) : les consommations de l'année N sont déclarées sur OPERAT
// au plus tard le 30 septembre de l'année N + 1 ; OPERAT délivre ensuite l'attestation annuelle (attestation numérique).
// Le 30 septembre lui-même compte encore pour l'année précédente.
export const DEADLINE_SOURCE = "Code de la construction et de l'habitation, art. R. 174-27 : déclaration avant le 30 septembre de l'année suivante";

export type NextDeclaration = {
  /** Année dont les consommations sont à déclarer. */
  consumptionYear: number;
  /** Date limite, AAAA-MM-JJ. */
  dueDate: string;
  /** Jours restants (0 = c'est aujourd'hui). */
  daysLeft: number;
  message: string;
};

const DAY_MS = 86_400_000;

/** Prochaine déclaration à faire, vue depuis `today` (date civile, l'heure est ignorée). */
export function nextDeclaration(today: Date): NextDeclaration {
  const y = today.getFullYear();
  const day = Date.UTC(y, today.getMonth(), today.getDate());
  const dueYear = day <= Date.UTC(y, 8, 30) ? y : y + 1;
  const due = Date.UTC(dueYear, 8, 30);
  const consumptionYear = dueYear - 1;
  return {
    consumptionYear,
    dueDate: `${dueYear}-09-30`,
    daysLeft: Math.round((due - day) / DAY_MS),
    message: `Prochaine déclaration : consommations ${consumptionYear} avant le 30/09/${dueYear} (attestation annuelle OPERAT).`,
  };
}
