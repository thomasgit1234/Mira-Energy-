"use client";
// Phase 08 — champs de saisie de l'export : chacun affiche les erreurs et alertes qui portent son nom.
import { cloneElement, createContext, useContext, useId, type ReactElement } from "react";
import styles from "./Export.module.css";
import type { Issue } from "./project";

export const IssueContext = createContext<{ efaId: string | null; issues: Issue[] }>({ efaId: null, issues: [] });

function useFieldIssues(field: string): Issue[] {
  const { efaId, issues } = useContext(IssueContext);
  return issues.filter((i) => i.field === field && i.efaId === efaId);
}

type FieldProps = { label: string; field: string; help?: string; bare?: boolean; children: ReactElement<Record<string, unknown>> };

/** `bare` : sans libellé visible (cellule de tableau), le libellé reste lu par les lecteurs d'écran. */
export function Field({ label, field, help, bare, children }: FieldProps) {
  const id = useId();
  const issues = useFieldIssues(field);
  const invalid = issues.some((i) => i.level === "error");
  const control = cloneElement(children, {
    "data-field": field, "aria-invalid": invalid || undefined, "aria-describedby": issues.length > 0 ? id : undefined, ...(bare ? { "aria-label": label } : {}),
  });
  if (bare) return control;
  return (
    <label className={styles.field}>
      {label}
      {control}
      {help && <small>{help}</small>}
      {issues.length > 0 && <small id={id} className={invalid ? styles.error : styles.warn}>{issues.map((i) => i.message).join(" ")}</small>}
    </label>
  );
}

type TextProps = { label: string; field: string; value: string; onChange: (v: string) => void; help?: string; type?: "text" | "date"; bare?: boolean; placeholder?: string };

export function Text({ value, onChange, type = "text", placeholder, ...field }: TextProps) {
  return <Field {...field}><input type={type} value={value} placeholder={placeholder} autoComplete="off" onChange={(e) => onChange(e.target.value)} /></Field>;
}

export function Choice({ value, onChange, options, ...field }: {
  label: string; field: string; value: string; onChange: (v: string) => void; help?: string; options: readonly { code: string; label: string }[];
}) {
  return (
    <Field {...field}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {!options.some((o) => o.code === value) && <option value={value}>à choisir…</option>}
        {options.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}
      </select>
    </Field>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className={styles.check}><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
}
