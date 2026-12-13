// Clé de répartition d'un compteur commun à plusieurs EFA d'un même bâtiment (D33). PUR (serveur et navigateur) :
// testé dans sharing-key.test.ts. Partagé par le module bâtiment (saisie de la part de chaque EFA, avec l'EFA) et par la
// collecte (répartition des kWh d'un compteur importé une seule fois, écriture sur chaque EFA par saveConsumption).
// Règles : la part de chaque EFA est saisie avec l'EFA (aucune valeur par défaut, rien n'est deviné) ; la clé du bâtiment
// réunit les EFA qui ont une part : au moins deux, chaque part > 0, total = 100 % ; le total de chaque mois est conservé au
// centime près (la dernière EFA reçoit le reste de l'arrondi).

export type SharePart = { efaId: string; percent: number };

/** Écart toléré sur le total des parts (arrondis comme 33,33 + 33,33 + 33,34). */
export const SHARE_TOTAL_TOLERANCE = 0.01;

const round2 = (v: number) => Math.round(v * 100) / 100;
const fr = (v: number) => String(round2(v)).replace(".", ",");

/** « 75 », « 75 % », « 70,59 », « 3/4 » → pourcentage ; texte illisible → null. */
export function parsePercent(text: string): number | null {
  const t = text.trim().replace(/\s|%/g, "").replace(",", ".");
  const fraction = /^(\d+)\/(\d+)$/.exec(t);
  if (fraction) return Number(fraction[2]) === 0 ? null : round2((Number(fraction[1]) / Number(fraction[2])) * 100);
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** Part saisie avec une EFA : vide → null (pas de compteur commun) ; sinon un pourcentage dans ]0 ; 100]. */
export function checkMeterShare(text: string | undefined): { ok: true; percent: number | null } | { ok: false; message: string } {
  if (text === undefined || text.trim() === "") return { ok: true, percent: null };
  const percent = parsePercent(text);
  if (percent === null) return { ok: false, message: "Part illisible : un pourcentage (ex. 75 ou 70,59) ou une fraction (ex. 3/4)." };
  if (percent <= 0 || percent > 100) return { ok: false, message: "La part doit être comprise entre 0 (exclu) et 100 %." };
  return { ok: true, percent };
}

export type BuildingKey = {
  /** EFA qui ont une part, dans l'ordre reçu. */
  parts: SharePart[];
  total: number;
  ok: boolean;
  /** Résumé en français : la clé, ou ce qu'il faut corriger. */
  message: string;
};

/** Clé du bâtiment, à partir des parts saisies avec ses EFA. */
export function buildingKey(efas: { id: string; meterSharePercent: number | null }[]): BuildingKey {
  const parts = efas.flatMap((e) => (e.meterSharePercent === null ? [] : [{ efaId: e.id, percent: e.meterSharePercent }]));
  const total = round2(parts.reduce((s, p) => s + p.percent, 0));
  if (parts.length < 2) {
    return { parts, total, ok: false, message: "Pas de compteur commun : il faut une part (en %) sur au moins deux EFA du bâtiment." };
  }
  if (parts.some((p) => !(p.percent > 0 && p.percent <= 100))) return { parts, total, ok: false, message: "Une part est hors de ]0 ; 100] %." };
  if (Math.abs(total - 100) > SHARE_TOTAL_TOLERANCE) {
    return { parts, total, ok: false, message: `Les parts des EFA totalisent ${fr(total)} % au lieu de 100 % : corrigez-les sur la page Bâtiment.` };
  }
  return { parts, total, ok: true, message: `Clé du compteur commun : ${parts.map((p) => `${fr(p.percent)} %`).join(" / ")} (total 100 %).` };
}

/** Partage une quantité selon les parts : arrondi au centime, la dernière part reçoit le reste (somme exacte). */
export function splitAmount(kwh: number, parts: SharePart[]): number[] {
  const total = parts.reduce((s, p) => s + p.percent, 0);
  const cents = Math.round(kwh * 100);
  const shares = parts.map((p) => Math.round((cents * p.percent) / total));
  shares[shares.length - 1] = cents - shares.slice(0, -1).reduce((s, c) => s + c, 0);
  return shares.map((c) => c / 100);
}

/** Mois du compteur → mois de chaque EFA, dans l'ordre de la clé. */
export function splitMonths<M extends { month: number; kwh: number }>(months: M[], parts: SharePart[]): { efaId: string; percent: number; months: M[] }[] {
  const amounts = months.map((m) => splitAmount(m.kwh, parts));
  return parts.map((p, i) => ({ efaId: p.efaId, percent: p.percent, months: months.map((m, k) => ({ ...m, kwh: amounts[k][i] })) }));
}
