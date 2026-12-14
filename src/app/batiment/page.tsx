import { BatimentError, SUBJECT_SOURCE, efaParam, formatRnbId, loadBuildingSheet, loadNewBuildingContext, subjection, type BuildingSheet, type NewBuildingContext } from "@/modules/batiment";
import { BuildingForm } from "@/modules/batiment/BuildingForm";
import { EfaManager } from "@/modules/batiment/EfaManager";
import { DeleteBuilding } from "@/modules/batiment/DeleteBuilding";
import { NewBuildingForm } from "@/modules/batiment/NewBuildingForm";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import styles from "@/modules/batiment/BuildingForm.module.css";
import { loadBuildingView } from "@/modules/dashboard";
import { Building3D } from "@/modules/dashboard/Building3D";

// Tâches 1.1 (fiche bâtiment : adresse, ID-RNB), 1.2 (zone climatique déduite du code postal) et gestion des EFA (D27).
export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: PageProps) {
  const efaId = efaParam((await searchParams).efa); // ?efa= explicite, sinon EFA du sélecteur
  let sheet: BuildingSheet | null = null;
  let problem: string | null = null;
  let newBuilding: NewBuildingContext | null = null;
  const view = await loadBuildingView(efaId); // maquette 3D ; null si le bâtiment ne peut pas être lu
  try {
    newBuilding = await loadNewBuildingContext();
    sheet = await loadBuildingSheet(efaId);
  } catch (e) {
    problem = e instanceof BatimentError ? e.message : "Impossible de joindre la base de données : lancez `npm run db:up`, puis rechargez la page.";
    if (!(e instanceof BatimentError)) console.error(e);
  }

  return (
    <main className="page">
      <p className="eyebrow">Patrimoine</p>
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
          <div className={styles.overview}>
            {view && <div className={styles.model}><Building3D model={view.model} selectedEfaId={view.selectedEfaId} linkBase="/batiment" compact /></div>}
            <div className={styles.summary} data-testid="building-summary">
              <p className={`${styles.wideCell} ${styles.subject}`} data-testid="subjection" data-status={subjection(sheet.surfaceTotal).status} title={SUBJECT_SOURCE}>
                {subjection(sheet.surfaceTotal).message}
              </p>
              <div className={styles.wideCell}><span className={styles.k}>Adresse</span><span className={styles.v}>{sheet.address}, {sheet.postcode} {sheet.city}</span></div>
              <div><span className={styles.k}>Surface</span><span className={styles.v}>{sheet.surfaceTotal.toLocaleString("fr-FR")} m²</span></div>
              <div><span className={styles.k}>EFA</span><span className={styles.v}>{sheet.efas.length}</span></div>
              <div><span className={styles.k}>Zone climatique</span><span className={styles.v} data-testid="zone-summary">{sheet.zone.ok ? sheet.zone.zone : "non déduite"}</span></div>
              <div><span className={styles.k}>Station</span><span className={styles.v}>{sheet.stationCode}</span></div>
              <div><span className={styles.k}>ID-RNB</span><span className={styles.v} data-testid="rnb-id">{sheet.rnbId ? formatRnbId(sheet.rnbId) : "non renseigné"}</span></div>
              <div><span className={styles.k}>Altitude</span><span className={styles.v} title={sheet.altitudeNote}>{sheet.altitudeBand === "<400" ? "< 400 m" : sheet.altitudeBand} <span className={styles.muted}>(à confirmer)</span></span></div>
            </div>
          </div>

          <section className={styles.card} aria-labelledby="form-title">
            <h2 id="form-title">Identification du bâtiment</h2>
            <BuildingForm key={sheet.buildingId} sheet={sheet} canEdit={sheet.canEdit} />
          </section>

          <section className={styles.card} aria-labelledby="efa-title" data-testid="building-efas">
            <h2 id="efa-title">EFA du bâtiment ({sheet.efas.length})</h2>
            <EfaManager sheet={sheet} />
          </section>

          {newBuilding && (
            <section className={styles.card} aria-label="Ajouter un bâtiment">
              <details key={sheet.buildingId} className={styles.details}>
                <summary>Ajouter un bâtiment</summary>
                <NewBuildingForm key={sheet.buildingId} context={newBuilding} />
              </details>
            </section>
          )}

          {sheet.canEdit && (
            <section className={styles.card} aria-label="Supprimer le bâtiment">
              <DeleteBuilding key={sheet.buildingId} sheet={sheet} />
            </section>
          )}

          <details className="note">
            <summary>À savoir</summary>
            <p>Une EFA est une entité occupant tout ou partie du bâtiment ; sa répartition par activité OPERAT se saisit dans Surfaces.</p>
            <p>Le site de démonstration est fictif : n&apos;y rattachez pas l&apos;ID-RNB d&apos;un bâtiment réel pendant la démo, sauf pour montrer la
              recherche. La tranche d&apos;altitude ne se modifie pas ici (voir D15). La maquette 3D est schématique : un niveau ≈ 350 m².</p>
          </details>
        </>
      )}
    </main>
  );
}
