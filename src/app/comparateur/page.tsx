import { efaParam } from "@/modules/batiment";
import { EfaSelector } from "@/modules/batiment/EfaSelector";
import Link from "next/link";
import type { EnergyType } from "@/lib/domain";
import { FINAL_ENERGY_FACTORS, FINAL_ENERGY_SOURCE, FINAL_ENERGY_URL } from "@/lib/final-energy";
import {
  ComparateurError, DEMO_BANNER, RAW_NOTICE, REFERENCE_PERIOD, SUGGESTED_LABEL, SUGGESTION_HELP, formatKwh, loadComparator,
  type ComparatorData,
} from "@/modules/comparateur";
import { ReferenceChart } from "@/modules/comparateur/ReferenceChart";
import { ReferenceChooser } from "@/modules/comparateur/ReferenceChooser";
import styles from "@/modules/comparateur/Comparateur.module.css";

export const dynamic = "force-dynamic";

const ENERGY_LABELS: Record<EnergyType, string> = { ELECTRICITY: "Électricité", GAS: "Gaz", PROPANE: "Propane" };
const energyLabel = (e: string) => ENERGY_LABELS[e as EnergyType] ?? e;
const factorText = (f: number) => f.toFixed(2).replace(".", ",");

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: PageProps) {
  const efaId = efaParam((await searchParams).efa); // ?efa= explicite, sinon EFA du sélecteur
  let data: ComparatorData | null = null;
  let problem: string | null = null;
  try {
    data = await loadComparator(efaId);
  } catch (e) {
    problem = e instanceof ComparateurError ? e.message : "Impossible de joindre la base de données : lancez `npm run db:up`, puis rechargez la page.";
    if (!(e instanceof ComparateurError)) console.error(e);
  }

  const hasConsumption = data?.rows.some((r) => r.consumptionKwh !== null) ?? false;
  const eligibleCount = data?.rows.filter((r) => r.eligible).length ?? 0;
  const later = data?.rows.filter((r) => r.year > REFERENCE_PERIOD.to) ?? [];
  const period = data?.rows.filter((r) => r.year <= REFERENCE_PERIOD.to) ?? [];

  const shown = (Object.keys(FINAL_ENERGY_FACTORS) as EnergyType[]).filter((e) => data?.rows.some((r) => r.energies.some((x) => x.energyType === e)));
  const energyCells = (r: ComparatorData["rows"][number]) => shown.map((e) => (
    <td key={e} className={styles.num} data-testid={`billed-${e}`}>{formatKwh(r.energies.find((x) => x.energyType === e)?.billedKwh ?? null)}</td>
  ));
  const suggestedRow = data?.rows.find((r) => r.isSuggested);

  return (
    <main className="page page-wide">
      <Link href="/" className="back">← Carte du projet</Link>
      <p className="eyebrow">Tâches 5.1 à 5.3 · Comparateur d&apos;années</p>
      <h1>Choisir l&apos;année de référence</h1>
      <EfaSelector back="/comparateur" efaId={efaId} />
      {DEMO_BANNER && <p className={styles.banner} role="note" data-testid="demo-banner">{DEMO_BANNER}</p>}
      <p>
        L&apos;année de référence est une année <strong>pleine de 12 mois</strong>, choisie entre {REFERENCE_PERIOD.from} et {REFERENCE_PERIOD.to}.
        2020 et 2021 se déclarent sur OPERAT mais ne peuvent pas servir de référence ni de suivi des objectifs.
      </p>
      <p className={styles.hint} data-testid="raw-notice">{RAW_NOTICE}</p>

      <details className={styles.notice} data-testid="factors">
        <summary><strong>Comment les énergies sont additionnées</strong> : kWh facturés × coefficient d&apos;énergie finale</summary>
        <ul>
          {(Object.keys(FINAL_ENERGY_FACTORS) as EnergyType[]).map((e) => (
            <li key={e}><strong>{energyLabel(e)} × {factorText(FINAL_ENERGY_FACTORS[e].factor)}</strong> ({FINAL_ENERGY_FACTORS[e].unit}) : {FINAL_ENERGY_FACTORS[e].reason}</li>
          ))}
        </ul>
        <p className={styles.hint}>
          Source : <a href={FINAL_ENERGY_URL} target="_blank" rel="noreferrer">{FINAL_ENERGY_SOURCE}</a>. Le décret tertiaire se juge en énergie finale, pas en énergie primaire.
        </p>
      </details>

      {problem && <p role="alert" className={styles.error}>{problem}</p>}

      {data && (
        <>
          <p className={styles.meta}>{data.buildingLabel} — {data.efaLabel}</p>

          {!hasConsumption && (
            <div className={`${styles.notice} ${styles.warn}`} role="status" data-testid="no-consumption">
              Aucune consommation enregistrée. Commencez par la <Link href="/collecte">collecte des données</Link>
              {" "}(par exemple l&apos;import du fichier <code>consommations-demo-2010-2018.csv</code>).
            </div>
          )}
          {hasConsumption && eligibleCount === 0 && (
            <div className={`${styles.notice} ${styles.warn}`} role="status" data-testid="no-eligible">
              Aucune année éligible : il faut au moins une année complète (12 mois pour chaque énergie) entre {REFERENCE_PERIOD.from} et {REFERENCE_PERIOD.to}.
            </div>
          )}

          {data.suggested && (
            <div className={styles.notice} role="status" data-testid="suggestion">
              <p><span className={`${styles.badge} ${styles.badgeSuggested}`}>{SUGGESTED_LABEL}</span> <strong>{data.suggested.year}</strong> — {formatKwh(data.suggested.consumptionKwh)} kWh d&apos;énergie finale</p>
              {suggestedRow && shown.length > 0 && (
                <p data-testid="suggestion-sum">
                  {suggestedRow.energies.map((e, i) => (
                    <span key={e.energyType}>{i > 0 ? " + " : "= "}{energyLabel(e.energyType)} {formatKwh(e.billedKwh)} × {e.factor === null ? "?" : factorText(e.factor)}</span>
                  ))}
                </p>
              )}
              {suggestedRow && suggestedRow.missingEnergies.length > 0 && (
                <p className={styles.error} data-testid="suggestion-missing">
                  Aucune donnée cette année-là pour : {suggestedRow.missingEnergies.map(energyLabel).join(", ").toLowerCase()}, présent(e) d&apos;autres années. Vérifiez que le total est complet.
                </p>
              )}
              <p className={styles.hint}>{SUGGESTION_HELP}</p>
            </div>
          )}

          {data.chosenYear !== null && !data.rows.some((r) => r.year === data!.chosenYear && r.eligible) && (
            <div className={`${styles.notice} ${styles.warn}`} role="status" data-testid="chosen-ineligible">
              L&apos;année de référence enregistrée ({data.chosenYear}) n&apos;est plus éligible avec les données actuelles : choisissez-en une autre.
            </div>
          )}

          <ReferenceChooser efaId={data.efaId} rows={data.rows} suggested={data.suggested} chosenYear={data.chosenYear} />

          {hasConsumption && <ReferenceChart rows={data.rows} chosenYear={data.chosenYear} />}

          <div className={styles.scroll}>
            <table className={styles.table} data-testid="comparator-table">
              <caption>Par énergie : kWh facturés. Brute et corrigée du climat : kWh d&apos;énergie finale (coefficients appliqués).</caption>
              <thead>
                <tr><th scope="col">Année</th>
                  {shown.map((e) => <th key={e} scope="col" className={styles.num}>{energyLabel(e)} (× {factorText(FINAL_ENERGY_FACTORS[e].factor)})</th>)}
                  <th scope="col" className={styles.num}>Brute (kWh finale)</th><th scope="col" className={styles.num}>Corrigée du climat (kWh)</th><th scope="col">Référence possible ?</th></tr>
              </thead>
              <tbody>
                {period.map((r) => (
                  <tr key={r.year} className={r.eligible ? undefined : styles.muted} data-testid={`row-${r.year}`} data-eligible={r.eligible}>
                    <th scope="row">{r.year}</th>
                    {energyCells(r)}
                    <td className={styles.num}><strong data-testid="final">{formatKwh(r.consumptionKwh)}</strong></td>
                    <td className={styles.num} data-testid="corrected">{formatKwh(r.correctedKwh)}</td>
                    <td>
                      {r.isSuggested && <span className={`${styles.badge} ${styles.badgeSuggested}`}>{SUGGESTED_LABEL}</span>}
                      {data!.chosenYear === r.year && <span className={`${styles.badge} ${styles.badgeChosen}`}>Référence choisie</span>}
                      {r.eligible ? <span className={`${styles.badge} ${styles.badgeOk}`}>éligible</span> : <span className={`${styles.badge} ${styles.badgeNo}`}>non : {r.ineligibleReason}</span>}
                      {r.missingEnergies.length > 0 && <span className={`${styles.badge} ${styles.badgeNo}`}>sans {r.missingEnergies.map(energyLabel).join(", ").toLowerCase()}</span>}
                    </td>
                  </tr>
                ))}
                {later.length > 0 && (
                  <tr className={styles.separator}><td colSpan={4 + shown.length}>Années suivantes — lecture seule, non éligibles comme référence</td></tr>
                )}
                {later.map((r) => (
                  <tr key={r.year} className={styles.muted} data-testid={`row-${r.year}`} data-eligible={false}>
                    <th scope="row">{r.year}</th>
                    {energyCells(r)}
                    <td className={styles.num}><strong data-testid="final">{formatKwh(r.consumptionKwh)}</strong></td>
                    <td className={styles.num} data-testid="corrected">{formatKwh(r.correctedKwh)}</td>
                    <td><span className={`${styles.badge} ${styles.badgeNo}`}>non : {r.ineligibleReason}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.hint}>
            Correction climatique automatique (station Saint-Quentin), voir la page <Link href="/climat">correction climatique</Link>. « — » en colonne corrigée : année non corrigeable ou sans consommation.
          </p>
        </>
      )}
    </main>
  );
}
