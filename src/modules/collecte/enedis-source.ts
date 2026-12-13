// Tâche 2.1 — export Enedis « historique de consommation » du décret tertiaire (une ligne par PRM, une colonne par année).
// PUR (serveur et navigateur) : testé dans enedis-source.test.ts.
//
// ⚠️ C'est le SEUL fichier qui connaît ce format. Les colonnes d'années sont DÉTECTÉES (AAAA_kWh), jamais codées en dur.
// L'export est annuel, le modèle est mensuel : chaque année est répartie à parts égales sur ses jours (D24). Le total annuel est
// exact ; le profil mensuel est FORFAITAIRE et marqué comme tel (il ne reflète ni l'hiver ni l'activité).
import { MIN_YEAR } from "@/lib/domain";

export type EnedisYear = { year: number; kwh: number | null };
export type EnedisSite = {
  line: number;
  prm: string;
  label: string;
  commune: string;
  /** Mise en service, AAAA-MM-JJ, ou null. */
  startDate: string | null;
  comment: string;
  years: EnedisYear[];
  issues: string[];
};
export type EnedisFile = { years: number[]; sites: EnedisSite[]; fileIssues: string[] };

export const MAX_SITES = 500;
export const MAX_YEAR_KWH = 1e9;
const YEAR_COLUMN = /^(\d{4})_KWH$/i;

function isoDate(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : text.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/** « 12 345 », « 12345,5 », « 2.4E5 » → nombre ; vide → null ; illisible, négatif ou démesuré → NaN. */
export function parseAnnualKwh(text: string): number | null {
  const t = text.replace(/\s/g, "").replace(",", ".");
  if (t === "") return null;
  return /^\d+(\.\d+)?(e\+?\d+)?$/i.test(t) && Number(t) <= MAX_YEAR_KWH ? Number(t) : Number.NaN;
}

export function parseEnedisRows(rows: string[][]): EnedisFile {
  const fail = (message: string): EnedisFile => ({ years: [], sites: [], fileIssues: [message] });
  const head = rows.findIndex((r) => r.some((c) => c?.trim().toUpperCase() === "PRM") && r.some((c) => YEAR_COLUMN.test(c?.trim() ?? "")));
  if (head < 0) return fail("Format non reconnu : il faut une colonne « PRM » et des colonnes « AAAA_kWh » (export Enedis du décret tertiaire).");
  const headers = rows[head].map((h) => h.trim().toUpperCase());
  const columns = headers
    .flatMap((h, i) => {
      const m = YEAR_COLUMN.exec(h);
      return m ? [{ year: Number(m[1]), i }] : [];
    })
    .sort((a, b) => a.year - b.year);
  const years = columns.map((c) => c.year);
  if (new Set(years).size !== years.length) return fail("Deux colonnes portent la même année.");
  const cell = (r: string[], name: string) => (r[headers.indexOf(name)] ?? "").trim();

  const body = rows.slice(head + 1).map((r, i) => ({ r, line: head + 2 + i })).filter(({ r }) => r.some((c) => c.trim() !== ""));
  if (body.length === 0) return fail("Le fichier ne contient aucun PRM.");
  if (body.length > MAX_SITES) return fail(`Trop de lignes (${body.length}, maximum ${MAX_SITES}).`);
  const seen = new Set<string>();
  const sites = body.map(({ r, line }): EnedisSite => {
    const prm = cell(r, "PRM"), status = cell(r, "STATUT"), dateText = cell(r, "DATE_MES");
    const issues: string[] = [];
    if (!/^\d{14}$/.test(prm)) issues.push("PRM : 14 chiffres attendus (zéros de tête perdus ?).");
    else if (seen.has(prm)) issues.push("PRM déjà présent dans le fichier : il serait compté deux fois.");
    seen.add(prm);
    if (status !== "" && status.toUpperCase() !== "OK") issues.push(`Statut Enedis « ${status} » : donnée à vérifier.`);
    const startDate = isoDate(dateText);
    if (dateText !== "" && startDate === null) issues.push("Date de mise en service illisible.");
    const values = columns.map(({ year, i }) => ({ year, kwh: parseAnnualKwh(r[i] ?? "") }));
    const bad = values.filter((v) => Number.isNaN(v.kwh)).map((v) => v.year);
    if (bad.length > 0) issues.push(`kWh illisibles pour ${bad.join(", ")}.`);
    return {
      line, prm, startDate, issues, label: cell(r, "RAISON_SOCIALE"), commune: cell(r, "COMMUNE"), comment: cell(r, "COMMENTAIRE"),
      years: values.map((v) => ({ year: v.year, kwh: Number.isNaN(v.kwh) ? null : v.kwh })),
    };
  });
  return { years, sites, fileIssues: [] };
}

export type AnnualRow = { year: number; kwh: number; included: boolean; note: string };

/** Somme des PRM choisis, année par année. Une année incomplète est décochée avec la raison, jamais complétée. */
export function sumSites(file: Pick<EnedisFile, "years">, sites: EnedisSite[], now = new Date()): AnnualRow[] {
  return file.years.flatMap((year) => {
    const values = sites.map((s) => ({ start: s.startDate, kwh: s.years.find((y) => y.year === year)?.kwh ?? null }));
    const known = values.filter((v) => v.kwh !== null);
    if (known.length === 0) return [];
    const notes: string[] = [];
    if (year < MIN_YEAR) notes.push(`Avant ${MIN_YEAR} : hors période du décret.`);
    if (year >= now.getFullYear()) notes.push("Année non terminée.");
    if (values.some((v) => v.start !== null && v.start > `${year}-01-01` && v.start <= `${year}-12-31`)) {
      notes.push("Mise en service en cours d'année : consommation partielle.");
    }
    // Un compteur pas encore en service cette année-là n'est pas une donnée manquante.
    const missing = values.filter((v) => v.kwh === null && (v.start === null || v.start <= `${year}-12-31`));
    if (missing.length > 0) notes.push(`Donnée absente pour ${missing.length} compteur(s) sur ${sites.length} : total partiel.`);
    return [{ year, kwh: known.reduce((t, v) => t + v.kwh!, 0), included: notes.length === 0, note: notes.join(" ") }];
  });
}

export type AnnualText = { year: string; kwh: string };

/** Contrôle d'une année relue : même fonction dans le formulaire et sur le serveur. */
export function checkAnnual(a: AnnualText, now = new Date()): { ok: true; year: number; kwh: number } | { ok: false; message: string } {
  const year = /^\d{4}$/.test(a.year) ? Number(a.year) : 0;
  if (year < MIN_YEAR || year >= now.getFullYear()) return { ok: false, message: `Année attendue : de ${MIN_YEAR} à ${now.getFullYear() - 1} (année terminée).` };
  const kwh = parseAnnualKwh(a.kwh);
  if (kwh === null || Number.isNaN(kwh)) return { ok: false, message: "kWh : un nombre positif ou nul." };
  return { ok: true, year, kwh };
}

/** 12 mois au prorata des jours ; la somme est exactement le total annuel (arrondis cumulés). */
export function spreadYear(year: number, kwh: number): { month: number; kwh: number }[] {
  const days = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(year, i + 1, 0)).getUTCDate());
  const total = days.reduce((s, d) => s + d, 0);
  const cents = Math.round(kwh * 100);
  let passed = 0, done = 0;
  return days.map((d, i) => {
    passed += d;
    const until = Math.round((cents * passed) / total);
    const month = { month: i + 1, kwh: (until - done) / 100 };
    done = until;
    return month;
  });
}
