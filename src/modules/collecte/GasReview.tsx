"use client";
// Tâche 2.1 — factures de gaz naturel : relecture des périodes, aperçu par année, enregistrement.
// Rien n'est enregistré avant le clic ; le serveur recontrôle et recalcule tout (mêmes fonctions : gas-consumption.ts).
import { useState } from "react";
import styles from "./Collecte.module.css";
import { ORIGIN_LABELS, buildGasPeriods, checkPeriod, findOverlaps, spreadPeriods, type GasPeriod, type Period, type PeriodText } from "./gas-consumption";
import type { GasInvoice } from "./gas-invoice";
import { MONTH_LABELS } from "./manual";
import type { ImportResult } from "./repository";

type Row = PeriodText & { key: string; included: boolean; source: GasPeriod };

const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

export function GasReview({ efaId, invoices }: { efaId: string; invoices: GasInvoice[] }) {
  const [built] = useState(() => buildGasPeriods(invoices));
  const [rows, setRows] = useState<Row[]>(() =>
    built.periods.map((p, i) => ({ key: String(i), included: p.included, source: p, from: p.from, to: p.to, kwh: String(p.kwh) })),
  );
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  function edit(key: string, patch: Partial<Row>) {
    setError(null);
    setResult(null);
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  const checks = new Map(rows.map((r) => [r.key, checkPeriod(r)]));
  const kept = rows.filter((r) => r.included);
  const invalid = kept.filter((r) => !checks.get(r.key)!.ok).length;
  const periods = kept.flatMap((r): Period[] => {
    const c = checks.get(r.key)!;
    return c.ok ? [c.period] : [];
  });
  const overlaps = findOverlaps(periods);
  const use = spreadPeriods(periods);
  const first = use.months[0], last = use.months[use.months.length - 1];
  const name = (m: { year: number; month: number }) => `${MONTH_LABELS[m.month - 1].toLowerCase()} ${m.year}`;
  // Une estimation remplacée par un relevé n'apporte rien : repliée par défaut.
  const isReplaced = (r: Row) => r.source.origin === "ESTIMATION" && !r.included && /Remplacée/.test(r.source.note);
  const hidden = rows.filter(isReplaced).length;
  const visible = showAll ? rows : rows.filter((r) => !isReplaced(r));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/collecte/factures", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ efaId, periods: kept.map(({ from, to, kwh }) => ({ from, to, kwh })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Enregistrement impossible.");
      setResult({ reports: data.reports, summary: data.summary });
    } catch {
      setError("Le serveur ne répond pas. Vérifiez que `npm run dev` tourne.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Factures de gaz naturel" data-testid="gas-review">
      <h2>Gaz naturel : relecture des périodes</h2>
      <p className={styles.hintSmall}>
        Seuls les relevés sont cochés. Une estimation est corrigée par le relevé suivant : l&apos;additionner compterait le gaz deux fois.
        kWh PCS, tels que facturés.
      </p>
      {built.notes.length > 0 && <ul className={styles.hintSmall} data-testid="gas-notes">{built.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      {hidden > 0 && (
        <p><button type="button" className={styles.secondary} onClick={() => setShowAll((v) => !v)} data-testid="toggle-estimates">
          {showAll ? "Masquer" : "Afficher"} les {hidden} estimations remplacées par un relevé
        </button></p>
      )}
      <div className={styles.scroll} style={{ maxHeight: 460, overflowY: "auto" }}>
        <table className={styles.table} data-testid="gas-periods">
          <thead><tr><th>Garder</th><th>Facture</th><th>Type</th><th>Début</th><th>Fin</th><th>kWh</th><th>À relire</th></tr></thead>
          <tbody>
            {visible.map((r) => {
              const c = checks.get(r.key)!;
              const bad = (f: keyof PeriodText) => (!c.ok && c.issues.some((i) => i.field === f) ? styles.bad : undefined);
              const label = r.source.invoiceNumber ? `facture ${r.source.invoiceNumber}` : "période déduite des index";
              const notes = [r.source.note, ...(c.ok ? [] : c.issues.map((i) => i.message))].filter(Boolean);
              return (
                <tr key={r.key} data-testid="gas-period" data-origin={r.source.origin} data-included={r.included}>
                  <td><input type="checkbox" style={{ width: "auto" }} checked={r.included} aria-label={`Garder la ${label}`} onChange={(e) => edit(r.key, { included: e.target.checked })} /></td>
                  <td>{r.source.invoiceNumber ?? "—"}{r.source.file && <div className={styles.hintSmall}>{r.source.file}</div>}</td>
                  <td><span className={`${styles.badge} ${r.source.origin === "RELEVE" ? styles.locked : styles.draft}`}>{ORIGIN_LABELS[r.source.origin]}</span></td>
                  <td><input type="date" value={r.from} className={bad("from")} aria-label={`Début, ${label}`} onChange={(e) => edit(r.key, { from: e.target.value })} /></td>
                  <td><input type="date" value={r.to} className={bad("to")} aria-label={`Fin, ${label}`} onChange={(e) => edit(r.key, { to: e.target.value })} /></td>
                  <td><input inputMode="decimal" value={r.kwh} className={bad("kwh")} style={{ width: 100 }} aria-label={`kWh, ${label}`} onChange={(e) => edit(r.key, { kwh: e.target.value })} /></td>
                  <td className={notes.length > 0 ? styles.cellError : undefined}>{notes.length > 0 ? notes.join(" ") : "✓"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>Gaz naturel : consommation par année</h2>
      <p className={styles.hintSmall}>
        Les périodes ne suivent pas les mois civils : chaque période est répartie à parts égales sur ses jours. Seuls les mois entièrement
        couverts sont enregistrés.
      </p>
      {(use.warnings.length > 0 || overlaps.length > 0) && <ul className={styles.errors} data-testid="gas-warnings">{[...overlaps, ...use.warnings].map((w) => <li key={w}>{w}</li>)}</ul>}
      <div className={styles.scroll}>
        <table className={styles.table} data-testid="gas-years">
          <thead><tr><th>Année</th><th className={styles.num}>Mois complets</th><th className={styles.num}>kWh enregistrés</th></tr></thead>
          <tbody>
            {use.years.map((y) => (
              <tr key={y.year} data-testid={`gas-year-${y.year}`}><td>{y.year}</td><td className={styles.num}>{y.completeMonths} / 12</td><td className={styles.num}>{nf0.format(y.kwh)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className={styles.msgErr} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} data-testid="save-gas" onClick={save} disabled={busy || invalid > 0 || overlaps.length > 0 || use.months.length === 0}>
          {busy ? "Enregistrement…" : `Enregistrer ${use.months.length} mois de gaz`}
        </button>
      </div>
      <p className={styles.hintSmall}>
        {invalid > 0 ? `${invalid} période(s) à corriger ou à décocher avant d'enregistrer.`
          : overlaps.length > 0 ? "Des périodes se recouvrent : décochez-en une."
          : first && last ? `De ${name(first)} à ${name(last)}. Les mois sont enregistrés non validés ; un mois déjà validé n'est jamais écrasé.`
          : "Aucun mois complet à enregistrer."}
      </p>
      {result && (
        <div className={`${styles.report} ${result.summary.skippedCount > 0 ? styles.reportWarn : ""}`} role="status" data-testid="gas-report">
          <p><strong>{result.summary.writtenCount}</strong> mois de gaz enregistrés (non validés).</p>
          {result.summary.skippedCount > 0 && <p><strong>{result.summary.skippedCount}</strong> mois ignorés car déjà validés.</p>}
          <p><a href="/collecte/courbes">Voir les courbes par énergie</a></p>
        </div>
      )}
    </section>
  );
}
