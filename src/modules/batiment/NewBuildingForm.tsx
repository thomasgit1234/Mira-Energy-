"use client";
// Phase 01 — nouveau bâtiment et sa première EFA (D27). Mêmes contrôles que le serveur ; la zone se déduit du code postal (1.2).
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EfaFields } from "./EfaFields";
import { StationSelect } from "./StationSelect";
import styles from "./BuildingForm.module.css";
import { validateBuildingInput, zoneForPostcode, type BuildingField, type BuildingIssue } from "./building-form";
import { validateEfaInput, type EfaInput, type EfaIssue } from "./efa-form";
import type { NewBuildingContext } from "./efa-management";

type Building = { address: string; postcode: string; city: string; rnbId: string; surfaceTotal: string; stationCode: string };

export function NewBuildingForm({ context }: { context: NewBuildingContext }) {
  const router = useRouter();
  const [building, setBuilding] = useState<Building>({ address: "", postcode: "", city: "", rnbId: "", surfaceTotal: "", stationCode: "" });
  const [efa, setEfa] = useState<EfaInput>({ entityType: "", role: "", siret: "", surface: "" });
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [server, setServer] = useState<{ error: string; issues: EfaIssue[]; buildingIssues: BuildingIssue[] } | null>(null);

  const check = validateBuildingInput(building, { efaSurfaces: [], stationCode: null, stationCodes: context.stations.map((s) => s.code) });
  const first = validateEfaInput(efa, { buildingSurface: check.ok ? check.data.surfaceTotal : Number.POSITIVE_INFINITY, otherSurfaces: [], lineSum: null });
  const zone = zoneForPostcode(context.departmentZones, building.postcode, context.zoneTableProblem ?? undefined);
  const issues = [...(attempted && !check.ok ? check.issues : []), ...(server?.buildingIssues ?? [])];
  const set = (p: Partial<Building>) => { setServer(null); setBuilding((b) => ({ ...b, ...p })); };
  const of = (f: BuildingField) => issues.filter((i) => i.field === f);

  async function save() {
    setAttempted(true);
    setServer(null);
    if (!check.ok || !first.ok) return;
    setBusy(true);
    try {
      const res = await fetch("/api/batiment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ building, efa }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        router.push("/batiment"); // le serveur a mémorisé la nouvelle EFA (cookie)
        router.refresh();
        return;
      }
      setServer({ error: data.error ?? "Création impossible.", issues: data.issues ?? [], buildingIssues: data.buildingIssues ?? [] });
    } catch {
      setServer({ error: "Création impossible : serveur injoignable.", issues: [], buildingIssues: [] });
    }
    setBusy(false);
  }

  const field = (f: BuildingField, label: string, control: React.ReactNode, hint?: string) => (
    <div className={styles.field}>
      <label htmlFor={`n-${f}`}>{label}</label>
      {control}
      {hint && <p className={styles.hint}>{hint}</p>}
      {of(f).map((i) => <p key={i.message} className={styles.error} role="alert">{i.message}</p>)}
    </div>
  );
  const input = (f: Exclude<BuildingField, "stationCode">, extra?: { maxLength?: number; placeholder?: string }) => (
    <input id={`n-${f}`} data-field={`b-${f}`} value={building[f]} className={of(f).length > 0 ? styles.bad : undefined} autoComplete="off" onChange={(e) => set({ [f]: e.target.value })} {...extra} />
  );

  return (
    <div data-testid="new-building">
      <div className={styles.gridEven}>
        {field("address", "Adresse", input("address"), "Numéro et rue.")}
        {field("postcode", "Code postal", input("postcode", { maxLength: 5 }))}
        {field("city", "Ville", input("city"))}
        {field("surfaceTotal", "Surface totale du bâtiment (m²)", input("surfaceTotal"))}
        {field("rnbId", "ID-RNB (facultatif)", input("rnbId", { placeholder: "ex. XXXX-XXXX-XXXX" }), "Se cherche aussi plus tard, depuis la fiche.")}
        {field("stationCode", "Station météo OPERAT", <StationSelect id="n-stationCode" stations={context.stations} postcode={building.postcode} value={building.stationCode} onChange={(stationCode) => set({ stationCode })} bad={of("stationCode").length > 0} />)}
      </div>
      <p className={`${styles.zone} ${zone.ok ? styles.zoneOk : styles.zoneKo}`} aria-live="polite">
        <span className={styles.k}>Zone climatique (déduite du code postal)</span>
        {zone.ok ? <strong>{zone.zone}</strong> : <span>{building.postcode === "" ? "Saisissez le code postal." : zone.message}</span>}
      </p>
      <h3 className={styles.subtitle}>Première EFA</h3>
      <EfaFields id="first" value={efa} issues={[...(attempted && !first.ok ? first.issues : []), ...(server?.issues ?? [])]} onChange={(p) => { setServer(null); setEfa((e) => ({ ...e, ...p })); }} />
      {[...check.warnings, ...first.warnings].length > 0 && (
        <ul className={styles.warn} role="status">{[...check.warnings, ...first.warnings].map((w) => <li key={w}>{w}</li>)}</ul>
      )}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={save} disabled={busy} data-testid="create-building">{busy ? "Création…" : "Créer le bâtiment"}</button>
        {server && <span className={styles.msgErr} role="alert">{server.error}</span>}
        {!server && attempted && (!check.ok || !first.ok) && <span className={styles.msgErr} role="alert">Corrigez les points signalés.</span>}
      </div>
    </div>
  );
}
