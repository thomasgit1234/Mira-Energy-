import { efaParam } from "@/modules/batiment";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import { ENERGY_USES } from "@/lib/domain";
import { USE_LABELS, UsageError, loadUsageContext, type UsageContext } from "@/modules/climat";
import { USE_COLORS, UsageForm } from "@/modules/climat/UsageForm";
import styles from "@/modules/climat/Usage.module.css";

// Répartition de la consommation par usage, issue d'un audit énergétique (D29).
export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: PageProps) {
  const efaId = efaParam((await searchParams).efa);
  let data: UsageContext | null = null;
  let problem: string | null = null;
  try {
    data = await loadUsageContext(efaId);
  } catch (e) {
    problem = e instanceof UsageError ? e.message : "Impossible de joindre la base de données : lancez `npm run db:up`, puis rechargez la page.";
    if (!(e instanceof UsageError)) console.error(e);
  }
  // Énergies consommées d'abord ; les autres restent disponibles (audit d'une énergie pas encore collectée).
  const energies = data ? [...data.energies].sort((a, b) => Number(b.years.length > 0) - Number(a.years.length > 0)) : [];

  return (
    <main className="page">
      <p className="eyebrow">Données</p>
      <h1>Répartition par usage</h1>
      <EfaSelector back="/usages" efaId={efaId} />
      <p className="lead">Reportez la répartition de votre audit énergétique, énergie par énergie. Les parts chauffage et refroidissement
        remplacent les hypothèses de Mira dans la correction climatique et préremplissent l&apos;export OPERAT.</p>
      <details className="note">
        <summary>Comment c&apos;est utilisé</summary>
        <p>OPERAT demande, pour chaque énergie, la consommation de chauffage et celle de refroidissement (colonnes Chauffage_conso_* et
          Refroidissement_conso_*) : ce sont les seules parts corrigées des variations climatiques. Les autres usages (ventilation, eau chaude,
          éclairage…) servent à lire l&apos;audit et ne sont pas corrigés.</p>
        <p>CTA : la batterie chaude compte dans le chauffage, la batterie froide dans le refroidissement, les ventilateurs dans « Ventilation et
          CTA ». Le froid commercial ou logistique se déclare en refroidissement (OPERAT, RG 81.1).</p>
        <p>Sans saisie, Mira applique ses hypothèses (D21, à confirmer). La conformité reste calculée sur la consommation brute.</p>
      </details>
      {problem && <p role="alert" className={styles.error}>{problem}</p>}
      {data && (
        <>
          <ul className={styles.legend} aria-label="Usages">
            {ENERGY_USES.map((u) => <li key={u}><i style={{ background: USE_COLORS[u] }} aria-hidden="true" />{USE_LABELS[u]}</li>)}
          </ul>
          <div className={styles.list}>
            {energies.map((e) => <UsageForm key={`${data.efaId}-${e.energyType}`} efaId={data.efaId} energy={e} />)}
          </div>
        </>
      )}
    </main>
  );
}
