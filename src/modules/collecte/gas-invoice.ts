// Tâche 2.1 — lecture d'une facture de gaz naturel (Gaz de France Provalys, GDF SUEZ, ENGIE). PUR : testé dans gas-invoice.test.ts.
//
// ⚠️ C'est le SEUL fichier qui connaît la mise en page de ces factures (2 à 4 pages : résumé, puis détail). Un autre fournisseur =
// un autre lecteur, à côté de celui-ci. Seules les lignes principales « Consommation du… / Estimation du… » (avec n° de compteur et
// index) sont lues : les sous-lignes par tranche de prix et les lignes TICGN répètent les mêmes kWh.
// Règles : une valeur non trouvée vaut null et est signalée, jamais devinée. Le nom, l'adresse et le PCE du client ne sont pas lus.
import { frNumber } from "./propane-invoice";

export type GasInvoiceKind = "RELEVE" | "ESTIMATION" | "REGULARISATION" | "MISE_EN_SERVICE" | "AUTRE";

export const GAS_KIND_LABELS: Record<GasInvoiceKind, string> = {
  RELEVE: "relevé",
  ESTIMATION: "estimation",
  REGULARISATION: "régularisation",
  MISE_EN_SERVICE: "mise en service",
  AUTRE: "autre facture",
};

export type GasLine = {
  /** Libellé imprimé : « Consommation », « Estimation », « Consommation TQ1 ». */
  label: string;
  /** Période telle qu'imprimée (l'année manque parfois), puis en dates AAAA-MM-JJ, bornes incluses. */
  printedFrom: string;
  printedTo: string;
  from: string;
  to: string;
  meter: string;
  oldIndex: number;
  newIndex: number;
  /** Vide sur une estimation. */
  m3: number | null;
  coefficient: number;
  /** kWh PCS de la facture. */
  kwh: number;
};

export type GasInvoice = {
  file: string;
  page: number;
  kind: GasInvoiceKind;
  number: string | null;
  date: string | null;
  base: "RELEVE" | "ESTIMATION" | null;
  /** Profil et consommation annuelle de référence (CAR), tels qu'imprimés. */
  profile: string | null;
  lines: GasLine[];
  totalHt: number | null;
  totalVat: number | null;
  totalTtc: number | null;
  /** Points à relire, en français ; vide = tous les recoupements sont bons. */
  issues: string[];
};

/** Écart admis entre (index × coefficient) et les kWh d'une estimation : le nouvel index est arrondi au m³. */
export const ESTIMATE_TOLERANCE_KWH = 10;
const READING_TOLERANCE_KWH = 1;

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const AMOUNT = String.raw`(-?\d{1,3}(?: ?\d{3})*,\d{2}) €`;
const DAY = String.raw`(\d{2}\/\d{2}(?:\/\d{2,4})?)`;
const MAIN_LINE = new RegExp(String.raw`^((?:Consommation|Estimation)(?: [A-Z]+\d+)?) du ${DAY} au ${DAY}(?: \*\*)? (\d+) (\d+) (\d+) (?:(-?\d+) )?(\d+,\d+) (-?\d+)(?= |$)`);
const COVER = /Profil et CAR/;

/** « -1 024,50 » → -1024.5 ; texte illisible → null. */
function signed(text: string | undefined): number | null {
  const t = text ?? "";
  const n = frNumber(t.replace(/^-/, ""));
  return n === null ? null : t.startsWith("-") ? -n : n;
}

function isoOf(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}

/**
 * « 05/01 », « 05/01/13 » → date. Sans année imprimée : la dernière date possible qui ne dépasse pas `notAfter`
 * (date de la facture pour une fin de période, fin de période pour un début).
 */
export function resolveDay(text: string, notAfter: string): string | null {
  const [d, m, y] = text.split("/").map(Number);
  if (y !== undefined) return isoOf(y < 100 ? 2000 + y : y, m, d);
  const last = Number(notAfter.slice(0, 4));
  for (const year of [last, last - 1]) {
    const day = isoOf(year, m, d);
    if (day !== null && day <= notAfter) return day;
  }
  return null;
}

export function isGasInvoice(pages: string[][]): boolean {
  const text = pages.flat().join("\n");
  return COVER.test(text) && /Gaz naturel/i.test(text) && /\b(GDF SUEZ|ENGIE|GAZ DE FRANCE)\b/i.test(text);
}

/** Toutes les factures d'un fichier : une facture commence à chaque page qui porte « Profil et CAR ». */
export function parseGasInvoices(pages: string[][], file: string): GasInvoice[] {
  const starts = pages.flatMap((p, i) => (COVER.test(p.join("\n")) ? [i] : []));
  return starts.map((start, i) => parseOne(pages.slice(start, starts[i + 1] ?? pages.length), file, start + 1));
}

