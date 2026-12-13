"use client";
// Suppression de consommations : on filtre, on coche, on voit ce qui va disparaître, on confirme en tapant un mot.
// Rien n'est supprimé avant la confirmation ; le serveur exige le même mot et vérifie que l'EFA est à l'utilisateur.
import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "./Collecte.module.css";
import { CONFIRM_WORD, backupCsv, groupKey, previewDeletion, type DeletableGroup } from "./deletion-rules";
import { ENERGY_LABELS, SOURCE_LABELS, isEnergyType } from "./manual";

type Props = { efaId: string; referenceYear: number | null; groups: DeletableGroup[] };
type Report = { deletedMonths: number; keptValidated: number };

const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const energyName = (e: string) => (isEnergyType(e) ? ENERGY_LABELS[e] : e);
const sourceName = (s: string) => SOURCE_LABELS[s] ?? s;
const ALL = "";

export function DeletionForm({ efaId, referenceYear, groups }: Props) {
  const router = useRouter();
  const [energy, setEnergy] = useState(ALL);
  const [source, setSource] = useState(ALL);
  const [from, setFrom] = useState(ALL);
  const [to, setTo] = useState(ALL);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [includeValidated, setIncludeValidated] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  const years = [...new Set(groups.map((g) => g.year))].sort((a, b) => a - b);
  const visible = groups.filter(
    (g) => (energy === ALL || g.energyType === energy) && (source === ALL || g.source === source) && (from === ALL || g.year >= Number(from)) && (to === ALL || g.year <= Number(to)),
  );
  // Ce qui est coché mais caché par un filtre n'est PAS supprimé : on ne supprime que ce qui se voit.
  const chosen = visible.filter((g) => selected.has(groupKey(g)));
  const preview = previewDeletion(chosen, includeValidated);
  const hasValidated = chosen.some((g) => g.months.some((m) => m.validated));
  const allChecked = visible.length > 0 && chosen.length === visible.length;

  function toggle(keys: string[], on: boolean) {
    setReport(null);
    setWord("");
    setSelected((s) => {
      const next = new Set(s);
      keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
      return next;
    });
  }
  function filter(set: (v: string) => void, v: string) {
    setWord("");
    set(v);
  }

  function download() {
    const url = URL.createObjectURL(new Blob(["﻿" + backupCsv(chosen)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sauvegarde-consommations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/collecte/consommations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ efaId, includeValidated, confirm: word.trim(), selections: chosen.map(({ year, energyType, source: s }) => ({ year, energyType, source: s })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Suppression impossible.");
      setReport({ deletedMonths: data.deletedMonths, keptValidated: data.keptValidated });
      setSelected(new Set());
      setIncludeValidated(false);
      setWord("");
      router.refresh();
    } catch {
      setError("Le serveur ne répond pas. Vérifiez que `npm run dev` tourne.");
    } finally {
      setBusy(false);
    }
  }

  const select = (label: string, value: string, set: (v: string) => void, options: [string, string][], id: string) => (
    <label>{label}
      <select value={value} data-testid={id} onChange={(e) => filter(set, e.target.value)}>
        <option value={ALL}>Toutes</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
  const yearOptions = years.map((y): [string, string] => [String(y), String(y)]);

  return (
    <section aria-label="Suppression de consommations">
      {report && (
        <div className={styles.report} role="status" data-testid="deletion-report">
          <p><strong>{report.deletedMonths}</strong> mois supprimés.</p>
          {report.keptValidated > 0 && <p><strong>{report.keptValidated}</strong> mois validés conservés.</p>}
        </div>
      )}
      {groups.length === 0 ? <p className={styles.empty} data-testid="nothing">Aucune consommation en base pour cette EFA.</p> : (
        <>
          <div className={styles.toolbar} style={{ marginTop: 14 }}>
            {select("Énergie", energy, setEnergy, [...new Set(groups.map((g) => g.energyType))].map((e) => [e, energyName(e)]), "filter-energy")}
            {select("Origine", source, setSource, [...new Set(groups.map((g) => g.source))].map((s) => [s, sourceName(s)]), "filter-source")}
            {select("De", from, setFrom, yearOptions, "filter-from")}
            {select("À", to, setTo, yearOptions, "filter-to")}
          </div>
          <div className={styles.scroll} style={{ maxHeight: 460, overflowY: "auto" }}>
            <table className={styles.table} data-testid="groups">
              <thead>
                <tr>
                  <th><input type="checkbox" style={{ width: "auto" }} checked={allChecked} disabled={visible.length === 0} data-testid="select-all" aria-label="Tout sélectionner"
                    onChange={(e) => toggle(visible.map(groupKey), e.target.checked)} /> Tout</th>
                  <th>Année</th><th>Énergie</th><th>Origine</th><th className={styles.num}>Mois</th><th className={styles.num}>Validés</th><th className={styles.num}>Total (kWh)</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((g) => {
                  const key = groupKey(g);
                  return (
                    <tr key={key} data-testid="group" data-key={key}>
                      <td><input type="checkbox" style={{ width: "auto" }} checked={selected.has(key)} aria-label={`${energyName(g.energyType)} ${g.year}, ${sourceName(g.source)}`}
                        onChange={(e) => toggle([key], e.target.checked)} /></td>
                      <td>{g.year}</td><td>{energyName(g.energyType)}</td><td>{sourceName(g.source)}</td>
                      <td className={styles.num}>{g.months.length}</td><td className={styles.num}>{g.months.filter((m) => m.validated).length}</td>
                      <td className={styles.num}>{nf0.format(g.months.reduce((s, m) => s + m.kwh, 0))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visible.length === 0 && <p className={styles.empty}>Aucune donnée pour ces filtres.</p>}

          {chosen.length > 0 && (
            <div className={`${styles.report} ${styles.reportWarn}`} data-testid="preview">
              <p>
                <strong>{preview.months}</strong> mois seront supprimés ({nf0.format(preview.kwh)} kWh{preview.years.length > 0 ? `, années ${preview.years.join(", ")}` : ""}).
                {preview.keptValidated > 0 && <> <strong>{preview.keptValidated}</strong> mois validés seront conservés.</>}
              </p>
              {referenceYear !== null && preview.years.includes(referenceYear) && (
                <p className={styles.msgErr} data-testid="reference-warning">
                  {referenceYear} est l&apos;année de référence de cette EFA : sans ses données, l&apos;objectif Crelat et le verdict ne pourront plus être calculés.
                </p>
              )}
              {hasValidated && (
                <label className={styles.confirm}>
                  <input type="checkbox" checked={includeValidated} data-testid="include-validated" onChange={(e) => { setIncludeValidated(e.target.checked); setWord(""); }} />
                  <span>Supprimer aussi les mois <strong>validés</strong></span>
                </label>
              )}
              <div className={styles.actions}>
                <button type="button" className={styles.secondary} data-testid="backup" onClick={download}>Télécharger une sauvegarde (CSV)</button>
              </div>
              <p className={styles.hintSmall}>
                La suppression est définitive. La sauvegarde se réimporte par « Import CSV » ; l&apos;origine et la validation des mois ne sont pas restaurées.
              </p>
              <div className={styles.toolbar} style={{ marginTop: 12, marginBottom: 0 }}>
                <label>Tapez {CONFIRM_WORD} pour confirmer
                  <input value={word} data-testid="confirm-word" autoComplete="off" style={{ padding: 8, border: "1px solid #b9c4bf", borderRadius: 6, font: "inherit" }} onChange={(e) => setWord(e.target.value)} />
                </label>
                <button type="button" className={styles.danger} data-testid="delete" onClick={remove} disabled={busy || preview.months === 0 || word.trim() !== CONFIRM_WORD}>
                  {busy ? "Suppression…" : `Supprimer ${preview.months} mois`}
                </button>
              </div>
            </div>
          )}
          {error && <p className={styles.msgErr} role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
