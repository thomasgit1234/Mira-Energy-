"use client";
// Choix de la station météo OPERAT : celles du département du code postal d'abord.
import styles from "./BuildingForm.module.css";
import type { Station } from "./stations-source";
import { departmentFromPostcode } from "./zone-rules";

type Props = { id: string; stations: Station[]; postcode: string; value: string; onChange: (code: string) => void; bad?: boolean };

const label = (s: Station) => `${s.code} · ${s.name} (${s.department}${s.altitudeM === null ? "" : `, ${s.altitudeM} m`}, ${s.zone})`;

export function StationSelect({ id, stations, postcode, value, onChange, bad }: Props) {
  const dep = /^\d{5}$/.test(postcode) ? departmentFromPostcode(postcode) : null;
  const near = dep?.ok ? stations.filter((s) => s.department === dep.department) : [];
  const far = stations.filter((s) => !near.includes(s));
  return (
    <select id={id} data-field="stationCode" value={value} className={bad ? styles.bad : undefined} onChange={(e) => onChange(e.target.value)}>
      <option value="">à choisir…</option>
      {value !== "" && !stations.some((s) => s.code === value) && <option value={value}>{value} (hors référentiel)</option>}
      {near.length > 0 && <optgroup label="Dans le département">{near.map((s) => <option key={s.code} value={s.code}>{label(s)}</option>)}</optgroup>}
      <optgroup label={near.length > 0 ? "Autres départements" : "Toutes les stations"}>{far.map((s) => <option key={s.code} value={s.code}>{label(s)}</option>)}</optgroup>
    </select>
  );
}
