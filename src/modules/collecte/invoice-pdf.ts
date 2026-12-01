// Tâche 2.1 — texte d'un PDF, page par page, remis en lignes d'après la position des mots. Serveur uniquement.
// Le PDF est lu en mémoire : il n'est ni enregistré, ni envoyé à un service extérieur (aucune IA en ligne, marche hors ligne).
// Ce fichier ne connaît AUCUNE mise en page de facture : voir propane-invoice.ts.
import { getDocumentProxy } from "unpdf";

export const MAX_PDF_PAGES = 300;
/** Deux mots sont sur la même ligne si leurs hauteurs diffèrent de moins de 1,5 point. */
const LINE_TOLERANCE = 1.5;

export type TextItem = { x: number; y: number; text: string };

export class PdfReadError extends Error {}

/** Mots positionnés → lignes de haut en bas, mots de gauche à droite. PUR (testé sans PDF). */
export function itemsToLines(items: TextItem[]): string[] {
  const sorted = items.filter((i) => i.text.trim() !== "").sort((a, b) => b.y - a.y);
  const lines: { y: number; items: TextItem[] }[] = [];
  for (const item of sorted) {
    const last = lines[lines.length - 1];
    if (last && last.y - item.y < LINE_TOLERANCE) last.items.push(item);
    else lines.push({ y: item.y, items: [item] });
  }
  return lines.map((l) => l.items.sort((a, b) => a.x - b.x).map((i) => i.text.trim()).join(" ").replace(/\s+/g, " "));
}

/** Lignes de chaque page. PdfReadError (message en français) si le fichier n'est pas un PDF lisible. */
export async function readPdfPages(bytes: Uint8Array): Promise<string[][]> {
  if (new TextDecoder("latin1").decode(bytes.subarray(0, 5)) !== "%PDF-") throw new PdfReadError("Ce fichier n'est pas un PDF.");
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(bytes);
  } catch {
    throw new PdfReadError("PDF illisible (fichier abîmé ou protégé par un mot de passe).");
  }
  try {
    if (pdf.numPages > MAX_PDF_PAGES) throw new PdfReadError(`PDF trop long : ${pdf.numPages} pages (maximum ${MAX_PDF_PAGES}).`);
    const pages: string[][] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      pages.push(itemsToLines(content.items.flatMap((i) => ("str" in i ? [{ x: i.transform[4], y: i.transform[5], text: i.str }] : []))));
    }
    return pages;
  } catch (e) {
    if (e instanceof PdfReadError) throw e;
    throw new PdfReadError("PDF illisible (contenu d'une page abîmé).");
  } finally {
    await pdf.loadingTask.destroy();
  }
}