function parseOne(pages: string[][], file: string, page: number): GasInvoice {
  const cover = pages[0].join("\n");
  const all = pages.flat();
  const find = (re: RegExp) => re.exec(cover)?.[1];

  const printed = new RegExp(String.raw`facture\b[^\n]*? du (\d{1,2}) (${MONTHS.join("|")}) (\d{4})`, "i").exec(cover);
  const date = printed ? isoOf(Number(printed[3]), MONTHS.indexOf(printed[2].toLowerCase()) + 1, Number(printed[1])) : null;
  const baseText = find(/Cette facture est basée sur (le relevé|une estimation)/i);
  const issues: string[] = [];
  const lines: GasLine[] = [];
  for (const l of all) {
    const m = MAIN_LINE.exec(l);
    if (!m) {
      // Une ligne principale abîmée ne doit pas disparaître en silence.
      if (/^(Consommation|Estimation)(?: [A-Z]+\d+)? du .* \d+ \d+ \d+ /.test(l)) issues.push(`Ligne de consommation non lue : « ${l} ».`);
      continue;
    }
    const to = date === null ? null : resolveDay(m[3], date);
    const from = to === null ? null : resolveDay(m[2], to);
    if (from === null || to === null || from > to) {
      issues.push(`Période illisible : du ${m[2]} au ${m[3]}.`);
      continue;
    }
    lines.push({
      label: m[1], printedFrom: m[2], printedTo: m[3], from, to, meter: m[4], oldIndex: Number(m[5]), newIndex: Number(m[6]),
      m3: m[7] === undefined ? null : Number(m[7]), coefficient: frNumber(m[8])!, kwh: Number(m[9]),
    });
  }

  const base = baseText === undefined ? null : /relevé/i.test(baseText) ? "RELEVE" : "ESTIMATION";
  let kind: GasInvoiceKind = "AUTRE";
  if (lines.some((l) => l.kwh < 0)) kind = "REGULARISATION";
  else if (lines.length > 0 && base !== null) kind = base;
  else if (lines.length === 0 && all.some((l) => /^Relève à la mise en service/i.test(l))) kind = "MISE_EN_SERVICE";

  const invoice: GasInvoice = {
    file, page, kind, base, date, lines,
    number: find(/facture n° (\d+)/i) ?? find(/^N° ?(\d+)/m) ?? null,
    profile: find(/Profil et CAR : (P\d{2}(?: \d{3})+)/) ?? null,
    totalHt: signed(find(new RegExp(String.raw`total HTVA\s+${AMOUNT}`, "i"))),
    totalVat: signed(find(new RegExp(String.raw`Total TVA \(TVA payée sur les débits\)\s+${AMOUNT}`, "i"))),
    totalTtc: signed(find(new RegExp(String.raw`total TTC\s+${AMOUNT}`, "i"))),
    issues: [],
  };
  invoice.issues = [...issues, ...checkGasInvoice(invoice)];
  return invoice;
}

/** Recoupements internes : ce que la lecture doit vérifier sans connaître la réponse. */
export function checkGasInvoice(i: Omit<GasInvoice, "issues">): string[] {
  const issues: string[] = [];
  if (i.number === null) issues.push("Numéro de facture non lu.");
  if (i.date === null) issues.push("Date de facture non lue.");
  if (i.totalHt === null || i.totalVat === null || i.totalTtc === null) issues.push("Totaux non lus.");
  else if (Math.abs(i.totalHt + i.totalVat - i.totalTtc) > 0.015) issues.push("HT + TVA ne donne pas le TTC : relire la facture.");
  if (i.kind === "AUTRE") issues.push("Aucune ligne de consommation reconnue : relire la facture.");
  // Régularisation : kWh et index ne se recoupent pas ligne par ligne (une partie annule une facture précédente).
  if (i.kind === "REGULARISATION") return issues;
  for (const l of i.lines) {
    const period = `du ${l.printedFrom} au ${l.printedTo}`;
    if (l.m3 !== null && l.newIndex - l.oldIndex !== l.m3) issues.push(`Index et m³ incohérents ${period}.`);
    const computed = (l.m3 ?? l.newIndex - l.oldIndex) * l.coefficient;
    const tolerance = l.m3 !== null ? READING_TOLERANCE_KWH : ESTIMATE_TOLERANCE_KWH;
    if (Math.abs(computed - l.kwh) > tolerance) issues.push(`m³ × coefficient ne donne pas les kWh ${period} : relire la facture.`);
  }
  return issues;
}
