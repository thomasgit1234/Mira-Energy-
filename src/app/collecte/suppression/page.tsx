import Link from "next/link";
import { efaParam } from "@/modules/batiment";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import { CollecteError, loadDeletable, type DeletableContext } from "@/modules/collecte";
import { DeletionForm } from "@/modules/collecte/DeletionForm";

// Suppression choisie de consommations (année × énergie × origine), sur une EFA à la fois.
export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: PageProps) {
  const efaId = efaParam((await searchParams).efa); // ?efa= explicite, sinon EFA du sélecteur
  let context: DeletableContext | null = null;
  let problem: string | null = null;
  try {
    context = await loadDeletable(efaId);
  } catch (e) {
    problem = e instanceof CollecteError ? e.message : "Impossible de charger la page : vérifiez que la base est démarrée (`npm run db:up`), sinon redémarrez `npm run dev`.";
    if (!(e instanceof CollecteError)) console.error(e);
  }
  return (
    <main className="page page-wide">
      <Link href="/collecte" className="back">← Collecte des données</Link>
      <p className="eyebrow">Phase 02 · Données renseignées</p>
      <h1>Supprimer des consommations</h1>
      <EfaSelector back="/collecte/suppression" efaId={efaId} />
      <p>
        Choisissez ce qui doit disparaître de l&apos;EFA sélectionnée ci-dessus. Les surfaces, le bâtiment, l&apos;année de référence et les
        autres EFA ne sont pas modifiés.
      </p>
      {context ? <DeletionForm key={context.efaId} efaId={context.efaId} referenceYear={context.referenceYear} groups={context.groups} />
        : <p role="alert" style={{ color: "#b3261e" }}>{problem}</p>}
    </main>
  );
}
