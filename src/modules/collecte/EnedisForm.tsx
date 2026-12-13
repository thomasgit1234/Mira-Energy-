"use client";
// Tâche 2.1 — export Enedis (.xlsx) : lecture, choix des compteurs, relecture des années, enregistrement.
// Rien n'est enregistré avant le clic ; le serveur recontrôle et refait la répartition (mêmes fonctions : enedis-source.ts).
import { useRef, useState } from "react";
import styles from "./Collecte.module.css";
import { checkAnnual, sumSites, type AnnualRow, type EnedisFile } from "./enedis-source";
import type { ImportResult } from "./repository";
import type { SharePartText } from "./sharing-key";
import { SharesReport, SharingKeyFields, sharingKeyState, type KeyEfa } from "./SharingKeyFields";

type Row = { year: string; kwh: string; included: boolean; note: string };
const toRows = (list: AnnualRow[]): Row[] => list.map((r) => ({ year: String(r.year), kwh: String(r.kwh).replace(".", ","), included: r.included, note: r.note }));

export function EnedisForm({ efaId, efas = [] }: { efaId: string; efas?: KeyEfa[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<EnedisFile | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<"read" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [split, setSplit] = useState<SharePartText[] | null>(null); // compteur partagé (D33) : null = non

  function choose(f: EnedisFile, lines: Set<number>) {
    setChosen(lines);
    setResult(null);
    setRows(toRows(sumSites(f, f.sites.filter((s) => lines.has(s.line)))));
  }

  async function onFile(list: FileList | null) {
    if (!list || list.length === 0) return;
    setError(null);
    setResult(null);
    setFile(null);
    setRows([]);
    setBusy("read");
    try {
      const body = new FormData();
      body.append("file", list[0]);
      const res = await fetch("/api/collecte/enedis", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Lecture impossible.");
      const f = data as EnedisFile;
      setFile(f);
      choose(f, new Set(f.sites.filter((s) => s.issues.length === 0).map((s) => s.line)));
    } catch {
      setError("Le serveur ne répond pas. Vérifiez que `npm run dev` tourne.");
    } finally {
      setBusy(null);
    }
  }

  function edit(year: string, patch: Partial<Row>) {
    setError(null);
    setResult(null);
    setRows((rs) => rs.map((r) => (r.year === year ? { ...r, ...patch } : r)));
  }

  const kept = rows.filter((r) => r.included);
  const invalid = kept.filter((r) => !checkAnnual(r).ok).length;
  const key = sharingKeyState(split);
  const keptKwh = invalid > 0 ? null : kept.reduce((s, r) => s + (checkAnnual(r) as { kwh: number }).kwh, 0);

  async function save() {
    setBusy("save");
    setError(null);
    try {
      const res = await fetch("/api/collecte/enedis", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ efaId, years: kept.map(({ year, kwh }) => ({ year, kwh })), split: key.split }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Enregistrement impossible.");
      setResult({ reports: data.reports, summary: data.summary, shares: data.shares });
    } catch {
      setError("Le serveur ne répond pas. Vérifiez que `npm run dev` tourne.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Export Enedis">
      <div className={styles.toolbar}>
        <label>Fichier Excel Enedis (.xlsx)
          <input ref={input} type="file" accept=".xlsx" data-testid="enedis-file" disabled={busy !== null} onChange={(e) => onFile(e.target.files)} />
        </label>
      </div>
      <p className={styles.hintSmall}>
        Une ligne par compteur (PRM), une colonne par année. Le fichier est lu sur le serveur de l&apos;application et n&apos;est pas conservé ;
        PRM, raison sociale et adresse ne sont pas enregistrés.
      </p>
      {busy === "read" && <p role="status">Lecture du fichier…</p>}
      {error && <p className={styles.msgErr} role="alert">{error}</p>}

      {file && (
        <>
          <h2>Compteurs du fichier</h2>
          <p className={styles.hintSmall}>Cochez seulement les compteurs de l&apos;EFA choisie : leurs consommations sont additionnées.</p>
          <div className={styles.scroll}>
            <table className={styles.table} data-testid="sites">
              <thead><tr><th>Garder</th><th>PRM</th><th>Titulaire</th><th>Commune</th><th>Mise en service</th><th>À relire</th></tr></thead>
              <tbody>
                {file.sites.map((s) => (
                  <tr key={s.line} data-testid="site">
                    <td><input type="checkbox" style={{ width: "auto" }} checked={chosen.has(s.line)} aria-label={`Garder le PRM ${s.prm}`}
                      onChange={(e) => {
                        const next = new Set(chosen);
                        if (e.target.checked) next.add(s.line);
                        else next.delete(s.line);
                        choose(file, next);
                      }} /></td>
                    <td>{s.prm || "—"}</td><td>{s.label || "—"}</td><td>{s.commune || "—"}</td><td>{s.startDate?.split("-").reverse().join("/") ?? "—"}</td>
                    <td className={s.issues.length > 0 ? styles.cellError : undefined}>{[...s.issues, s.comment].filter(Boolean).join(" ") || "✓"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2>Consommation annuelle d&apos;électricité</h2>
          <div className={`${styles.report} ${styles.reportWarn}`} role="note">
            <p>
              <strong>Le fichier est annuel.</strong> Chaque année est répartie à parts égales sur ses jours : le total annuel est exact, mais les
              mois sont un forfait. La correction climatique, calculée mois par mois, en dépend. Pour de vrais mois, il faut les
              données de comptage d&apos;Enedis.
            </p>
          </div>
          <div className={styles.scroll} style={{ marginTop: 12 }}>
            <table className={styles.table} data-testid="annual">
              <thead><tr><th>Garder</th><th>Année</th><th>kWh</th><th>À relire</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const c = checkAnnual(r);
                  const notes = [r.note, ...(c.ok ? [] : [c.message])].filter(Boolean);
                  return (
                    <tr key={r.year} data-testid={`annual-${r.year}`}>
                      <td><input type="checkbox" style={{ width: "auto" }} checked={r.included} aria-label={`Garder ${r.year}`} onChange={(e) => edit(r.year, { included: e.target.checked })} /></td>
                      <td>{r.year}</td>
                      <td><input inputMode="decimal" value={r.kwh} className={c.ok ? undefined : styles.bad} aria-label={`kWh ${r.year}`} onChange={(e) => edit(r.year, { kwh: e.target.value })} /></td>
                      <td className={notes.length > 0 ? styles.cellError : undefined}>{notes.length > 0 ? notes.join(" ") : "✓"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <SharingKeyFields efaId={efaId} efas={efas} split={split} onChange={(s) => { setSplit(s); setResult(null); setError(null); }} totalKwh={keptKwh} />
          <div className={styles.actions}>
            <button type="button" className={styles.primary} data-testid="save-enedis" onClick={save} disabled={busy !== null || kept.length === 0 || invalid > 0 || !key.ok}>
              {busy === "save" ? "Enregistrement…" : `Enregistrer ${kept.length} année(s) d'électricité`}
            </button>
          </div>
          <p className={styles.hintSmall}>
            {invalid > 0 ? `${invalid} année(s) à corriger ou à décocher.` : !key.ok ? "Corrigez la clé de répartition." : "Les mois sont enregistrés non validés ; un mois déjà validé n'est jamais écrasé."}
          </p>
        </>
      )}

      {result && (
        <div className={`${styles.report} ${result.summary.skippedCount > 0 ? styles.reportWarn : ""}`} role="status" data-testid="enedis-report">
          <p><strong>{result.summary.writtenCount}</strong> mois d&apos;électricité enregistrés (non validés).</p>
          <SharesReport shares={result.shares} efas={efas} />
          {result.summary.skippedCount > 0 && <p><strong>{result.summary.skippedCount}</strong> mois ignorés car déjà validés : l&apos;année mélange alors deux origines, vérifiez son total.</p>}
          <p><a href="/collecte/courbes">Voir les courbes par énergie</a></p>
        </div>
      )}
    </section>
  );
}
