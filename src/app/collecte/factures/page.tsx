import Link from "next/link";
import { efaParam } from "@/modules/batiment";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import { CollecteError, loadCollecteContext, type CollecteContext } from "@/modules/collecte";
import { InvoiceForm } from "@/modules/collecte/InvoiceForm";

// Tâche 2.1 — lecture automatique de factures PDF (propane en citerne, gaz naturel).
export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: PageProps) {
  const efaId = efaParam((await searchParams).efa); // ?efa= explicite, sinon EFA du sélecteur
  let context: CollecteContext | null = null;
  let problem: string | null = null;
  try {
    context = await loadCollecteContext(efaId);
  } catch (e) {
    problem = e instanceof CollecteError ? e.message : "Impossible de charger la page : vérifiez que la base est démarrée (`npm run db:up`), sinon redémarrez `npm run dev`.";
    if (!(e instanceof CollecteError)) console.error(e);
  }
  return (
    <main className="page page-wide">
      <Link href="/collecte" className="back">← Collecte des données</Link>
      <p className="eyebrow">Tâche 2.1 · Collecte, mode 1</p>
      <h1>Factures de gaz et de propane (PDF)</h1>
      <EfaSelector back="/collecte/factures" efaId={efaId} />
      <p>Déposez les factures : l&apos;application reconnaît le gaz naturel et le propane, lit les consommations, vous relisez et corrigez, puis vous enregistrez la consommation sur l&apos;EFA choisie ci-dessus.</p>
      {context ? <InvoiceForm key={context.efaId} efaId={context.efaId} /> : <p role="alert" style={{ color: "#b3261e" }}>{problem}</p>}
    </main>
  );
}
