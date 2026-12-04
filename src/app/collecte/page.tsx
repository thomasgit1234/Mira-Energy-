import { efaParam } from "@/modules/batiment";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import Link from "next/link";
import { Icon, type IconName } from "@/components/Icon";
import { CollecteError, ENERGY_LABELS, SOURCE_LABELS, loadCollecteContext, type CollecteContext } from "@/modules/collecte";
import styles from "@/modules/collecte/Collecte.module.css";

export const dynamic = "force-dynamic";

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const MODES: { href: string; title: string; text: string; icon: IconName }[] = [
  { href: "/collecte/saisie", title: "Saisie manuelle", text: "Mois par mois", icon: "calendar" },
  { href: "/collecte/import", title: "Fichier CSV", text: "Plusieurs années d'un coup", icon: "file" },
  { href: "/collecte/factures", title: "Factures PDF", text: "Gaz naturel, propane", icon: "file" },
  { href: "/collecte/enedis", title: "Export Enedis", text: "Électricité", icon: "bolt" },
  { href: "/collecte/historique", title: "Gestionnaire de réseau", text: "Demande d'historique", icon: "upload" },
  { href: "/collecte/email", title: "Fournisseur", text: "Demande par e-mail", icon: "upload" },
];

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
      <p className="eyebrow">Données</p>
      <h1>Collecte des consommations</h1>
      <EfaSelector back="/collecte" efaId={efaId} />
      <ul className={styles.modes} aria-label="Modes de collecte">
        {MODES.map((m) => (
          <li key={m.href}>
            <Link href={m.href} className="card">
              <span className={styles.modeIcon} aria-hidden="true"><Icon name={m.icon} size={18} /></span>
              <h3>{m.title}</h3>
              <p>{m.text}</p>
            </Link>
          </li>
        ))}
      </ul>
      <p className={styles.rule}>Une valeur validée n&apos;est jamais écrasée par une valeur non validée.</p>

      <div className={styles.listHead}>
        <h2>Données collectées</h2>
        <p><Link href="/collecte/courbes">Courbes par énergie</Link> · <Link href="/collecte/suppression">Supprimer…</Link></p>
      </div>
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

    </main>
  );
}
