// Tâche 2.1 — clé de répartition d'un compteur partagé entre plusieurs EFA du même bâtiment (écran 3 du cadrage).
// PUR (serveur et navigateur) : testé dans sharing-key.test.ts. On importe une seule fois le fichier du compteur (export Enedis
// ou CSV) ; chaque mois est réparti selon la clé saisie, puis écrit sur chaque EFA par saveConsumption (D33).
// Règles : au moins deux EFA, toutes différentes, chaque part > 0, total = 100 % ; le total de chaque mois est conservé au
// centime près (la dernière EFA reçoit le reste de l'arrondi). La clé est un choix de l'utilisateur : rien n'est deviné.

export type SharePartText = { efaId: string; percent: string };
export type SharePart = { efaId: string; percent: number };
export type ShareIssue = { efaId: string | null; message: string };

/** Écart toléré sur le total des parts (arrondis comme 33,33 + 33,33 + 33,34). */
export const SHARE_TOTAL_TOLERANCE = 0.01;
export const MAX_SHARE_PARTS = 20;

const round2 = (v: number) => Math.round(v * 100) / 100;

/** « 75 », « 75 % », « 70,59 », « 3/4 » → pourcentage ; texte illisible → null. */
export function parsePercent(text: string): number | null {
  const t = text.trim().replace(/\s|%/g, "").replace(",", ".");
  const fraction = /^(\d+)\/(\d+)$/.exec(t);
  if (fraction) return Number(fraction[2]) === 0 ? null : round2((Number(fraction[1]) / Number(fraction[2])) * 100);
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** Contrôle de la clé saisie. */
export function checkSharingKey(parts: SharePartText[]): { ok: true; parts: SharePart[]; total: number } | { ok: false; issues: ShareIssue[]; total: number | null } {
  const issues: ShareIssue[] = [];
  if (parts.length < 2) issues.push({ efaId: null, message: "Une clé de répartition concerne au moins deux EFA." });
  if (parts.length > MAX_SHARE_PARTS) issues.push({ efaId: null, message: `Trop d'EFA (maximum ${MAX_SHARE_PARTS}).` });
  if (new Set(parts.map((p) => p.efaId)).size !== parts.length) issues.push({ efaId: null, message: "Une EFA apparaît deux fois dans la clé." });
  const parsed: SharePart[] = [];
  for (const p of parts) {
    const percent = parsePercent(p.percent);
    if (percent === null) issues.push({ efaId: p.efaId, message: "Part illisible (ex. 75, 70,59 ou 3/4)." });
    else if (percent <= 0 || percent > 100) issues.push({ efaId: p.efaId, message: "Chaque part doit être comprise entre 0 (exclu) et 100 %." });
    else parsed.push({ efaId: p.efaId, percent });
  }
  const total = parsed.length === parts.length ? round2(parsed.reduce((s, p) => s + p.percent, 0)) : null;
  if (total !== null && Math.abs(total - 100) > SHARE_TOTAL_TOLERANCE) issues.push({ efaId: null, message: `Les parts totalisent ${String(total).replace(".", ",")} % au lieu de 100 %.` });
  return issues.length > 0 ? { ok: false, issues, total } : { ok: true, parts: parsed, total: total! };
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

/** Clé proposée par défaut : au prorata des surfaces (2 décimales, total exact de 100 %). Modifiable par l'utilisateur. */
export function surfaceKey(efas: { id: string; surfaceM2: number }[]): SharePartText[] {
  const usable = efas.filter((e) => Number.isFinite(e.surfaceM2) && e.surfaceM2 > 0);
  if (usable.length !== efas.length || usable.length === 0) return efas.map((e) => ({ efaId: e.id, percent: "" }));
  const percents = splitAmount(100, usable.map((e) => ({ efaId: e.id, percent: e.surfaceM2 })));
  return usable.map((e, i) => ({ efaId: e.id, percent: String(percents[i]).replace(".", ",") }));
}
