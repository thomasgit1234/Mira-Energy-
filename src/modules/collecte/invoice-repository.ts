// Tâche 2.1 — factures PDF (propane, gaz naturel) : extraction (aucune écriture) puis enregistrement de ce qui a été relu. Serveur uniquement.
// L'écriture passe par importRows, donc par saveConsumption : source « PDF », TOUJOURS non validé, un mois validé n'est jamais écrasé.
// Les PDF ne sont pas conservés ; numéros de facture et montants ne sont pas enregistrés en base.
import { z } from "zod";
import { isDemoInvoice, parseDemoInvoices } from "./demo-invoice";
import { checkPeriod, findOverlaps, spreadPeriods, type GasUse, type Period, type PeriodIssue } from "./gas-consumption";
import { isGasInvoice, parseGasInvoices, type GasInvoice } from "./gas-invoice";
import { MAX_PDF_PAGES, PdfReadError, readPdfPages } from "./invoice-pdf";
import { checkDelivery, spreadDeliveries, type Delivery, type DeliveryIssue, type PropaneUse } from "./propane-consumption";
import { parsePropaneInvoice, type ExtractedInvoice, type PageResult } from "./propane-invoice";
import { CollecteError, importRows, loadCollecteContext, type ImportResult } from "./repository";

export const MAX_FILES = 60;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 40 * 1024 * 1024;

export type ExtractionResult = {
  pageCount: number;
  /** Factures de propane. */
  invoices: ExtractedInvoice[];
  /** Factures de gaz naturel. */
  gas: GasInvoice[];
  /** Pages ou fichiers non lus, avec la raison (page = null : tout le fichier). */
  rejected: { file: string; page: number | null; message: string }[];
};

/** Lit les factures. Réservé à un utilisateur connecté (401 / 404 de loadCollecteContext). */
export async function extractInvoices(files: File[]): Promise<ExtractionResult> {
  await loadCollecteContext();
  if (files.length === 0) throw new CollecteError(400, "Choisissez au moins un fichier PDF.");
  if (files.length > MAX_FILES) throw new CollecteError(400, `Trop de fichiers (maximum ${MAX_FILES}).`);
  if (files.reduce((s, f) => s + f.size, 0) > MAX_TOTAL_BYTES) throw new CollecteError(413, "Envoi trop volumineux (maximum 40 Mo au total).");

  const result: ExtractionResult = { pageCount: 0, invoices: [], gas: [], rejected: [] };
  for (const file of files) {
    const name = file.name.slice(0, 200);
    if (file.size > MAX_FILE_BYTES) {
      result.rejected.push({ file: name, page: null, message: "Fichier trop volumineux (maximum 10 Mo)." });
      continue;
    }
    try {
      const pages = await readPdfPages(new Uint8Array(await file.arrayBuffer()));
      result.pageCount += pages.length;
      // Le fournisseur est reconnu par le contenu : une facture de gaz tient sur plusieurs pages, une facture de propane sur une.
      // Les factures FICTIVES du jeu de démonstration (phase 10) ont leur propre lecteur et suivent ensuite le chemin du gaz.
      if (isDemoInvoice(pages)) {
        result.gas.push(...parseDemoInvoices(pages, name));
        continue;
      }
      if (isGasInvoice(pages)) {
        result.gas.push(...parseGasInvoices(pages, name));
        continue;
      }
      pages.map((lines, i): PageResult => parsePropaneInvoice(lines, name, i + 1)).forEach((r) => {
        if (r.ok) result.invoices.push(r.invoice);
        else result.rejected.push({ file: r.file, page: r.page, message: r.message });
      });
    } catch (e) {
      if (!(e instanceof PdfReadError)) throw e;
      result.rejected.push({ file: name, page: null, message: e.message });
    }
  }
  return result;
}

const cell = z.string().max(40);
export const saveDeliveriesSchema = z.object({
  efaId: z.string().min(1),
  deliveries: z.array(z.object({ date: cell, litres: cell, density: cell })).min(1).max(MAX_FILES * MAX_PDF_PAGES),
});

/** Livraisons relues → mois de propane. Le serveur recontrôle et recalcule tout : aucun kWh n'est accepté du navigateur. */
export async function saveDeliveries(rawInput: unknown): Promise<ImportResult & { years: PropaneUse["years"] }> {
  const parsed = saveDeliveriesSchema.safeParse(rawInput);
  if (!parsed.success) throw new CollecteError(400, "Requête invalide.");
  const issues: (DeliveryIssue & { line: number })[] = [];
  const deliveries: Delivery[] = [];
  parsed.data.deliveries.forEach((d, i) => {
    const c = checkDelivery(d);
    if (c.ok) deliveries.push(c.delivery);
    else issues.push(...c.issues.map((x) => ({ line: i + 1, ...x })));
  });
  if (issues.length > 0) throw new CollecteError(422, "Enregistrement refusé : corrigez les livraisons signalées.", issues);

  const use = spreadDeliveries(deliveries);
  if (use.months.length === 0) {
    throw new CollecteError(422, "Aucun mois complet à enregistrer : il faut au moins deux livraisons couvrant un mois entier.");
  }
  const rows = use.months.map((m) => ({ year: String(m.year), month: String(m.month), energy: "propane", kwh: m.kwh.toFixed(2) }));
  return { ...(await importRows({ efaId: parsed.data.efaId, rows })), years: use.years };
}

export const saveGasSchema = z.object({
  efaId: z.string().min(1),
  periods: z.array(z.object({ from: cell, to: cell, kwh: cell })).min(1).max(1000),
});

/** Périodes de gaz relues → mois de gaz. Le serveur recontrôle tout (dates, kWh, recouvrements) et refait la répartition. */
export async function saveGasPeriods(rawInput: unknown): Promise<ImportResult & { years: GasUse["years"] }> {
  const parsed = saveGasSchema.safeParse(rawInput);
  if (!parsed.success) throw new CollecteError(400, "Requête invalide.");
  const issues: (PeriodIssue & { line: number })[] = [];
  const periods: Period[] = [];
  parsed.data.periods.forEach((p, i) => {
    const c = checkPeriod(p);
    if (c.ok) periods.push(c.period);
    else issues.push(...c.issues.map((x) => ({ line: i + 1, ...x })));
  });
  if (issues.length > 0) throw new CollecteError(422, "Enregistrement refusé : corrigez les périodes signalées.", issues);
  const overlaps = findOverlaps(periods);
  if (overlaps.length > 0) throw new CollecteError(422, `Enregistrement refusé : ${overlaps[0]}`, overlaps);

  const use = spreadPeriods(periods);
  if (use.months.length === 0) throw new CollecteError(422, "Aucun mois complet à enregistrer : les périodes ne couvrent aucun mois entier.");
  const rows = use.months.map((m) => ({ year: String(m.year), month: String(m.month), energy: "gaz", kwh: m.kwh.toFixed(2) }));
  return { ...(await importRows({ efaId: parsed.data.efaId, rows })), years: use.years };
}
