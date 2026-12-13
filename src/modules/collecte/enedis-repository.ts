// Tâche 2.1 — export Enedis (.xlsx) : lecture (aucune écriture) puis enregistrement des années relues. Serveur uniquement.
// Le fichier n'est pas conservé ; PRM, raison sociale et adresse ne sont pas enregistrés en base.
// Écriture par saveConsumption : source ENEDIS_EXPORT, TOUJOURS non validé, un mois validé n'est jamais écrasé.
import { z } from "zod";
import { saveConsumption } from "@/lib/consumption-writer";
import { summarizeImport } from "./csv-import";
import { checkAnnual, parseEnedisRows, spreadYear, type EnedisFile } from "./enedis-source";
import { CollecteError, assertEfaOwnedByCurrentUser, loadCollecteContext, type ImportResult, type SaveReport } from "./repository";
import { XlsxReadError, readXlsxRows } from "./xlsx-reader";

export const MAX_XLSX_BYTES = 5 * 1024 * 1024;

/** Lit l'export. Réservé à un utilisateur connecté (401 / 404 de loadCollecteContext). */
export async function extractEnedis(file: File | null): Promise<EnedisFile> {
  await loadCollecteContext();
  if (!file) throw new CollecteError(400, "Choisissez le fichier Excel (.xlsx) reçu d'Enedis.");
  if (file.size > MAX_XLSX_BYTES) throw new CollecteError(413, "Fichier trop volumineux (maximum 5 Mo).");
  try {
    const result = parseEnedisRows(readXlsxRows(new Uint8Array(await file.arrayBuffer())));
    if (result.fileIssues.length > 0) throw new CollecteError(422, result.fileIssues.join(" "));
    return result;
  } catch (e) {
    if (e instanceof XlsxReadError) throw new CollecteError(422, e.message);
    throw e;
  }
}

const cell = z.string().max(40);
export const saveEnedisSchema = z.object({ efaId: z.string().min(1), years: z.array(z.object({ year: cell, kwh: cell })).min(1).max(50) });

/** Années relues → 12 mois au prorata des jours. Le serveur recontrôle et refait la répartition. */
export async function saveEnedis(rawInput: unknown): Promise<ImportResult> {
  const parsed = saveEnedisSchema.safeParse(rawInput);
  if (!parsed.success) throw new CollecteError(400, "Requête invalide.");
  await assertEfaOwnedByCurrentUser(parsed.data.efaId);

  const checks = parsed.data.years.map((y) => checkAnnual(y));
  const issues = checks.flatMap((c, i) => (c.ok ? [] : [{ line: i + 1, message: c.message }]));
  if (issues.length > 0) throw new CollecteError(422, "Enregistrement refusé : corrigez les années signalées.", issues);
  const years = checks.flatMap((c) => (c.ok ? [c] : []));
  if (new Set(years.map((y) => y.year)).size !== years.length) throw new CollecteError(422, "Enregistrement refusé : une année apparaît deux fois.");

  const reports: SaveReport[] = [];
  for (const { year, kwh } of years) {
    const saved = await saveConsumption({
      efaId: parsed.data.efaId, year, energyType: "ELECTRICITY", source: "ENEDIS_EXPORT", months: spreadYear(year, kwh), validated: false,
      rawData: { spread: "ANNUAL", annualKwh: kwh }, // profil mensuel forfaitaire : affiché sur /collecte
    });
    reports.push({ year, energyType: "ELECTRICITY", writtenMonths: saved.writtenMonths, skipped: saved.skipped });
  }
  return { reports, summary: summarizeImport(reports) };
}
