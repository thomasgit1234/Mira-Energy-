"use client";
// Tâche 2.1 — saisie de la clé de répartition d'un compteur partagé (D33), commune à l'import CSV et à l'export Enedis.
// Le contrôle affiché est la MÊME fonction que celle du serveur (sharing-key.ts), qui recontrôle tout avant d'écrire.
import styles from "./Collecte.module.css";
import { checkSharingKey, splitAmount, surfaceKey, type SharePartText } from "./sharing-key";
import type { ShareReport } from "./repository";

/** EFA du bâtiment visibles par l'utilisateur (un locataire ne voit que la sienne : la clé ne lui est pas proposée). */
export type KeyEfa = { id: string; label: string; surfaceM2: number };

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** Clé prête à envoyer, ou null (compteur non partagé). `ok` = faux si la clé saisie est refusée. */
export function sharingKeyState(split: SharePartText[] | null): { ok: boolean; split: SharePartText[] | undefined } {
  if (split === null) return { ok: true, split: undefined };
  return { ok: checkSharingKey(split).ok, split };
}

export function SharingKeyFields({ efaId, efas, split, onChange, totalKwh }: {
  efaId: string;
  efas: KeyEfa[];
  split: SharePartText[] | null;
  onChange: (split: SharePartText[] | null) => void;
  /** Total du fichier (kWh), pour montrer la part de chaque EFA ; null si inconnu. */
  totalKwh: number | null;
}) {
  if (efas.length < 2 || !efas.some((e) => e.id === efaId)) return null;
  const check = split ? checkSharingKey(split) : null;
  const amounts = check?.ok && totalKwh !== null ? splitAmount(totalKwh, check.parts) : null;
  const issuesFor = (id: string | null) => (check && !check.ok ? check.issues.filter((i) => i.efaId === id).map((i) => i.message) : []);

  return (
    <fieldset className={styles.report} data-testid="sharing-key" style={{ margin: "12px 0" }}>
      <legend><strong>Compteur partagé</strong></legend>
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="checkbox" style={{ width: "auto" }} checked={split !== null} data-testid="sharing-key-toggle"
          onChange={(e) => onChange(e.target.checked ? surfaceKey(efas.map((x) => ({ id: x.id, surfaceM2: x.surfaceM2 }))) : null)} />
        Ce compteur dessert plusieurs EFA du bâtiment : répartir les kWh selon une clé
      </label>
      {split && (
        <>
          <p className={styles.hintSmall}>
            Proposition au prorata des surfaces, à remplacer par votre clé (ex. 75 et 25, ou 3/4 et 1/4). Chaque mois est réparti ;
            son total est conservé au centime près. Les mois sont enregistrés non validés sur chaque EFA.
          </p>
          <table className={styles.table}>
            <thead><tr><th>EFA</th><th>Part (%)</th>{totalKwh !== null && <th>kWh du fichier</th>}<th>Contrôle</th></tr></thead>
            <tbody>
              {efas.map((e, i) => {
                const own = issuesFor(e.id);
                return (
                  <tr key={e.id} data-testid={`share-${e.id}`}>
                    <td>{e.label}{e.id === efaId ? " (EFA choisie)" : ""}</td>
                    <td><input inputMode="decimal" value={split[i]?.percent ?? ""} style={{ maxWidth: 90 }} className={own.length > 0 ? styles.bad : undefined}
                      aria-label={`Part de ${e.label}`}
                      onChange={(ev) => onChange(split.map((p, k) => (k === i ? { ...p, percent: ev.target.value } : p)))} /></td>
                    {totalKwh !== null && <td>{amounts ? `${nf.format(amounts[i])} kWh` : "—"}</td>}
                    <td className={own.length > 0 ? styles.cellError : undefined}>{own.join(" ") || "✓"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className={check?.ok ? styles.hintSmall : styles.msgErr} data-testid="sharing-key-total">
            Total : {check?.total === null || check?.total === undefined ? "—" : `${nf.format(check.total)} %`}
            {issuesFor(null).length > 0 && ` · ${issuesFor(null).join(" ")}`}
          </p>
        </>
      )}
    </fieldset>
  );
}

/** Après l'enregistrement : ce que chaque EFA a reçu. */
export function SharesReport({ shares, efas }: { shares: ShareReport[] | undefined; efas: KeyEfa[] }) {
  if (!shares || shares.length === 0) return null;
  const label = (id: string) => efas.find((e) => e.id === id)?.label ?? id;
  return (
    <ul data-testid="shares-report">
      {shares.map((s) => (
        <li key={s.efaId}>
          {label(s.efaId)} · {nf.format(s.percent)} % : <strong>{s.writtenCount}</strong> mois enregistrés
          {s.skippedCount > 0 ? `, ${s.skippedCount} ignorés car déjà validés` : ""}
        </li>
      ))}
    </ul>
  );
}
