import { efaParam } from "@/modules/batiment";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import Link from "next/link";
import { CollecteError, ENERGY_LABELS, SOURCE_LABELS, loadCollecteContext, type CollecteContext } from "@/modules/collecte";
import styles from "@/modules/collecte/Collecte.module.css";

export const dynamic = "force-dynamic";

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: PageProps) {
  const efaId = efaParam((await searchParams).efa); // ?efa= explicite, sinon EFA du sélecteur
  let context: CollecteContext | null = null;
  let problem: string | null = null;
  try {
    context = await loadCollecteContext(efaId);
  } catch (e) {
    problem = e instanceof CollecteError ? e.message : "Impossible de joindre la base de données : lancez `npm run db:up`, puis rechargez la page.";
    if (!(e instanceof CollecteError)) console.error(e);
  }

  return (
    <main className="page">
      <Link href="/" className="back">← Carte du projet</Link>
      <p className="eyebrow">Phase 02 · Collecte des données</p>
      <h1>Collecte des consommations</h1>
      <EfaSelector back="/collecte" efaId={efaId} />
      <p>Toutes les consommations, quel que soit leur mode de collecte, sont enregistrées par la même couche d&apos;écriture : une valeur validée n&apos;est jamais écrasée par une valeur non validée.</p>

      <div className={styles.actions}>
        <Link href="/collecte/saisie" className={styles.primary}>Saisie manuelle (2.2)</Link>
        <Link href="/collecte/import" className={styles.secondary}>Import CSV (2.1)</Link>
        <Link href="/collecte/factures" className={styles.secondary}>Factures PDF : gaz, propane (2.1)</Link>
        <Link href="/collecte/enedis" className={styles.secondary}>Électricité : export Enedis (2.1)</Link>
        <Link href="/collecte/historique" className={styles.secondary}>E-mail au gestionnaire de réseau (2.3)</Link>
        <Link href="/collecte/email" className={styles.secondary}>E-mail au fournisseur (2.3)</Link>
      </div>

      <h2>Données déjà collectées</h2>
      <p><Link href="/collecte/courbes">Voir les courbes, énergie par énergie →</Link> · <Link href="/collecte/suppression">Supprimer des consommations…</Link></p>
      {problem && <p role="alert" style={{ color: "#b3261e" }}>{problem}</p>}
      {context && context.collected.length === 0 && <p className={styles.empty}>Aucune consommation pour l&apos;instant. Commencez par une saisie manuelle.</p>}
      {context && context.collected.length > 0 && (
        <table className={styles.table} data-testid="collected">
          <thead>
            <tr><th>Année</th><th>Énergie</th><th>Origine</th><th className={styles.num}>Mois</th><th className={styles.num}>Validés</th><th className={styles.num}>Total (kWh)</th></tr>
          </thead>
          <tbody>
            {context.collected.map((c) => (
              <tr key={`${c.year}-${c.energyType}`}>
                <td>{c.year}</td>
                <td>{ENERGY_LABELS[c.energyType]}</td>
                <td>{c.sources.map((s) => SOURCE_LABELS[s] ?? s).join(", ")}{c.annualSpread && <span className={styles.hintSmall}> — annuel réparti par jour (profil mensuel forfaitaire)</span>}</td>
                <td className={styles.num}>{c.monthCount} / 12</td>
                <td className={styles.num}>{c.validatedCount} / {c.monthCount}</td>
                <td className={styles.num}>{nf.format(c.totalKwh)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <p className="hint">
        Prochainement : guide d&apos;export espace client Enedis/GRDF (2.4) et API ACD simulée (2.5).
      </p>
    </main>
  );
}
