"use client";
// Phase 08 — identité d'une EFA pour OPERAT : qualité, occupant, propriétaires, bâtiments (cadastre), station météo.
import { isVacant, needsAddress } from "./efa-file";
import styles from "./Export.module.css";
import { Check, Choice, Text } from "./fields";
import { ID_TYPES, type IdRole } from "./identifiers";
import { CASES, QUALITIES, emptyIub, type EfaForm, type Identifier, type IdType, type Station } from "./project";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
  .map((label, i) => ({ code: String(i + 1), label }));
const ID_LABELS: Record<string, string> = { SIRET: "SIRET (14 chiffres)", SIREN: "SIREN (9 chiffres)", RNA: "RNA (association)", REF_ETAT: "Référence État", AUTRE: "Autre" };

type Props = { form: EfaForm; stations: Station[]; postcode: string; onChange: (o: Partial<EfaForm>) => void };

function IdFields<T extends Identifier>({ name, field, role, value, onChange }: { name: string; field: string; role: IdRole; value: T; onChange: (v: T) => void }) {
  return (
    <>
      <Choice label={`${name} : type d'identifiant`} field={`${field}.type`} value={value.type} onChange={(type) => onChange({ ...value, type: type as IdType })}
        options={ID_TYPES[role].map((t) => ({ code: t, label: ID_LABELS[t] ?? t }))} />
      {value.type === "AUTRE" && (
        <Text label={`${name} : intitulé`} field={`${field}.label`} value={value.label} onChange={(label) => onChange({ ...value, label })}
          help={role === "occupant" ? undefined : "PP pour un particulier (identifiant = courriel du compte OPERAT)."} />
      )}
      <Text label={`${name} : identifiant`} field={`${field}.id`} value={value.id} onChange={(id) => onChange({ ...value, id })} />
    </>
  );
}

/** Stations du département du bâtiment d'abord, les autres ensuite. */
function stationOptions(stations: Station[], postcode: string) {
  const department = postcode.startsWith("97") ? postcode.slice(0, 3) : postcode.startsWith("20") ? (Number(postcode) < 20200 ? "2A" : "2B") : postcode.slice(0, 2);
  const near = stations.filter((s) => s.department === department), far = stations.filter((s) => s.department !== department);
  return [...near, ...far].map((s) => ({ code: s.code, label: `${s.code} · ${s.name} (${s.department}, ${s.altitudeM ?? "?"} m, ${s.zone})` }));
}

