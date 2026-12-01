import Link from "next/link";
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
      <Link href="/dashboard" className="back">← Tableau de bord</Link>
      <p className="eyebrow">Phase 08 · Déclaration</p>
      <h1>Fichiers pour OPERAT</h1>
      <EfaSelector back="/export" efaId={efaId} />
      <div className={styles.banner} role="note">
        Deux fichiers à importer sur la plateforme OPERAT, dans cet ordre :
        <ol className={styles.steps}>
          <li><strong>EFA</strong> : crée vos entités dans OPERAT (inutile si elles existent déjà).</li>
          <li><strong>Consommations</strong> : un fichier par année, une fois les EFA acceptées.</li>
        </ol>
      </div>
      {context
        ? <ExportForm key={`${context.buildingId}:${context.selectedEfaId}`} context={context} />
        : <p role="alert" className={styles.error} data-testid="problem">{problem}</p>}
    </main>
  );
}
