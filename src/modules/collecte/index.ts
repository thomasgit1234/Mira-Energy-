// API publique du module « collecte ». Les autres modules n'importent QUE depuis ce fichier.
// (repository.ts est réservé au serveur : ne pas l'importer dans un composant client.)
export const MODULE = "collecte" as const;
export { parseKwh, validateManualEntry, isEnergyType, MONTH_LABELS, ENERGY_LABELS, SOURCE_LABELS } from "./manual";
export type { EntryIssue, ManualEntryInput, ManualEntryResult } from "./manual";
export { parseConsumptionCsv, validateImportRows, groupForSave, parseMonth, parseEnergy, decodeCsvBytes, toImportSaveInputs, summarizeImport, MAX_IMPORT_ROWS } from "./csv-import";
export type { RawRow, ParsedFile, RowIssue, RowValue, CheckedRow, ImportBatch, ImportCheck, BatchResult, ImportSummary } from "./csv-import";
export { buildHistoryRequest, checkMeterId, normalizeMeterId, NETWORKS, PROPANE_NOTE, DEFAULT_RANGE, MIRA_DOMAINS } from "./history-request";
export type { NetworkEnergy, HistoryRequestInput, HistoryRequest, RequestIssue } from "./history-request";
export { loadCollecteContext, loadYear, saveManualEntry, importRows, assertEfaOwnedByCurrentUser, CollecteError } from "./repository";
export { buildEnergyCurves, pointsOfYear, segments, curveGaps, yearRanges, niceMax } from "./curves";
export type { CurveRecord, CurvePoint, CurveYear, EnergyCurve, EnergyCurves } from "./curves";
export { loadEnergyCurves } from "./curves-repository";
export type { EnergyCurvesContext } from "./curves-repository";
export { KIND_LABELS, parsePropaneInvoice, checkInvoice } from "./propane-invoice";
export type { ExtractedInvoice, InvoiceKind, PageResult } from "./propane-invoice";
export { PROPANE_KWH_PER_KG, PROPANE_FACTOR_SOURCE, checkDelivery, findDuplicates, spreadDeliveries } from "./propane-consumption";
export type { Delivery, DeliveryText, DeliveryIssue, DuplicateKind, PropaneUse } from "./propane-consumption";
export { MAX_FILES, MAX_FILE_BYTES, MAX_TOTAL_BYTES, extractInvoices, saveDeliveries } from "./invoice-repository";
export type { ExtractionResult } from "./invoice-repository";
export type { CollecteContext, CollectedYear, MonthState, YearState, SaveReport, ImportResult } from "./repository";
