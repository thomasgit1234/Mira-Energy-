import { efaParam, loadUserSite } from "@/modules/batiment";
import type { KeyEfa } from "@/modules/collecte/SharingKeyFields";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import Link from "next/link";
import { ImportForm } from "@/modules/collecte/ImportForm";
import { CollecteError, loadCollecteContext, type CollecteContext } from "@/modules/collecte";

export const dynamic = "force-dynamic";

/** EFA du bâtiment visibles par l'utilisateur, pour la clé de répartition d'un compteur partagé (D33). Vide si illisible. */
async function keyEfas(efaId?: string): Promise<KeyEfa[]> {
  try {
    const site = await loadUserSite(efaId);
    return site.efas.map((e) => ({ id: e.id, label: e.label, surfaceM2: e.surfaceTotal }));
  } catch {
    return [];
  }
}

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: PageProps) {
  const efaId = efaParam((await searchParams).efa); // ?efa= explicite, sinon EFA du sélecteur
  let context: CollecteContext | null = null;
  let problem: string | null = null;
  let efas: KeyEfa[] = [];
  try {
    context = await loadCollecteContext(efaId);
    efas = await keyEfas(context.efaId);
  } catch (e) {
    problem = e instanceof CollecteError ? e.message : "Impossible de joindre la base de données : lancez `npm run db:up`, puis rechargez la page.";
    if (!(e instanceof CollecteError)) console.error(e);
  }

  return (
    <main className="page">
      <Link href="/collecte" className="back">← Consommations</Link>
      <p className="eyebrow">Consommations</p>
      <h1>Import d&apos;un fichier</h1>
      <EfaSelector back="/collecte/import" efaId={efaId} />
      <p>Importez un fichier CSV de consommations mensuelles (exporté depuis Excel), relisez et corrigez les valeurs, puis enregistrez-les.</p>
      {context ? (
        <>
          <p style={{ color: "var(--muted)" }}>{context.buildingLabel}</p>
          <ImportForm efaId={context.efaId} efas={efas} />
        </>
      ) : (
        <p role="alert" style={{ color: "#b3261e" }}>{problem}</p>
      )}
      <p className="hint">Factures de propane en PDF : <Link href="/collecte/factures">lecture automatique</Link>.</p>
    </main>
  );
}
