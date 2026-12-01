"use client";
// Tâche 2.1 — factures PDF (propane ici, gaz naturel dans GasReview.tsx) : lecture (serveur), relecture et correction, puis enregistrement.
// Rien n'est enregistré avant le clic ; le serveur recontrôle et recalcule tout (mêmes fonctions : propane-consumption.ts).
import { useRef, useState } from "react";
import styles from "./Collecte.module.css";
import { GasReview } from "./GasReview";
import { MONTH_LABELS } from "./manual";
import {
  PROPANE_FACTOR_SOURCE, checkDelivery, findDuplicates, spreadDeliveries, type Delivery, type DeliveryText, type DuplicateKind,
} from "./propane-consumption";
import { KIND_LABELS, type ExtractedInvoice, type InvoiceKind } from "./propane-invoice";
import { GAS_KIND_LABELS, type GasInvoiceKind } from "./gas-invoice";
import type { ExtractionResult } from "./invoice-repository";
import type { ImportResult } from "./repository";

type Row = DeliveryText & { key: string; included: boolean; invoice: ExtractedInvoice; duplicate: DuplicateKind };

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const text = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));
const OTHER_KINDS: InvoiceKind[] = ["ABONNEMENT", "CONTROLE", "MISE_EN_SERVICE", "AUTRE"];
const GAS_KINDS: GasInvoiceKind[] = ["RELEVE", "ESTIMATION", "REGULARISATION", "MISE_EN_SERVICE", "AUTRE"];

function toRows(invoices: ExtractedInvoice[]): Row[] {
  const list = invoices.filter((i) => i.kind === "LIVRAISON").sort((a, b) => (a.deliveryDate ?? "").localeCompare(b.deliveryDate ?? ""));
  const duplicates = findDuplicates(list);
  return list.map((invoice, i) => ({
    key: `${invoice.file}#${invoice.page}#${i}`, invoice, duplicate: duplicates[i], included: duplicates[i] === null,
    date: invoice.deliveryDate ?? "", litres: text(invoice.litres), density: text(invoice.density),
  }));
}

