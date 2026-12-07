"use client";
// Phase 08 — écran de l'export OPERAT. La saisie reste dans ce navigateur (aucun identifiant n'est envoyé ni enregistré en base) et les
// fichiers sont construits ici, par les mêmes fonctions pures que les tests.
import { useMemo, useState, useSyncExternalStore } from "react";
import { mainCategory, resolveDeclaration } from "./conso-file";
import { EfaIdentity } from "./EfaIdentity";
import styles from "./Export.module.css";
import { efaReference } from "./efa-file";
import { Check, Field, IssueContext, Text } from "./fields";
import { buildOperatFiles, type OperatFile } from "./files";
import {
  ENERGY_PARTS, OPERAT_ENERGIES, PART_LABELS, csvCell, formatOperatDate, isUsage, parseOperatNumber, type EnergyPart,
} from "./operat-format";
import {
  REFERENCE, STRUCTURE_TYPES, declarableYears, emptyActivity, emptyDeclaration, initialProject, restoreProject, type ActivityForm, type ContextEfa,
  type DeclarationForm, type EfaForm, type ExportContext, type ExportProject, type Issue, type Structure, type YesNo,
} from "./project";

const noSubscription = () => () => {};

/** La saisie vient du navigateur : rien n'est affiché côté serveur. */
export function ExportForm({ context }: { context: ExportContext }) {
  const inBrowser = useSyncExternalStore(noSubscription, () => true, () => false);
  return inBrowser ? <Editor context={context} /> : <p className={styles.hint}>Chargement…</p>;
}

const storageKey = (ctx: ExportContext) => `mira-operat-v1:${ctx.buildingId}`;

function loadProject(ctx: ExportContext): ExportProject {
  try {
    return restoreProject(ctx, JSON.parse(localStorage.getItem(storageKey(ctx)) ?? "null"));
  } catch {
    return initialProject(ctx);
  }
}

