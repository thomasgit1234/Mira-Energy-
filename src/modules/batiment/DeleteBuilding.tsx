"use client";
// Suppression du bâtiment entier (D34), par exemple pour ressaisir le site avant la démonstration. Propriétaire seulement ;
// le serveur recontrôle le droit, le bâtiment et le mot de confirmation (deleteBuilding).
import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "./BuildingForm.module.css";
import type { BuildingSheet } from "./building";
import { BUILDING_CONFIRM_WORD, deletionSummary, isDeletionConfirmed } from "./building-deletion";

export function DeleteBuilding({ sheet }: { sheet: BuildingSheet }) {
  const router = useRouter();
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const summary = deletionSummary({
    efaCount: sheet.efas.length,
    consumptionCount: sheet.efas.reduce((s, e) => s + e.consumptionCount, 0),
    surfaceLineCount: sheet.efas.reduce((s, e) => s + e.lineCount, 0),
    occupantCount: sheet.efas.reduce((s, e) => s + e.occupants.length, 0),
  });

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/batiment", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ buildingId: sheet.buildingId, confirm: word }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Suppression impossible.");
      setWord("");
      router.push("/batiment"); // sans ?efa= : il désignait une EFA supprimée
      router.refresh();
    } catch {
      setError("Serveur injoignable.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={styles.details} data-testid="building-delete">
      <summary>Supprimer le bâtiment</summary>
      <p className={styles.hint} style={{ margin: "10px 0 6px" }}>
        Supprime <strong>{sheet.address}, {sheet.postcode} {sheet.city}</strong> et tout ce qui lui est rattaché, sans retour possible :
      </p>
      <ul className={styles.warn} data-testid="building-delete-summary">{summary.map((l) => <li key={l}>{l}</li>)}</ul>
      <p className={styles.hint}>
        Pour garder les consommations, exportez-les d&apos;abord (Consommations › Supprimer propose une sauvegarde CSV). Le site de démonstration
        se recrée avec <code>npm run db:seed</code>.
      </p>
      <div className={styles.actions}>
        <label>Tapez {BUILDING_CONFIRM_WORD} pour confirmer{" "}
          <input value={word} onChange={(e) => { setWord(e.target.value); setError(null); }} className={styles.input} aria-label="Mot de confirmation" data-testid="building-delete-word" autoComplete="off" />
        </label>
        <button type="button" className={styles.danger} disabled={busy || !isDeletionConfirmed(word)} onClick={remove} data-testid="building-delete-button">
          {busy ? "Suppression…" : "Supprimer le bâtiment"}
        </button>
        {error && <span className={styles.msgErr} role="alert">{error}</span>}
      </div>
    </details>
  );
}
