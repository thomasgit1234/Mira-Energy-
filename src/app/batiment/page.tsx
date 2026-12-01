import Link from "next/link";
import { BatimentError, efaParam, formatRnbId, loadBuildingSheet, loadNewBuildingContext, type BuildingSheet, type NewBuildingContext } from "@/modules/batiment";
import { BuildingForm } from "@/modules/batiment/BuildingForm";
import { EfaManager } from "@/modules/batiment/EfaManager";
import { NewBuildingForm } from "@/modules/batiment/NewBuildingForm";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import styles from "@/modules/batiment/BuildingForm.module.css";

// Tâches 1.1 (fiche bâtiment : adresse, ID-RNB), 1.2 (zone climatique déduite du code postal) et gestion des EFA (D27).
export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: PageProps) {
  const efaId = efaParam((await searchParams).efa); // ?efa= explicite, sinon EFA du sélecteur
  let sheet: BuildingSheet | null = null;
  let problem: string | null = null;
  let newBuilding: NewBuildingContext | null = null;
  try {
    newBuilding = await loadNewBuildingContext();
    sheet = await loadBuildingSheet(efaId);
  } catch (e) {
    problem = e instanceof BatimentError ? e.message : "Impossible de joindre la base de données : lancez `npm run db:up`, puis rechargez la page.";
    if (!(e instanceof BatimentError)) console.error(e);
  }

  return (
    <main className="page">
      <Link href="/" className="back">← Carte du projet</Link>
      <p className="eyebrow">Phase 01 · Référentiel bâtiment</p>
      <h1>Bâtiment et EFA</h1>
      <EfaSelector back="/batiment" efaId={efaId} />
      {!sheet ? (
        <>
          <p role="alert" style={{ color: "#b3261e" }}>{problem}</p>
          {newBuilding && !efaId && (
            <section className={styles.card} aria-labelledby="first-title">
              <h2 id="first-title">Créer votre premier bâtiment</h2>
              <NewBuildingForm context={newBuilding} />
            </section>
          )}
        </>
      ) : (
        <>
          <div className={styles.summary} data-testid="building-summary">
            <div><span className={styles.k}>Adresse</span><span>{sheet.address}, {sheet.postcode} {sheet.city}</span></div>
            <div><span className={styles.k}>ID-RNB</span><span data-testid="rnb-id">{sheet.rnbId ? formatRnbId(sheet.rnbId) : "non renseigné"}</span></div>
            <div><span className={styles.k}>Zone climatique</span><span data-testid="zone-summary">{sheet.zone.ok ? sheet.zone.zone : "non déduite"}</span></div>
            <div><span className={styles.k}>Altitude</span><span>{sheet.altitudeBand === "<400" ? "< 400 m" : sheet.altitudeBand} ({sheet.altitudeNote})</span></div>
            <div><span className={styles.k}>Station climatique</span><span>{sheet.stationCode}</span></div>
          </div>

          <section className={styles.card} aria-labelledby="form-title">
            <h2 id="form-title">Identification du bâtiment</h2>
            <BuildingForm key={sheet.buildingId} sheet={sheet} canEdit={sheet.canEdit} />
          </section>

          <section className={styles.card} aria-labelledby="efa-title" data-testid="building-efas">
            <h2 id="efa-title">EFA du bâtiment ({sheet.efas.length})</h2>
            <EfaManager sheet={sheet} />
            <p className={styles.hint}>Une EFA = une entité occupant tout ou partie du bâtiment. La décomposition par activité OPERAT se saisit dans la page Surfaces (tâche 1.3).</p>
          </section>

          {newBuilding && (
            <section className={styles.card} aria-label="Ajouter un bâtiment">
              <details key={sheet.buildingId} className={styles.details}>
                <summary>Ajouter un bâtiment</summary>
                <NewBuildingForm key={sheet.buildingId} context={newBuilding} />
              </details>
            </section>
          )}

          <p className="hint">
            Le site de démonstration est fictif : n&apos;y rattachez pas l&apos;ID-RNB d&apos;un bâtiment réel pendant la démo, sauf pour montrer la
            recherche. La tranche d&apos;altitude ne se modifie pas ici (voir D15).
          </p>
        </>
      )}
    </main>
  );
}
