"use client";
// Champs d'une EFA, communs à l'ajout, à la modification et au nouveau bâtiment.
import styles from "./BuildingForm.module.css";
import { EFA_ROLE_LABELS, ENTITY_LABELS, type EfaField, type EfaInput, type EfaIssue } from "./efa-form";

type Props = { id: string; value: EfaInput; issues: EfaIssue[]; onChange: (patch: Partial<EfaInput>) => void };

export function EfaFields({ id, value, issues, onChange }: Props) {
  const of = (f: EfaField) => issues.filter((i) => i.field === f);
  const bad = (f: EfaField) => (of(f).length > 0 ? styles.bad : undefined);
  const field = (f: EfaField, label: string, control: React.ReactNode, hint?: string) => (
    <div className={styles.field}>
      <label htmlFor={`efa-${id}-${f}`}>{label}</label>
      {control}
      {hint && <p className={styles.hint}>{hint}</p>}
      {of(f).map((i) => <p key={i.message} className={styles.error} role="alert">{i.message}</p>)}
    </div>
  );
  const select = (f: "entityType" | "role", labels: Record<string, string>) => (
    <select id={`efa-${id}-${f}`} data-field={f} value={value[f]} className={bad(f)} onChange={(e) => onChange({ [f]: e.target.value })}>
      <option value="">à choisir…</option>
      {Object.entries(labels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
    </select>
  );
  const input = (f: "siret" | "surface" | "meterShare", mode: "numeric" | "decimal") => (
    <input id={`efa-${id}-${f}`} data-field={f} value={value[f] ?? ""} className={bad(f)} inputMode={mode} autoComplete="off" onChange={(e) => onChange({ [f]: e.target.value })} />
  );
  return (
    <div className={styles.gridEven}>
      {field("role", "Rôle", select("role", EFA_ROLE_LABELS))}
      {field("entityType", "Type d'entité", select("entityType", ENTITY_LABELS))}
      {field("surface", "Surface propre de l'EFA (m²)", input("surface", "decimal"))}
      {field("siret", "SIRET (facultatif)", input("siret", "numeric"), "Repris dans l'export OPERAT.")}
      {field("meterShare", "Part du compteur commun (%, facultatif)", input("meterShare", "decimal"),
        "Si un compteur dessert plusieurs EFA : part de cette EFA (ex. 75 ou 3/4). Les parts des EFA doivent totaliser 100 %. Vide = pas de compteur commun.")}
    </div>
  );
}