function Editor({ context: ctx }: { context: ExportContext }) {
  const [project, setProject] = useState(() => loadProject(ctx));
  const [now] = useState(() => new Date());
  const files = useMemo(() => buildOperatFiles(ctx, project, now), [ctx, project, now]);
  const issues = useMemo(() => [...new Set([...files.efa.issues, ...files.conso.issues])], [files]);
  const years = declarableYears(ctx.efas);

  function save(next: ExportProject) {
    setProject(next);
    try {
      // Garde aussi la saisie des EFA que cet utilisateur ne voit pas.
      const previous = JSON.parse(localStorage.getItem(storageKey(ctx)) ?? "{}") as { efas?: object } | null;
      localStorage.setItem(storageKey(ctx), JSON.stringify({ ...next, efas: { ...previous?.efas, ...next.efas } }));
    } catch {
      // Navigation privée : la saisie reste à l'écran, sans être gardée.
    }
  }
  const setStructure = (o: Partial<Structure>) => save({ ...project, structure: { ...project.structure, ...o } });
  const setEfa = (id: string, o: Partial<EfaForm>) => save({ ...project, efas: { ...project.efas, [id]: { ...project.efas[id], ...o } } });
  function reset() {
    if (!window.confirm("Effacer toute la saisie de cette page ? Les consommations de Mira ne sont pas touchées.")) return;
    try {
      localStorage.removeItem(storageKey(ctx));
    } catch {
      // rien à effacer
    }
    setProject(initialProject(ctx));
  }

  return (
    <>
      <section className={styles.panel} aria-labelledby="declaration-title">
        <h2 id="declaration-title">1. Déclaration</h2>
        <p className={styles.hint}>Ce que vous saisissez ici reste dans ce navigateur : rien n&apos;est envoyé ni enregistré en base.</p>
        <IssueContext.Provider value={{ efaId: null, issues }}>
          <div className={styles.grid}>
            <Field label="Identifiant de la structure assujettie" field="structure-type">
              <select value={project.structure.type} onChange={(e) => setStructure({ type: e.target.value as Structure["type"] })}>
                {STRUCTURE_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Text label={project.structure.type === "SIREN" ? "SIREN (9 chiffres)" : "Identifiant"} field="structure" value={project.structure.id}
              onChange={(id) => setStructure({ id })} help="Donne son nom aux fichiers : la structure connectée à OPERAT." />
            <Field label="Année déclarée" field="year-choice" help="Une déclaration = un fichier : recommencez pour chaque année.">
              <select value={project.year} onChange={(e) => save({ ...project, year: e.target.value })} data-testid="year">
                {years.length === 0 && <option value={project.year}>aucune année déclarable</option>}
                {years.map((y) => <option key={y} value={y}>{y === REFERENCE ? "Année de référence (2010-2019)" : y}</option>)}
              </select>
            </Field>
          </div>
        </IssueContext.Provider>
        <h3>EFA à déclarer</h3>
        {ctx.efas.map((e) => (
          <Check key={e.id} label={e.label} checked={project.efas[e.id].included} onChange={(included) => setEfa(e.id, { included })} />
        ))}
      </section>

      {ctx.efas.filter((e) => project.efas[e.id].included).map((e, i) => (
        <IssueContext.Provider key={e.id} value={{ efaId: e.id, issues }}>
          <section className={styles.panel} aria-label={e.label}>
            <h2>{i + 2}. {e.label}</h2>
            <p className={styles.hint}>Référence OPERAT : <span className={styles.ref} data-testid="reference">{efaReference(project.efas[e.id]) || "incomplète"}</span></p>
            <EfaIdentity form={project.efas[e.id]} stations={ctx.stations} postcode={ctx.postcode} onChange={(o) => setEfa(e.id, o)} />
            <Declaration efa={e} form={project.efas[e.id]} year={project.year} onChange={(o) => setEfa(e.id, o)} />
          </section>
        </IssueContext.Provider>
      ))}

      <section className={styles.panel} aria-labelledby="files-title">
        <h2 id="files-title">Contrôle et téléchargement</h2>
        <p className={styles.hint}>Les erreurs correspondent à des refus d&apos;OPERAT : le fichier n&apos;est téléchargeable qu&apos;une fois corrigées. Les alertes sont à vérifier.</p>
        <div className={styles.files}>
          <FileCard file={files.efa} title="Fichier 1 : EFA" efas={ctx.efas} empty="Aucune EFA à créer : ce fichier est inutile si vos EFA existent déjà dans OPERAT." />
          <FileCard file={files.conso} title="Fichier 2 : consommations" efas={ctx.efas} empty="Aucune déclaration : choisissez une EFA et renseignez ses surfaces." />
        </div>
        <div className={styles.row}><button type="button" className={styles.link} onClick={reset}>Effacer ma saisie</button></div>
      </section>
    </>
  );
}

function FileCard({ file, title, empty, efas }: { file: OperatFile; title: string; empty: string; efas: ContextEfa[] }) {
  const [all, setAll] = useState(false);
  const errors = file.issues.filter((i) => i.level === "error");
  const columns = file.columns.filter((c) => all || file.rows.some((r) => (r[c] ?? "") !== ""));
  const where = (i: Issue) => (efas.length > 1 ? efas.find((e) => e.id === i.efaId)?.label : undefined);
  function download() {
    const url = URL.createObjectURL(new Blob([file.text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className={styles.file} data-testid={`file-${file.kind}`} data-ready={file.ready}>
      <h3>{title}</h3>
      <p className={styles.name}>{file.name}</p>
      <p className={styles.hint}>{file.rows.length} ligne{file.rows.length > 1 ? "s" : ""} · {file.columns.length} colonnes</p>
      {file.rows.length === 0 ? <p className={styles.hint}>{empty}</p>
        : file.ready ? <p className={styles.ok}>✓ Aucune erreur détectée, prêt pour OPERAT.</p>
          : <p className={styles.ko} role="status">✗ {errors.length} point{errors.length > 1 ? "s" : ""} à corriger.</p>}
      {file.rows.length > 0 && file.issues.length > 0 && (
        <ul className={styles.issues}>
          {[...errors, ...file.issues.filter((i) => i.level === "warning")].map((i, n) => (
            <li key={n} className={i.level === "error" ? styles.error : styles.warn}>
              {i.level === "error" ? "Erreur" : "Alerte"} : {i.message}{where(i) ? ` (${where(i)})` : ""}
            </li>
          ))}
        </ul>
      )}
      <div className={styles.row}>
        <button type="button" className={styles.primary} disabled={!file.ready} onClick={download}>Télécharger le CSV</button>
      </div>
      {file.rows.length > 0 && (
        <details className={styles.details}>
          <summary>Aperçu</summary>
          <Check label="Montrer aussi les colonnes vides" checked={all} onChange={setAll} />
          <div className={styles.preview}>
            <table>
              <thead><tr>{columns.map((c) => <th key={c}>{file.columns.indexOf(c) + 1}. {c}</th>)}</tr></thead>
              <tbody>{file.rows.map((r, n) => <tr key={n}>{columns.map((c) => <td key={c}>{csvCell(r[c])}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function Declaration({ efa, form, year, onChange }: { efa: ContextEfa; form: EfaForm; year: string; onChange: (o: Partial<EfaForm>) => void }) {
  const d = resolveDeclaration(efa, form, year);
  const saved = form.declarations[year] ?? emptyDeclaration();
  const set = (o: Partial<DeclarationForm>) => onChange({ declarations: { ...form.declarations, [year]: { ...saved, ...o } } });
  const setEnergy = (key: string, parts: DeclarationForm["energies"][string] | null) => {
    const energies = { ...saved.energies };
    if (parts === null) delete energies[key];
    else energies[key] = parts;
    set({ energies });
  };
  /** Première quantité touchée : on part de ce qui est affiché, pour ne pas perdre le calcul. */
  const setPart = (key: string, part: EnergyPart, value: string) => {
    const shown = d.energies.find((e) => e.key === key);
    const base = saved.energies[key] ?? {};
    setEnergy(key, { ...(shown && !shown.overridden && !isUsage(part) ? { indi: shown.parts.indi } : {}), ...base, [part]: value });
  };
  const setActivity = (code: string, o: Partial<ActivityForm>) => set({ activities: { ...saved.activities, [code]: { ...emptyActivity(), ...saved.activities[code], ...o } } });
  const others = OPERAT_ENERGIES.filter((e) => !d.energies.some((x) => x.key === e.key));
  const title = year === REFERENCE ? "l'année de référence" : year;

  return (
    <div className={styles.details}>
      <h3>Consommations de {title}</h3>
      {year === REFERENCE && (
        <div className={styles.grid}>
          <Text label="Début de l'année de référence" field="referenceStart" type="date" value={d.referenceStart} onChange={(referenceStart) => set({ referenceStart })}
            help={efa.referenceYear === null ? "Aucune année choisie dans « Année de référence »." : `Année choisie dans Mira : ${efa.referenceYear}.`} />
        </div>
      )}
      <p className={styles.hint}>
        {d.period ? <>Période : <strong>{formatOperatDate(d.period.start)} au {formatOperatDate(d.period.end)}</strong>. </> : "Période à préciser. "}
        Consommations brutes, dans l&apos;unité d&apos;achat : OPERAT convertit et corrige du climat lui-même. Individuelle = votre propre compteur ;
        répartie = part d&apos;un compteur partagé ; commune = part des parties communes.
      </p>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead><tr><th>Énergie</th>{ENERGY_PARTS.map((p) => <th key={p}>{PART_LABELS[p]}{isUsage(p) ? " (facultatif)" : ""}</th>)}</tr></thead>
          <tbody>
            {d.energies.map((e) => (
              <tr key={e.key} data-testid={`energy-${e.key}`}>
                <td>
                  <strong>{e.label}</strong><br />{e.unit}
                  {e.computed && <span className={styles.computed}>calcul Mira : {e.computed.value}{e.key === "gaz_propane_kg" ? " (kWh ÷ 12,66)" : ""}</span>}
                  {e.usageFrom && <span className={styles.computed}>chauffage / refroidissement : répartition par usage ({e.usageFrom})</span>}
                  {saved.energies[e.key] && <button type="button" className={styles.link} onClick={() => setEnergy(e.key, null)}>{e.computed ? "revenir au calcul" : "retirer"}</button>}
                </td>
                {ENERGY_PARTS.map((p) => (
                  <td key={p}><Text bare label={`${e.label} ${e.unit}, ${PART_LABELS[p]}`} field={`energies.${e.key}.${p}`} value={e.parts[p]} onChange={(v) => setPart(e.key, p, v)} /></td>
                ))}
              </tr>
            ))}
            {d.energies.length === 0 && <tr><td colSpan={6}>Aucune consommation dans Mira sur cette période.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className={styles.row}>
        <label className={styles.field}>Ajouter une énergie absente de Mira
          <select value="" onChange={(ev) => ev.target.value && setEnergy(ev.target.value, { indi: "" })}>
            <option value="">choisir…</option>
            {others.map((e) => <option key={e.key} value={e.key}>{e.label} ({e.unit})</option>)}
          </select>
        </label>
      </div>
      <details className={styles.details}>
        <summary>Bornes de recharge électrique (facultatif)</summary>
        <div className={styles.grid}>
          <Text label="Nombre de bornes" field="chargers" value={d.chargers} onChange={(chargers) => set({ chargers })} />
          <Text label="Consommation des bornes (kWh)" field="chargersKwh" value={d.chargersKwh} onChange={(chargersKwh) => set({ chargersKwh })} />
        </div>
      </details>

      <h3>Activités (une ligne du fichier par activité)</h3>
      <p className={styles.hint}>Surfaces reprises de la page « Surfaces ». Catégorie principale (la plus grande) : {mainCategory(d.activities) || "—"}.</p>
      {d.activities.map((a) => (
        <div key={a.subCode} data-testid={`activity-${a.subCode}`}>
          <p><strong>{a.subCode}</strong> {a.subLabel} <span className={styles.hint}>({a.categoryCode})</span></p>
          <div className={styles.grid}>
            <Text label="Surface de plancher (m²)" field={`activities.${a.subCode}.surface`} value={a.surface} onChange={(surface) => setActivity(a.subCode, { surface })} />
            <Text label="Début d'activité" type="date" field={`activities.${a.subCode}.from`} value={a.from} onChange={(from) => setActivity(a.subCode, { from })} />
            <Text label="Fin d'activité" type="date" field={`activities.${a.subCode}.to`} value={a.to} onChange={(to) => setActivity(a.subCode, { to })} />
            <YesNoField label="Local chauffé" field={`activities.${a.subCode}.heating`} value={a.heating} allowed={a.heatable} onChange={(heating) => setActivity(a.subCode, { heating })} />
            <YesNoField label="Local refroidi (froid compris)" field={`activities.${a.subCode}.cooling`} value={a.cooling} allowed={a.coolable} onChange={(cooling) => setActivity(a.subCode, { cooling })} />
          </div>
          {a.indicators.length > 0 && (
            <details className={styles.details}>
              <summary>Indicateurs d&apos;usage (facultatif, {Object.values(a.values).filter((v) => !Number.isNaN(parseOperatNumber(v))).length} renseigné(s))</summary>
              <div className={styles.grid}>
                {a.indicators.map((x) => (
                  <Text key={x.code} label={`${x.name} (${x.code})`} field={`activities.${a.subCode}.ind.${x.code}`} value={a.values[x.code] ?? ""}
                    onChange={(v) => setActivity(a.subCode, { indicators: { ...a.values, [x.code]: v } })} help={x.standard === null ? undefined : `Valeur étalon : ${x.standard}`} />
                ))}
              </div>
            </details>
          )}
        </div>
      ))}
    </div>
  );
}

function YesNoField({ label, field, value, allowed, onChange }: { label: string; field: string; value: YesNo; allowed: boolean; onChange: (v: YesNo) => void }) {
  return (
    <Field label={label} field={field} help={allowed ? undefined : "Activité non concernée : NON."}>
      <select value={value} disabled={!allowed} onChange={(e) => onChange(e.target.value as YesNo)}>
        <option value="">à préciser…</option>
        <option>OUI</option>
        <option>NON</option>
      </select>
    </Field>
  );
}
