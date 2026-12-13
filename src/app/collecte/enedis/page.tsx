import Link from "next/link";
import { efaParam, loadUserSite } from "@/modules/batiment";
import type { KeyEfa } from "@/modules/collecte/SharingKeyFields";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import { CollecteError, loadCollecteContext, type CollecteContext } from "@/modules/collecte";
import { EnedisForm } from "@/modules/collecte/EnedisForm";

// Tâche 2.1 — électricité : export Excel d'Enedis (décret tertiaire).
export const dynamic = "force-dynamic";

/** EFA du bâtiment visibles par l'utilisateur, avec leur part du compteur commun (D33). Vide si illisible. */
async function keyEfas(efaId?: string): Promise<KeyEfa[]> {
  try {
    const site = await loadUserSite(efaId);
    return site.efas.map((e) => ({ id: e.id, label: e.label, meterSharePercent: e.meterSharePercent }));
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
    problem = e instanceof CollecteError ? e.message : "Impossible de charger la page : vérifiez que la base est démarrée (`npm run db:up`), sinon redémarrez `npm run dev`.";
    if (!(e instanceof CollecteError)) console.error(e);
  }
  return (
    <main className="page page-wide">
      <Link href="/collecte" className="back">← Consommations</Link>
      <p className="eyebrow">Consommations</p>
      <h1>Électricité : export Enedis (Excel)</h1>
      <EfaSelector back="/collecte/enedis" efaId={efaId} />
      <p>Déposez le fichier reçu d&apos;Enedis : vous choisissez les compteurs, relisez les années, puis enregistrez sur l&apos;EFA choisie ci-dessus, ou répartissez le compteur commun entre les EFA selon la clé saisie avec les EFA (page Bâtiment).</p>
      {context ? <EnedisForm key={context.efaId} efaId={context.efaId} efas={efas} /> : <p role="alert" style={{ color: "#b3261e" }}>{problem}</p>}
    </main>
  );
}
