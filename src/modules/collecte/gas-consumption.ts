// Tâche 2.1 — factures de gaz naturel → consommations mensuelles. PUR (serveur et navigateur) : testé dans gas-consumption.test.ts.
//
// Décision D24 (à confirmer avec Mira) :
// - on retient les RELEVÉS ; une estimation est remplacée par le relevé qui la couvre (jamais additionnée avec lui) ;
// - une période retenue est répartie à parts égales sur ses jours (bornes incluses), puis regroupée par mois civil ;
// - seuls les mois entièrement couverts sont proposés ; rien n'est inventé dans un trou ;
// - kWh PCS, tels que facturés : aucune conversion ici.
import { MIN_YEAR } from "@/lib/domain";
import type { GasInvoice } from "./gas-invoice";

export type PeriodText = { from: string; to: string; kwh: string };
export type Period = { from: string; to: string; kwh: number };
export type PeriodIssue = { field: keyof PeriodText; message: string };
/** INDEX = déduit de deux relevés successifs du même compteur, hors factures fournies. */
export type PeriodOrigin = "RELEVE" | "ESTIMATION" | "INDEX";

export const ORIGIN_LABELS: Record<PeriodOrigin, string> = { RELEVE: "relevé", ESTIMATION: "estimation", INDEX: "déduit des index" };
export const MAX_PERIOD_DAYS = 400;

export type GasPeriod = Period & { origin: PeriodOrigin; invoiceNumber: string | null; file: string | null; included: boolean; note: string };

const DAY_MS = 86_400_000;
const round2 = (v: number) => Math.round(v * 100) / 100;
const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const dayIso = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
const shift = (iso: string, days: number) => dayIso(dayNumber(iso) + days);
const frDay = (iso: string) => iso.split("-").reverse().join("/");
const overlap = (a: { from: string; to: string }, b: { from: string; to: string }) => a.from <= b.to && b.from <= a.to;
const span = (p: { from: string; to: string }) => `du ${frDay(p.from)} au ${frDay(p.to)}`;

/** Factures lues → périodes proposées, dans l'ordre. `included` = choix par défaut : relevés seulement. */
export function buildGasPeriods(invoices: GasInvoice[]): { periods: GasPeriod[]; notes: string[] } {
  const notes: string[] = [];
  const seen = new Set<string>();
  const list = [...invoices].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "")).filter((i) => {
    const key = `${i.number}|${i.date}`;
    if (i.number === null || !seen.has(key)) {
      seen.add(key);
      return true;
    }
    notes.push(`Facture ${i.number} lue deux fois : la seconde est ignorée.`);
    return false;
  });

  const readings = list.filter((i) => i.kind === "RELEVE").flatMap((i) => i.lines.map((l) => ({ i, l }))).sort((a, b) => a.l.from.localeCompare(b.l.from));
  const periods: GasPeriod[] = readings.map(({ i, l }, n) => {
    const clash = readings.slice(0, n).find((r) => overlap(r.l, l));
    return {
      from: l.from, to: l.to, kwh: l.kwh, origin: "RELEVE", invoiceNumber: i.number, file: i.file, included: clash === undefined,
      note: [...i.issues, ...(clash ? [`Recouvre le relevé ${span(clash.l)}.`] : [])].join(" "),
    };
  });

  const corrections = list.filter((i) => i.kind === "REGULARISATION");
  for (const i of list.filter((x) => x.kind === "ESTIMATION")) {
    for (const l of i.lines) {
      const by = readings.find((r) => overlap(r.l, l));
      const cancelled = corrections.find((c) => c.lines.some((x) => x.kwh < 0 && x.from === l.from && x.to === l.to));
      const note = by ? `Remplacée par le relevé ${span(by.l)}.`
        : cancelled ? `Annulée par la facture de régularisation ${cancelled.number ?? ""}.`
        : "Aucun relevé ne couvre cette estimation : cochez-la seulement faute de mieux.";
      periods.push({ from: l.from, to: l.to, kwh: l.kwh, origin: "ESTIMATION", invoiceNumber: i.number, file: i.file, included: false, note: [...i.issues, note].join(" ") });
    }
  }
  for (const c of corrections) {
    notes.push(`Facture ${c.number ?? "sans numéro"}${c.date ? ` du ${frDay(c.date)}` : ""} : régularisation, ses lignes corrigent une estimation et ne sont pas retenues.`);
  }

  // Continuité des index entre deux relevés successifs du même compteur.
  for (let n = 1; n < readings.length; n++) {
    const a = readings[n - 1].l, b = readings[n].l;
    if (a.meter !== b.meter || b.from <= a.to) continue;
    const gap = { from: shift(a.to, 1), to: shift(b.from, -1) };
    const m3 = b.oldIndex - a.newIndex;
    if (gap.from > gap.to) {
      if (m3 !== 0) notes.push(`Index discontinus au ${frDay(b.from)} : ${a.newIndex} puis ${b.oldIndex}. Une facture est peut-être mal lue.`);
      continue;
    }
    if (m3 < 0 || a.coefficient !== b.coefficient) {
      notes.push(`Aucun relevé ${span(gap)}.`);
      continue;
    }
    periods.push({
      ...gap, kwh: Math.round(m3 * a.coefficient), origin: "INDEX", invoiceNumber: null, file: null, included: false,
      note: `Aucun relevé facturé ici : ${m3} m³ entre les deux index relevés (${a.newIndex} → ${b.oldIndex}) × ${String(a.coefficient).replace(".", ",")}. À cocher si vous acceptez ce calcul.`,
    });
  }
  return { periods: periods.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to)), notes };
}

