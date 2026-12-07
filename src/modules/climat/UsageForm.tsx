"use client";
// Répartition par usage (D29) — saisie d'une énergie. Le contrôle affiché en direct est la MÊME fonction que celle du serveur.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ENERGY_USES, type EnergyUse, type UsageSource } from "@/lib/domain";
import styles from "./Usage.module.css";
import { SOURCE_LABELS, USE_HINTS, USE_LABELS, breakdownTotal, checkBreakdown, type BreakdownIssue } from "./usage-breakdown";
import type { UsageEnergy } from "./usage-repository";

const ENERGY_NAMES: Record<string, string> = { ELECTRICITY: "Électricité", GAS: "Gaz naturel", PROPANE: "Propane" };
const pct = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** Couleur de chaque usage dans la barre ; chauffage et refroidissement ressortent (corrigés du climat). */
export const USE_COLORS: Record<EnergyUse, string> = {
  HEATING: "#e0645a", COOLING: "#2a9d8f", VENTILATION: "#7d9b94", HOT_WATER: "#a9bdb7", LIGHTING: "#c9b77a", COOKING: "#b59a8a", IT: "#8d99b0", OTHER: "#cfd8d5",
};

function toNumber(text: string): number {
  const t = text.trim().replace(/\s/g, "").replace(",", ".");
  return t === "" ? 0 : Number(t);
}

export function UsageBar({ percents }: { percents: Partial<Record<EnergyUse, number>> }) {
  const total = breakdownTotal(percents) || 1;
  return (
    <div className={styles.bar} role="img" aria-label={ENERGY_USES.filter((u) => (percents[u] ?? 0) > 0).map((u) => `${USE_LABELS[u]} ${pct.format(percents[u]!)} %`).join(", ")}>
      {ENERGY_USES.map((u) => (percents[u] ?? 0) > 0 && (
        <span key={u} style={{ width: `${((percents[u] ?? 0) / Math.max(total, 100)) * 100}%`, background: USE_COLORS[u] }} title={`${USE_LABELS[u]} : ${pct.format(percents[u]!)} %`} />
      ))}
    </div>
  );
}

