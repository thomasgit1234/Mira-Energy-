// Tâche 2.1 / phase 10 — lecture des factures FICTIVES de gaz naturel du jeu de démonstration (fournisseur fictif « Énergie Démo »,
// générées par scripts/generer-jeu-demo.mjs). PUR : testé dans demo-invoice.test.ts.
//
// ⚠️ C'est le SEUL fichier qui connaît cette mise en page (une facture par page, un relevé par facture). Le résultat a la même
// forme qu'une facture de gaz réelle (GasInvoice) : relecture, répartition par mois et enregistrement sont ceux du gaz (D24).
// Une facture n'est reconnue que si elle se déclare elle-même FICTIVE : aucune facture réelle ne peut passer par ce lecteur.
// Règles : une valeur non trouvée vaut null et est signalée, jamais devinée.
import { checkGasInvoice, type GasInvoice, type GasLine } from "./gas-invoice";
import { frNumber } from "./propane-invoice";

const MARK = /^FACTURE FICTIVE - DÉMONSTRATION$/m;
const SUPPLIER = /^Fournisseur fictif : Énergie Démo$/m;
const DATE = String.raw`(\d{2})\/(\d{2})\/(\d{4})`;
const AMOUNT = String.raw`(\d{1,3}(?: \d{3})*,\d{2}) EUR`;

/** Facture du jeu de démonstration : bandeau « FACTURE FICTIVE » ET fournisseur fictif, sur gaz naturel. */
export function isDemoInvoice(pages: string[][]): boolean {
  const text = pages.flat().join("\n");
  return MARK.test(text) && SUPPLIER.test(text) && /^Énergie : gaz naturel$/m.test(text);
}

function iso(d: string, m: string, y: string): string | null {
  const day = `${y}-${m}-${d}`;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : null;
}

/** Une facture par page portant le bandeau. */
export function parseDemoInvoices(pages: string[][], file: string): GasInvoice[] {
  return pages.flatMap((lines, i) => (MARK.test(lines.join("\n")) ? [parsePage(lines, file, i + 1)] : []));
}

function parsePage(lines: string[], file: string, page: number): GasInvoice {
  const text = lines.join("\n");
  const find = (re: RegExp) => re.exec(text);
  const int = (re: RegExp) => {
    const m = find(re);
    return m ? frNumber(m[1]) : null;
  };
  const issues: string[] = [];

  const head = find(new RegExp(String.raw`^Facture fictive n° (DEMO-[A-Z0-9-]+) du ${DATE}$`, "m"));
  const period = find(new RegExp(String.raw`^Relevé du ${DATE} au ${DATE}$`, "m"));
  const from = period ? iso(period[1], period[2], period[3]) : null;
  const to = period ? iso(period[4], period[5], period[6]) : null;
  const meter = find(/^Point de comptage fictif : (\S+)$/m)?.[1] ?? null;
  const oldIndex = int(/^Index début : (\d+) m3$/m);
  const newIndex = int(/^Index fin : (\d+) m3$/m);
  const m3 = int(/^Volume : (\d+) m3$/m);
  const coefficient = int(/^Coefficient de conversion : (\d+,\d+) kWh\/m3$/m);
  const kwh = int(/^Consommation : (\d+) kWh PCS$/m);
  const amount = (label: string) => frNumber(find(new RegExp(String.raw`^${label} : ${AMOUNT}$`, "m"))?.[1]);

  const lineList: GasLine[] = [];
  if (from === null || to === null || from > to) issues.push("Période du relevé illisible.");
  else if (meter === null || oldIndex === null || newIndex === null || m3 === null || coefficient === null || kwh === null) {
    issues.push("Relevé incomplet (compteur, index, volume, coefficient ou kWh non lu).");
  } else {
    const printed = (iso: string) => iso.split("-").reverse().join("/");
    lineList.push({ label: "Relevé", printedFrom: printed(from), printedTo: printed(to), from, to, meter, oldIndex, newIndex, m3, coefficient, kwh });
  }

  const invoice: Omit<GasInvoice, "issues"> = {
    file, page,
    kind: lineList.length > 0 ? "RELEVE" : "AUTRE",
    number: head?.[1] ?? null,
    date: head ? iso(head[2], head[3], head[4]) : null,
    base: lineList.length > 0 ? "RELEVE" : null,
    profile: null,
    lines: lineList,
    totalHt: amount("Montant HT"),
    totalVat: amount("TVA 20 %"),
    totalTtc: amount("Montant TTC"),
  };
  return { ...invoice, issues: [...issues, "Facture FICTIVE (jeu de démonstration).", ...checkGasInvoice(invoice)] };
}
