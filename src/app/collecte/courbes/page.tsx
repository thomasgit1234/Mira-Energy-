import Link from "next/link";
import { efaParam } from "@/modules/batiment";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import { CollecteError, loadEnergyCurves, type EnergyCurvesContext } from "@/modules/collecte";
import { EnergyCurvesView } from "@/modules/collecte/EnergyCurvesView";

// Données renseignées, énergie par énergie (lecture seule).
export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: PageProps) {
  const efaId = efaParam((await searchParams).efa); // ?efa= explicite, sinon EFA du sélecteur
  let data: EnergyCurvesContext | null = null;
  let problem: string | null = null;
  try {
    data = await loadEnergyCurves(efaId);
  } catch (e) {
    problem = e instanceof CollecteError ? e.message : "Impossible de charger les données : vérifiez que la base est démarrée (`npm run db:up`), sinon redémarrez `npm run dev`.";
    if (!(e instanceof CollecteError)) console.error(e);
  }

  return (
    <main className="page page-wide">
      <Link href="/collecte" className="back">← Collecte des consommations</Link>
      <p className="eyebrow">Phase 02 · Données renseignées</p>
      <h1>Courbes par énergie</h1>
      <EfaSelector back="/collecte/courbes" efaId={efaId} />
      <p>
        Consommations telles que renseignées : kWh des factures (gaz en PCS), sans coefficient ni correction du climat. Un mois absent laisse un trou
        dans la courbe. Les données du site de démonstration sont fictives.
      </p>
      {problem && <p role="alert" style={{ color: "#b3261e" }}>{problem}</p>}
      {data && <EnergyCurvesView key={data.efaId} data={{ axisYears: data.axisYears, curves: data.curves }} />}
    </main>
  );
}