export function EfaIdentity({ form: f, stations, postcode, onChange }: Props) {
  const setIub = (i: number, o: Partial<EfaForm["iubs"][number]>) => onChange({ iubs: f.iubs.map((b, n) => (n === i ? { ...b, ...o } : b)) });
  const setLinked = (i: number, o: Partial<EfaForm["linked"][number]>) => onChange({ linked: f.linked.map((l, n) => (n === i ? { ...l, ...o } : l)) });
  return (
    <>
      <Check label="Cette EFA existe déjà dans OPERAT" checked={f.exists} onChange={(exists) => onChange({ exists })} />
      <div className={styles.grid}>
        {f.exists && (
          <Text label="Référence OPERAT de l'EFA" field="existingRef" value={f.existingRef} onChange={(existingRef) => onChange({ existingRef })}
            placeholder="IDENTIFIANT_02000_IHM_000001" help="À copier depuis OPERAT." />
        )}
        <Choice label="Station météo" field="station" value={f.station} onChange={(station) => onChange({ station })} options={stationOptions(stations, postcode)} />
        <Choice label="Cadre de déclaration : mois de début" field="month" value={f.month} onChange={(month) => onChange({ month })} options={MONTHS}
          help={f.exists ? "Celui déclaré dans OPERAT." : "Janvier pour une année civile."} />
        <Text label="Cadre de déclaration : jour de début" field="day" value={f.day} onChange={(day) => onChange({ day })} />
      </div>

      {!f.exists && (
        <>
          <h3>Assujetti</h3>
          <div className={styles.grid}>
            <Choice label="Qualité" field="quality" value={f.quality} onChange={(quality) => onChange({ quality })} options={QUALITIES} />
            <Choice label="Cas d'assujettissement" field="caseCode" value={f.caseCode} onChange={(caseCode) => onChange({ caseCode })} options={CASES} />
            <Text label="Nom de l'EFA (facultatif)" field="name" value={f.name} onChange={(name) => onChange({ name })} />
            <Text label="Code postal de l'EFA" field="postcode" value={f.postcode} onChange={(v) => onChange({ postcode: v })} />
            <Text label="Numéro d'ordre de la référence" field="number" value={f.number} onChange={(number) => onChange({ number })} help="Jamais utilisé dans OPERAT pour cet occupant et ce code postal." />
          </div>

          <h3>Occupant</h3>
          <Check label="Établissement sans SIRET (cas prévus par OPERAT seulement)" checked={f.noSiret} onChange={(noSiret) => onChange({ noSiret, vacant: noSiret ? false : f.vacant })} />
          {(f.quality === "PROP" || f.quality === "COPRO") && !f.noSiret && <Check label="Local vacant" checked={f.vacant} onChange={(vacant) => onChange({ vacant })} />}
          <div className={styles.grid}>
            {!isVacant(f) && <IdFields name="Occupant" field="occupant" role="occupant" value={f.occupant} onChange={(occupant) => onChange({ occupant })} />}
            {f.noSiret && <Text label="Nom de l'établissement" field="denomination" value={f.denomination} onChange={(denomination) => onChange({ denomination })} />}
          </div>
          {needsAddress(f) && (
            <div className={styles.grid}>
              <Text label="Numéro et voie" field="address.street" value={f.address.street} onChange={(street) => onChange({ address: { ...f.address, street } })} />
              <Text label="Code postal" field="address.postcode" value={f.address.postcode} onChange={(v) => onChange({ address: { ...f.address, postcode: v } })} />
              <Text label="Commune" field="address.city" value={f.address.city} onChange={(city) => onChange({ address: { ...f.address, city } })} />
              <Text label="Complément d'adresse (facultatif)" field="address.extra" value={f.address.extra} onChange={(extra) => onChange({ address: { ...f.address, extra } })} />
            </div>
          )}

          <h3>Propriétaire</h3>
          <div className={styles.grid}>
            <IdFields name="Propriétaire 1" field="owner1" role="owner" value={f.owner1} onChange={(owner1) => onChange({ owner1 })} />
            <Text label="Propriétaire depuis" field="owner1.since" value={f.owner1.since} placeholder="AAAA, MM/AAAA ou JJ/MM/AAAA" onChange={(since) => onChange({ owner1: { ...f.owner1, since } })} />
          </div>
          <Check label="Deuxième propriétaire" checked={f.hasOwner2} onChange={(hasOwner2) => onChange({ hasOwner2 })} />
          {f.hasOwner2 && (
            <div className={styles.grid}>
              <IdFields name="Propriétaire 2" field="owner2" role="owner" value={f.owner2} onChange={(owner2) => onChange({ owner2 })} />
              <Text label="Propriétaire depuis" field="owner2.since" value={f.owner2.since} placeholder="AAAA, MM/AAAA ou JJ/MM/AAAA" onChange={(since) => onChange({ owner2: { ...f.owner2, since } })} />
            </div>
          )}
          {f.quality === "COPRO" && (
            <>
              <h3>Syndicat ou association de copropriété</h3>
              <div className={styles.grid}><IdFields name="Syndicat" field="syndicate" role="syndicate" value={f.syndicate} onChange={(syndicate) => onChange({ syndicate })} /></div>
            </>
          )}
          <Check label="Prestataire mandaté pour la déclaration" checked={f.hasAgent} onChange={(hasAgent) => onChange({ hasAgent })} />
          {f.hasAgent && <div className={styles.grid}><IdFields name="Prestataire" field="agent" role="agent" value={f.agent} onChange={(agent) => onChange({ agent })} /></div>}

          <h3>Bâtiments (référence cadastrale)</h3>
          <p className={styles.hint}>
            À relever sur <a href="https://www.cadastre.gouv.fr" target="_blank" rel="noreferrer">cadastre.gouv.fr</a> : préfixe (souvent 000), section, numéro de parcelle.
            Une ligne du fichier par bâtiment.
          </p>
          {f.iubs.map((b, i) => (
            <div key={i}>
              <div className={styles.grid}>
                <Text label="Préfixe" field={`iubs.${i}.prefix`} value={b.prefix} placeholder="000" onChange={(prefix) => setIub(i, { prefix })} />
                <Text label="Section" field={`iubs.${i}.section`} value={b.section} placeholder="AB" onChange={(section) => setIub(i, { section })} />
                <Text label="Parcelle" field={`iubs.${i}.parcel`} value={b.parcel} placeholder="0123" onChange={(parcel) => setIub(i, { parcel })} />
                <Text label="Nom du bâtiment" field={`iubs.${i}.name`} value={b.name} onChange={(name) => setIub(i, { name })} />
                <Text label="Lot (0 si aucun)" field={`iubs.${i}.lot`} value={b.lot} onChange={(lot) => setIub(i, { lot })} />
              </div>
              {f.iubs.length > 1 && <button type="button" className={styles.link} onClick={() => onChange({ iubs: f.iubs.filter((_, n) => n !== i) })}>retirer ce bâtiment</button>}
            </div>
          ))}
          <div className={styles.row}><button type="button" className={styles.secondary} onClick={() => onChange({ iubs: [...f.iubs, emptyIub()] })}>Ajouter un bâtiment</button></div>

          <details className={styles.details}>
            <summary>EFA liées (facultatif, {f.linked.length})</summary>
            <p className={styles.hint}>Trois au maximum. Une EFA liée interdit de déclarer 2020, 2021 et l&apos;année de référence.</p>
            {f.linked.map((l, i) => (
              <div key={i} className={styles.grid}>
                <Text label={`Référence OPERAT de l'EFA liée ${i + 1}`} field={`linked.${i}.ref`} value={l.ref} onChange={(ref) => setLinked(i, { ref })} />
                <Text label="Surface allouée (m²)" field={`linked.${i}.surface`} value={l.surface} onChange={(surface) => setLinked(i, { surface })} />
                <div className={styles.row}><button type="button" className={styles.link} onClick={() => onChange({ linked: f.linked.filter((_, n) => n !== i) })}>retirer</button></div>
              </div>
            ))}
            {f.linked.length < 3 && <div className={styles.row}><button type="button" className={styles.secondary} onClick={() => onChange({ linked: [...f.linked, { ref: "", surface: "" }] })}>Ajouter une EFA liée</button></div>}
          </details>
        </>
      )}
    </>
  );
}
