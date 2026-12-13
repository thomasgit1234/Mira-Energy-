"use client";
// Tâche 2.1 — compteur commun à plusieurs EFA (D33), commun à l'import CSV et à l'export Enedis. La clé se saisit avec les EFA
// (page Bâtiment) ; ici on choisit seulement de répartir le fichier selon cette clé. Le serveur relit la clé en base.
import Link from "next/link";
import { buildingKey, splitAmount } from "@/lib/sharing-key";
import styles from "./Collecte.module.css";
import type { ShareReport } from "./repository";

/** EFA du bâtiment visibles par l'utilisateur, avec leur part du compteur commun (null = aucune). */
export type KeyEfa = { id: string; label: string; meterSharePercent: number | null };

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

export function SharingKeyFields({ efaId, efas, shared, onChange, totalKwh }: {
  efaId: string;
  efas: KeyEfa[];
  shared: boolean;
  onChange: (shared: boolean) => void;
  /** Total du fichier (kWh), pour montrer la part de chaque EFA ; null si inconnu. */
  totalKwh: number | null;
}) {
  const key = buildingKey(efas);
  // Rien à proposer si aucune EFA du bâtiment (visible par l'utilisateur) n'a de part, ou si l'EFA choisie n'en a pas.
  // Un locataire ne voit que son EFA : la répartition (qui écrirait sur les autres) ne lui est pas proposée.
  if (efas.length < 2 || key.parts.length === 0 || !key.parts.some((p) => p.efaId === efaId)) return null;
  const amounts = key.ok && totalKwh !== null ? splitAmount(totalKwh, key.parts) : null;
  const label = (id: string) => efas.find((e) => e.id === id)?.label ?? id;

  return (
    <fieldset className={styles.report} data-testid="sharing-key" style={{ margin: "12px 0" }}>
      <legend><strong>Compteur commun</strong></legend>
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="checkbox" style={{ width: "auto" }} checked={shared} disabled={!key.ok} data-testid="sharing-key-toggle" onChange={(e) => onChange(e.target.checked)} />
        Ce fichier est celui du compteur commun : répartir ses kWh entre les EFA selon la clé
      </label>
      <table className={styles.table}>
        <thead><tr><th>EFA</th><th>Part</th>{totalKwh !== null && <th>kWh du fichier</th>}</tr></thead>
        <tbody>
          {key.parts.map((p, i) => (
            <tr key={p.efaId} data-testid={`share-${p.efaId}`}>
              <td>{label(p.efaId)}{p.efaId === efaId ? " (EFA choisie)" : ""}</td>
              <td>{nf.format(p.percent)} %</td>
              {totalKwh !== null && <td>{amounts ? `${nf.format(amounts[i])} kWh` : "—"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className={key.ok ? styles.hintSmall : styles.msgErr} data-testid="sharing-key-status">
        {key.message} <Link href="/batiment">Modifier les parts avec les EFA</Link>
        {key.ok && " · Chaque mois est réparti, son total est conservé au centime ; les mois sont enregistrés non validés sur chaque EFA."}
      </p>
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
