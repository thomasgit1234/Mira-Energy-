/** Clé de contrôle (Luhn) d'un SIREN ou d'un SIRET ; les SIRET de La Poste suivent une autre règle. PUR. */
export function hasValidKey(digits: string): boolean {
  if (digits.startsWith("356000000")) return true;
  const sum = [...digits].reverse().reduce((s, c, i) => s + (i % 2 === 0 ? Number(c) : [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][Number(c)]), 0);
  return sum % 10 === 0;
}
