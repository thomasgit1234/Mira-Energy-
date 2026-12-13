"use client";
// Phase 01 — EFA du bâtiment : liste, ajout, modification, suppression, locataires rattachés (D27).
// Contrôle en direct par la MÊME fonction que le serveur (validateEfaInput).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EfaFields } from "./EfaFields";
import styles from "./BuildingForm.module.css";
import type { BuildingSheet, SheetEfa } from "./building";
import { buildingKey } from "@/lib/sharing-key";
import { EFA_ROLE_LABELS, ENTITY_LABELS, deletionProblem, validateEfaInput, type EfaInput, type EfaIssue } from "./efa-form";

const m2 = (v: number) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(v)} m²`;
const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const labelOf = (labels: Record<string, string>, code: string) => labels[code] ?? code;
const EMPTY: EfaInput = { entityType: "", role: "", siret: "", surface: "", meterShare: "" };
/** Le sélecteur mémorise l'EFA, puis ouvre la page. */
const openWith = (id: string, page: string) => `/api/efa?id=${encodeURIComponent(id)}&back=${encodeURIComponent(page)}`;

type Result = { ok: true; data: { id?: string; buildingDeleted?: boolean } } | { ok: false; error: string; issues: EfaIssue[] };

async function call(method: string, path: string, body: object): Promise<Result> {
  try {
    const res = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data } : { ok: false, error: data.error ?? "Enregistrement impossible.", issues: data.issues ?? [] };
  } catch {
    return { ok: false, error: "Serveur injoignable.", issues: [] };
  }
}

export function EfaManager({ sheet }: { sheet: BuildingSheet }) {
  const [open, setOpen] = useState<string | null>(null); // identifiant modifié, ou « new »
  const [created, setCreated] = useState<string | null>(null);
  const used = sheet.efas.reduce((s, e) => s + (e.ownSurface ?? 0), 0);
  const free = Math.max(0, sheet.surfaceTotal - used);
  const key = buildingKey(sheet.efas.map((e) => ({ id: e.id, meterSharePercent: e.meterSharePercent })));

  return (
    <div data-testid="efa-manager">
      {sheet.canEdit && <p className={styles.hint} data-testid="free-surface">Surface attribuée : {m2(used)} sur {m2(sheet.surfaceTotal)} ; il reste {m2(free)}.</p>}
      {sheet.canEdit && key.parts.length > 0 && (
        <p className={key.ok ? styles.hint : styles.msgErr} data-testid="meter-key" role={key.ok ? undefined : "alert"}>{key.message}</p>
      )}
      <ul className={styles.efas}>
        {sheet.efas.map((e) => (
          <EfaItem key={e.id} efa={e} sheet={sheet} editing={open === e.id} onEdit={(on) => setOpen(on ? e.id : null)} />
        ))}
      </ul>
      {sheet.efas.some((e) => e.id === created) && created !== null && (
        <p className={styles.msgOk} role="status" data-testid="efa-created">
          EFA ajoutée. Étape suivante : <a href={openWith(created, "/surfaces")}>répartir sa surface par activité</a>.
        </p>
      )}
      {!sheet.canEdit ? (
        <p className={styles.hint}>Lecture seule : seul le propriétaire du bâtiment gère les EFA.</p>
      ) : open === "new" ? (
        <EfaEditor title="Nouvelle EFA" initial={{ ...EMPTY, surface: free > 0 ? nf.format(free) : "" }} sheet={sheet} efa={null}
          onClose={(id) => { setOpen(null); setCreated(id); }} />
      ) : (
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={() => { setCreated(null); setOpen("new"); }} data-testid="efa-add">Ajouter une EFA</button>
        </div>
      )}
    </div>
  );
}

function EfaItem({ efa: e, sheet, editing, onEdit }: { efa: SheetEfa; sheet: BuildingSheet; editing: boolean; onEdit: (on: boolean) => void }) {
  return (
    <li data-testid="efa-item" data-efa-id={e.id}>
      <span>
        {e.label}
        {e.id === sheet.selectedEfaId && <span className={styles.current}>affichée</span>}
        <span className={styles.hint} style={{ display: "block" }}>
          {labelOf(ENTITY_LABELS, e.entityType)} · {labelOf(EFA_ROLE_LABELS, e.role)} · SIRET {e.siret ?? "non renseigné"} · surface propre{" "}
          {e.ownSurface === null ? "non renseignée (surface du bâtiment)" : m2(e.ownSurface)}
          {e.meterSharePercent !== null && <> · compteur commun : {nf.format(e.meterSharePercent)} %</>}
        </span>
      </span>
      <span>
        <a href={openWith(e.id, "/surfaces")}>Surfaces</a> · <a href={openWith(e.id, "/dashboard")}>Synthèse</a>
        {sheet.canEdit && !editing && <> · <button type="button" className={styles.linkButton} onClick={() => onEdit(true)}>Modifier</button></>}
      </span>
      {editing && (
        <div className={styles.full}>
          <EfaEditor title="Modifier l'EFA" efa={e} sheet={sheet} onClose={() => onEdit(false)}
            initial={{ entityType: e.entityType, role: e.role, siret: e.siret ?? "", surface: e.ownSurface === null ? "" : nf.format(e.ownSurface),
              meterShare: e.meterSharePercent === null ? "" : nf.format(e.meterSharePercent) }} />
          <Occupants efa={e} />
          <DeleteEfa efa={e} last={sheet.efas.length === 1} />
        </div>
      )}
    </li>
  );
}

function EfaEditor({ title, initial, sheet, efa, onClose }: {
  title: string; initial: EfaInput; sheet: BuildingSheet; efa: SheetEfa | null; onClose: (createdId: string | null) => void;
}) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [attempted, setAttempted] = useState(false);
  const [server, setServer] = useState<{ error: string; issues: EfaIssue[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const check = validateEfaInput(form, {
    buildingSurface: sheet.surfaceTotal, otherSurfaces: sheet.efas.filter((x) => x.id !== efa?.id).map((x) => x.ownSurface), lineSum: efa?.lineSum ?? null,
  });
  const issues = [...(attempted && !check.ok ? check.issues : []), ...(server?.issues ?? [])];

  async function save() {
    setAttempted(true);
    setServer(null);
    if (!check.ok) return;
    setBusy(true);
    const r = efa ? await call("PUT", "/api/batiment/efas", { id: efa.id, ...form }) : await call("POST", "/api/batiment/efas", { efaId: sheet.selectedEfaId, ...form });
    setBusy(false);
    if (!r.ok) return setServer(r);
    router.refresh();
    onClose(efa ? null : r.data.id ?? null);
  }

  return (
    <div className={styles.editor} data-testid="efa-editor">
      <h3>{title}</h3>
      <EfaFields id={efa?.id ?? "new"} value={form} issues={issues} onChange={(p) => { setServer(null); setForm((f) => ({ ...f, ...p })); }} />
      {check.warnings.length > 0 && <ul className={styles.warn} role="status">{check.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={save} disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer l'EFA"}</button>
        <button type="button" className={styles.secondary} onClick={() => onClose(null)}>Annuler</button>
        {server && <span className={styles.msgErr} role="alert">{server.error}</span>}
      </div>
    </div>
  );
}

function Occupants({ efa }: { efa: SheetEfa }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function change(method: "POST" | "DELETE", address: string) {
    setError(null);
    const r = await call(method, "/api/batiment/efas/occupants", { id: efa.id, email: address });
    if (!r.ok) return setError(r.error);
    setEmail("");
    router.refresh();
  }
  return (
    <div className={styles.editor} data-testid="occupants">
      <h3>Comptes locataires rattachés</h3>
      <p className={styles.hint}>Un compte locataire ne voit que les EFA auxquelles il est rattaché.</p>
      <ul className={styles.plain}>
        {efa.occupants.map((o) => <li key={o}>{o} <button type="button" className={styles.linkButton} onClick={() => change("DELETE", o)}>retirer</button></li>)}
        {efa.occupants.length === 0 && <li className={styles.hint}>Aucun.</li>}
      </ul>
      <div className={styles.inline}>
        <input type="email" aria-label="Adresse du compte locataire" placeholder="adresse du compte" value={email} onChange={(e) => setEmail(e.target.value)} className={styles.input} />
        <button type="button" className={styles.secondary} disabled={email.trim() === ""} onClick={() => change("POST", email)}>Rattacher</button>
        {error && <span className={styles.msgErr} role="alert">{error}</span>}
      </div>
    </div>
  );
}

function DeleteEfa({ efa, last }: { efa: SheetEfa; last: boolean }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = deletionProblem(efa);
  async function remove() {
    const r = await call("DELETE", "/api/batiment/efas", { id: efa.id });
    if (!r.ok) return setError(r.error);
    router.push("/batiment"); // sans ?efa= : il pouvait désigner l'EFA supprimée
    router.refresh();
  }
  return (
    <div className={styles.editor} data-testid="efa-delete">
      <h3>Supprimer l&apos;EFA</h3>
      {problem ? (
        <p className={styles.hint}>{problem} <Link href={`/collecte/suppression?efa=${encodeURIComponent(efa.id)}`}>Ouvrir</Link></p>
      ) : (
        <>
          <p className={styles.hint}>
            Ses surfaces par activité disparaissent aussi.{last && " C'est la dernière EFA : le bâtiment sera supprimé avec elle."}
          </p>
          <div className={styles.actions}>
            {armed ? (
              <>
                <button type="button" className={styles.danger} onClick={remove}>Confirmer la suppression</button>
                <button type="button" className={styles.secondary} onClick={() => setArmed(false)}>Annuler</button>
              </>
            ) : <button type="button" className={styles.secondary} onClick={() => setArmed(true)}>Supprimer…</button>}
            {error && <span className={styles.msgErr} role="alert">{error}</span>}
          </div>
        </>
      )}
    </div>
  );
}