export function InvoiceForm({ efaId }: { efaId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<"read" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setResult(null);
    setExtraction(null);
    setRows([]);
    setBusy("read");
    try {
      const body = new FormData();
      for (const f of files) body.append("files", f);
      const res = await fetch("/api/collecte/factures", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Lecture impossible.");
      setExtraction(data);
      setRows(toRows(data.invoices));
    } catch {
      setError("Le serveur ne répond pas. Vérifiez que `npm run dev` tourne.");
    } finally {
      setBusy(null);
    }
  }

  function edit(key: string, patch: Partial<Row>) {
    setError(null);
    setResult(null);
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }
  function reset() {
    setExtraction(null);
    setRows([]);
    setError(null);
    setResult(null);
    if (input.current) input.current.value = "";
  }

  const checks = new Map(rows.map((r) => [r.key, checkDelivery(r)]));
  const kept = rows.filter((r) => r.included);
  const invalid = kept.filter((r) => !checks.get(r.key)!.ok).length;
  const use = spreadDeliveries(kept.flatMap((r): Delivery[] => {
    const c = checks.get(r.key)!;
    return c.ok ? [c.delivery] : [];
  }));
  const first = use.months[0], last = use.months[use.months.length - 1];

  async function save() {
    setBusy("save");
    setError(null);
    try {
      const res = await fetch("/api/collecte/factures", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ efaId, deliveries: kept.map(({ date, litres, density }) => ({ date, litres, density })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Enregistrement impossible.");
      setResult({ reports: data.reports, summary: data.summary });
    } catch {
      setError("Le serveur ne répond pas. Vérifiez que `npm run dev` tourne.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Factures de gaz et de propane">
      <div className={styles.toolbar}>
        <label>Factures PDF (une ou plusieurs)
          <input ref={input} type="file" accept=".pdf,application/pdf" multiple data-testid="invoice-files" disabled={busy !== null} onChange={(e) => onFiles(e.target.files)} />
        </label>
        {extraction && <button type="button" className={styles.secondary} onClick={reset}>Recommencer</button>}
      </div>
      <p className={styles.hintSmall}>
        Gaz naturel : Gaz de France, GDF SUEZ, ENGIE. Propane en citerne : Butagaz. Les PDF sont lus sur le serveur de l&apos;application, sans service extérieur, et ne sont pas
        conservés. Propane : pour compléter un historique déjà importé, joignez aussi la dernière facture déjà enregistrée : elle sert de point de départ.
      </p>
      {busy === "read" && <p role="status">Lecture des factures…</p>}
      {error && <p className={styles.msgErr} role="alert">{error}</p>}

      {extraction && (
        <>
          <div className={styles.summary} role="status" data-testid="extraction-summary">
            <div><span className={styles.k}>Pages lues</span><strong data-testid="page-count">{extraction.pageCount}</strong></div>
            {extraction.gas.length > 0 && <div><span className={styles.k}>Factures de gaz</span><strong data-testid="gas-count">{extraction.gas.length}</strong></div>}
            {GAS_KINDS.map((k) => ({ k, n: extraction.gas.filter((i) => i.kind === k).length })).filter((x) => x.n > 0).map(({ k, n }) => (
              <div key={k}><span className={styles.k}>Gaz : {GAS_KIND_LABELS[k]}</span><strong data-testid={`gas-${k}`}>{n}</strong></div>
            ))}
            {rows.length > 0 && <div><span className={styles.k}>Livraisons de propane</span><strong data-testid="delivery-count">{rows.length}</strong></div>}
            {OTHER_KINDS.map((k) => ({ k, n: extraction.invoices.filter((i) => i.kind === k).length })).filter((x) => x.n > 0).map(({ k, n }) => (
              <div key={k}><span className={styles.k}>{KIND_LABELS[k]}</span><strong>{n}</strong></div>
            ))}
            <div><span className={styles.k}>À relire</span><strong data-testid="review-count">{extraction.gas.filter((i) => i.issues.length > 0).length + rows.filter((r) => r.duplicate !== null || r.invoice.issues.length > 0 || !checks.get(r.key)!.ok).length}</strong></div>
            {extraction.rejected.length > 0 && <div><span className={styles.k}>Non lues</span><strong data-testid="rejected-count">{extraction.rejected.length}</strong></div>}
          </div>
          {extraction.rejected.length > 0 && (
            <ul className={styles.errors} role="alert" data-testid="rejected">
              {extraction.rejected.map((r, i) => <li key={i}>{r.file}{r.page !== null ? `, page ${r.page}` : ""} : {r.message}</li>)}
            </ul>
          )}
        </>
      )}

      {extraction && extraction.gas.length > 0 && <GasReview efaId={efaId} invoices={extraction.gas} />}

      {rows.length > 0 && (
        <>
          <h2>Propane : relecture des livraisons</h2>
          <p className={styles.hintSmall}>Corrigez une valeur ou décochez une ligne. Abonnements, contrôles et frais n&apos;ont pas de quantité : ils sont ignorés.</p>
          <div className={styles.scroll} style={{ maxHeight: 460, overflowY: "auto" }}>
            <table className={styles.table} data-testid="deliveries">
              <thead><tr><th>Garder</th><th>Facture</th><th>Livraison</th><th>Litres</th><th>kg par litre</th><th className={styles.num}>kg</th><th>À relire</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const c = checks.get(r.key)!;
                  const bad = (f: keyof DeliveryText) => (!c.ok && c.issues.some((i) => i.field === f) ? styles.bad : undefined);
                  const label = `facture ${r.invoice.number ?? "sans numéro"}`;
                  const notes = [
                    ...(r.duplicate === "EXACT" ? ["Facture déjà lue (doublon)."] : []),
                    ...(r.duplicate === "SUSPECT" ? ["Doublon probable : même date et même quantité sous un autre numéro. Cochez si les deux livraisons ont eu lieu."] : []),
                    ...r.invoice.issues,
                    ...(c.ok ? [] : c.issues.map((i) => i.message)),
                  ];
                  return (
                    <tr key={r.key} data-testid="delivery" data-number={r.invoice.number ?? ""} data-duplicate={r.duplicate ?? "NON"}>
                      <td><input type="checkbox" style={{ width: "auto" }} checked={r.included} aria-label={`Garder la ${label}`} onChange={(e) => edit(r.key, { included: e.target.checked })} /></td>
                      <td>{r.invoice.number ?? "—"}<div className={styles.hintSmall}>{r.invoice.file}, p. {r.invoice.page}</div></td>
                      <td><input type="date" value={r.date} className={bad("date")} aria-label={`Date, ${label}`} onChange={(e) => edit(r.key, { date: e.target.value })} /></td>
                      <td><input inputMode="decimal" value={r.litres} className={bad("litres")} style={{ width: 90 }} aria-label={`Litres, ${label}`} onChange={(e) => edit(r.key, { litres: e.target.value })} /></td>
                      <td><input inputMode="decimal" value={r.density} className={bad("density")} style={{ width: 90 }} aria-label={`Masse volumique, ${label}`} onChange={(e) => edit(r.key, { density: e.target.value })} /></td>
                      <td className={styles.num}>{c.ok ? nf.format(c.delivery.kg) : "—"}</td>
                      <td className={notes.length > 0 ? styles.cellError : undefined}>{notes.length > 0 ? notes.join(" ") : "✓"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h2>Propane : consommation estimée</h2>
          <p className={styles.hintSmall}>
            Une livraison n&apos;est pas la consommation du mois. Hypothèse à confirmer avec Mira : chaque livraison remplace le propane consommé
            depuis la précédente, réparti à parts égales sur les jours. La première livraison ne fait que remplir la citerne. Seuls les mois
            entièrement couverts sont enregistrés. Conversion : {PROPANE_FACTOR_SOURCE}.
          </p>
          {use.warnings.length > 0 && <ul className={styles.errors}>{use.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          <div className={styles.scroll}>
            <table className={styles.table} data-testid="years">
              <thead><tr><th>Année</th><th className={styles.num}>Livré (kg)</th><th className={styles.num}>Mois complets</th><th className={styles.num}>Consommé estimé (kg)</th><th className={styles.num}>kWh enregistrés</th></tr></thead>
              <tbody>
                {use.years.map((y) => (
                  <tr key={y.year} data-testid={`year-${y.year}`}>
                    <td>{y.year}</td><td className={styles.num}>{nf.format(y.deliveredKg)}</td><td className={styles.num}>{y.completeMonths} / 12</td>
                    <td className={styles.num}>{nf.format(y.usedKg)}</td><td className={styles.num}>{nf0.format(y.usedKwh)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={styles.actions}>
            <button type="button" className={styles.primary} data-testid="save" onClick={save} disabled={busy !== null || invalid > 0 || use.months.length === 0}>
              {busy === "save" ? "Enregistrement…" : `Enregistrer ${use.months.length} mois de propane`}
            </button>
          </div>
          <p className={styles.hintSmall}>
            {invalid > 0 ? `${invalid} livraison(s) à corriger ou à décocher avant d'enregistrer.`
              : first && last ? `De ${MONTH_LABELS[first.month - 1].toLowerCase()} ${first.year} à ${MONTH_LABELS[last.month - 1].toLowerCase()} ${last.year}. Les mois sont enregistrés non validés ; un mois déjà validé n'est jamais écrasé.`
              : "Aucun mois complet à enregistrer."}
          </p>
        </>
      )}

      {result && (
        <div className={`${styles.report} ${result.summary.skippedCount > 0 ? styles.reportWarn : ""}`} role="status" data-testid="report">
          <p><strong>{result.summary.writtenCount}</strong> mois de propane enregistrés (non validés).</p>
          {result.summary.skippedCount > 0 && <p><strong>{result.summary.skippedCount}</strong> mois ignorés car déjà validés.</p>}
          <p><a href="/collecte/courbes">Voir les courbes par énergie</a></p>
        </div>
      )}
    </section>
  );
}