const isDay = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(`${t}T00:00:00Z`)) && dayIso(dayNumber(t)) === t;

/** Contrôle d'une période relue (texte des cases) : même fonction dans le formulaire et sur le serveur. */
export function checkPeriod(p: PeriodText, now = new Date()): { ok: true; period: Period } | { ok: false; issues: PeriodIssue[] } {
  const issues: PeriodIssue[] = [];
  const okFrom = isDay(p.from) && Number(p.from.slice(0, 4)) >= MIN_YEAR - 1;
  const okTo = isDay(p.to) && p.to <= now.toISOString().slice(0, 10);
  if (!okFrom) issues.push({ field: "from", message: `Début invalide (à partir de ${MIN_YEAR - 1}).` });
  if (!okTo) issues.push({ field: "to", message: "Fin invalide ou dans le futur." });
  if (okFrom && okTo && p.from > p.to) issues.push({ field: "to", message: "La fin précède le début." });
  else if (okFrom && okTo && dayNumber(p.to) - dayNumber(p.from) + 1 > MAX_PERIOD_DAYS) {
    issues.push({ field: "to", message: `Période trop longue (maximum ${MAX_PERIOD_DAYS} jours).` });
  }
  const t = p.kwh.replace(/\s/g, "").replace(",", ".");
  const kwh = /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
  if (!Number.isFinite(kwh)) issues.push({ field: "kwh", message: "kWh : un nombre positif ou nul." });
  return issues.length > 0 ? { ok: false, issues } : { ok: true, period: { from: p.from, to: p.to, kwh } };
}

/** Périodes qui se recouvrent (double comptage) : phrases en français, vide si tout va bien. */
export function findOverlaps(periods: Period[]): string[] {
  const s = [...periods].sort((a, b) => a.from.localeCompare(b.from));
  const out: string[] = [];
  let reach = s[0];
  for (const p of s.slice(1)) {
    if (overlap(reach, p)) out.push(`Les périodes ${span(reach)} et ${span(p)} se recouvrent : des jours seraient comptés deux fois.`);
    if (p.to > reach.to) reach = p;
  }
  return out;
}

export type GasMonth = { year: number; month: number; kwh: number };
export type GasYear = { year: number; kwh: number; completeMonths: number };
export type GasUse = { months: GasMonth[]; years: GasYear[]; warnings: string[] };

export function spreadPeriods(periods: Period[]): GasUse {
  const acc = new Map<string, { kwh: number; days: number }>();
  for (const p of periods) {
    const from = dayNumber(p.from), to = dayNumber(p.to);
    const perDay = p.kwh / (to - from + 1);
    for (let d = from; d <= to; d++) {
      const key = dayIso(d).slice(0, 7);
      const m = acc.get(key) ?? { kwh: 0, days: 0 };
      m.kwh += perDay;
      m.days += 1;
      acc.set(key, m);
    }
  }
  const warnings: string[] = [];
  const s = [...periods].sort((a, b) => a.from.localeCompare(b.from));
  for (let i = 1; i < s.length; i++) {
    const gap = { from: shift(s[i - 1].to, 1), to: shift(s[i].from, -1) };
    if (gap.from <= gap.to) warnings.push(`Aucune consommation retenue ${span(gap)} : les mois touchés ne sont pas enregistrés.`);
  }
  const all = [...acc].map(([key, m]) => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5)), ...m }));
  const months = all
    .filter((m) => m.year >= MIN_YEAR && m.days === new Date(Date.UTC(m.year, m.month, 0)).getUTCDate())
    .sort((a, b) => a.year - b.year || a.month - b.month)
    .map(({ year, month, kwh }) => ({ year, month, kwh: round2(kwh) }));
  if (all.some((m) => m.year < MIN_YEAR)) warnings.push(`Les mois avant ${MIN_YEAR} ne sont pas enregistrés (hors période du décret).`);
  const years = [...new Set(all.map((m) => m.year).filter((y) => y >= MIN_YEAR))].sort().map((year) => {
    const mine = months.filter((m) => m.year === year);
    return { year, kwh: Math.round(mine.reduce((t, m) => t + m.kwh, 0)), completeMonths: mine.length };
  });
  return { months, years, warnings };
}
