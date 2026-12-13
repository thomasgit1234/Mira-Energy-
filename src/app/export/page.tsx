import { efaParam } from "@/modules/batiment";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import { ExportError, loadExportContext, type ExportContext } from "@/modules/export";
import { ExportForm } from "@/modules/export/ExportForm";
import styles from "@/modules/export/Export.module.css";

// Phase 08 — fin du parcours : fichiers CSV à importer dans OPERAT. Lecture seule (rien n'est écrit en base).
export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: PageProps) {
  const efaId = efaParam((await searchParams).efa); // ?efa= explicite, sinon EFA du sélecteur
  let context: ExportContext | null = null;
  let problem: string | null = null;
  try {
    context = await loadExportContext(efaId);
  } catch (e) {
    problem = e instanceof ExportError ? e.message : "Impossible de charger la page : vérifiez que la base est démarrée (`npm run db:up`), sinon redémarrez `npm run dev`.";
    if (!(e instanceof ExportError)) console.error(e);
  }
  return (
    <main className="page page-wide">
      <p className="eyebrow">Déclaration</p>
      <h1>Fichiers pour OPERAT</h1>
      <EfaSelector back="/export" efaId={efaId} />
      <ol className={styles.flow} aria-label="Ordre d'import sur OPERAT">
        <li><strong>1 · Fichier EFA</strong><span>crée les entités (inutile si elles existent déjà)</span></li>
        <li><strong>2 · Fichier consommations</strong><span>un par année, une fois les EFA acceptées</span></li>
      </ol>
      {context
        ? <ExportForm key={`${context.buildingId}:${context.selectedEfaId}`} context={context} />
        : <p role="alert" className={styles.error} data-testid="problem">{problem}</p>}
    </main>
  );
}