export function UsageForm({ efaId, energy }: { efaId: string; energy: UsageEnergy }) {
  const router = useRouter();
  const b = energy.breakdown;
  const [open, setOpen] = useState(b !== null);
  const [source, setSource] = useState<UsageSource>(b?.source ?? "AUDIT");
  const [year, setYear] = useState(b?.auditYear ? String(b.auditYear) : "");
  const [values, setValues] = useState<Record<EnergyUse, string>>(
    () => Object.fromEntries(ENERGY_USES.map((u) => [u, b?.percents[u] ? String(b.percents[u]).replace(".", ",") : ""])) as Record<EnergyUse, string>,
  );
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [serverIssues, setServerIssues] = useState<BreakdownIssue[]>([]);

  const percents = Object.fromEntries(ENERGY_USES.map((u) => [u, toNumber(values[u])])) as Record<EnergyUse, number>;
  const auditYear = year.trim() === "" ? null : Number(year);
  const issues = checkBreakdown({ energyType: energy.energyType, source, auditYear, percents }, new Date().getFullYear());
  const shown = attempted ? [...issues, ...serverIssues] : serverIssues;
  const total = breakdownTotal(percents);
  const name = ENERGY_NAMES[energy.energyType] ?? energy.energyType;

  function change(u: EnergyUse, v: string) {
    setMessage(null);
    setServerIssues([]);
    setValues((s) => ({ ...s, [u]: v }));
  }

  async function send(method: "PUT" | "DELETE") {
    setAttempted(method === "PUT");
    setMessage(null);
    if (method === "PUT" && issues.length > 0) return;
    setBusy(true);
    try {
      const body = method === "PUT" ? { efaId, energyType: energy.energyType, source, auditYear, percents } : { efaId, energyType: energy.energyType };
      const res = await fetch("/api/climat/usages", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setServerIssues(json.issues ?? []);
        setMessage({ kind: "error", text: json.error ?? "Enregistrement impossible." });
        return;
      }
      if (method === "DELETE") {
        setValues(Object.fromEntries(ENERGY_USES.map((u) => [u, ""])) as Record<EnergyUse, string>);
        setYear("");
        setOpen(false);
      }
      setMessage({ kind: "ok", text: method === "PUT" ? "Répartition enregistrée : la correction climatique l'utilise." : "Répartition supprimée." });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const fallback = energy.assumption
    ? `Sans saisie : hypothèse Mira Énergie, ${pct.format(energy.assumption.heating)} % chauffage, ${pct.format(energy.assumption.cooling)} % refroidissement (D21, à confirmer).`
    : "Sans saisie : aucune part connue, cette énergie n'est pas corrigée du climat.";

  return (
    <section className={styles.card} data-testid={`usage-${energy.energyType}`} data-saved={b ? "OUI" : "NON"}>
      <header className={styles.head}>
        <div>
          <h2>{name}</h2>
          <p className={styles.sub}>
            {energy.years.length > 0 ? `Consommations ${energy.years[0]}${energy.years.length > 1 ? `–${energy.years.at(-1)}` : ""}` : "Aucune consommation saisie"}
            {b && <> · <span className={styles.tag}>{SOURCE_LABELS[b.source]}{b.auditYear ? ` ${b.auditYear}` : ""}</span></>}
          </p>
        </div>
        {!open && <button type="button" className={styles.secondary} onClick={() => setOpen(true)}>Saisir la répartition</button>}
      </header>

      {b && <UsageBar percents={b.percents} />}
      {!b && !open && <p className={styles.muted}>{fallback}</p>}

      {open && (
        <form className={styles.form} onSubmit={(e) => { e.preventDefault(); void send("PUT"); }} noValidate>
          <div className={styles.meta}>
            <label>Origine
              <select value={source} onChange={(e) => setSource(e.target.value as UsageSource)}>
                <option value="AUDIT">{SOURCE_LABELS.AUDIT}</option>
                <option value="ESTIMATION">{SOURCE_LABELS.ESTIMATION}</option>
              </select>
            </label>
            <label>Année de l&apos;audit
              <input inputMode="numeric" placeholder="ex. 2024" value={year} onChange={(e) => { setYear(e.target.value); setMessage(null); }} />
            </label>
          </div>
          <div className={styles.uses}>
            {ENERGY_USES.map((u) => (
              <label key={u} className={u === "HEATING" || u === "COOLING" ? styles.climate : undefined}>
                <span className={styles.useName}><i style={{ background: USE_COLORS[u] }} aria-hidden="true" />{USE_LABELS[u]}
                  {USE_HINTS[u] && <small>{USE_HINTS[u]}</small>}
                </span>
                <span className={styles.input}><input inputMode="decimal" value={values[u]} onChange={(e) => change(u, e.target.value)} aria-label={`${USE_LABELS[u]} (%)`} />%</span>
              </label>
            ))}
          </div>
          <UsageBar percents={percents} />
          <p className={Math.abs(total - 100) <= 0.5 ? styles.totalOk : styles.totalKo} data-testid="total">Total : {pct.format(total)} %</p>
          {shown.length > 0 && <ul className={styles.errors}>{shown.map((i) => <li key={i.field + i.message}>{i.message}</li>)}</ul>}
          <div className={styles.actions}>
            <button type="submit" className={styles.primary} disabled={busy}>Enregistrer</button>
            {b && <button type="button" className={styles.ghost} disabled={busy} onClick={() => void send("DELETE")}>Supprimer la répartition</button>}
            {!b && <button type="button" className={styles.ghost} onClick={() => { setOpen(false); setAttempted(false); }}>Annuler</button>}
          </div>
        </form>
      )}
      {message && <p className={message.kind === "ok" ? styles.msgOk : styles.msgErr} role="status">{message.text}</p>}
    </section>
  );
}
