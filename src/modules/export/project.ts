// Phase 08 — ce que l'utilisateur saisit pour l'export (types, valeurs de départ, relecture). PUR (serveur et navigateur).
// Rien de réglementaire n'est inventé : ce que Mira ne connaît pas reste vide et bloque le téléchargement (voir efa-file / conso-file).
import type { Station } from "@/modules/batiment/stations-source"; // type seul : rien du serveur n'entre dans le navigateur
import type { EnergyPart } from "./operat-format";

export type { Station };

export type IdType = "" | "SIREN" | "SIRET" | "RNA" | "REF_ETAT" | "AUTRE";
export type Identifier = { type: IdType; label: string; id: string };
export type Owner = Identifier & { since: string };

export const QUALITIES = [
  { code: "PROP_OCCUPANT", label: "Propriétaire occupant" },
  { code: "PROP", label: "Propriétaire non occupant (bailleur, local vacant, mise à disposition)" },
  { code: "PRENEUR_BAIL", label: "Preneur à bail ou occupant" },
  { code: "COPRO", label: "Copropriété (syndicat ou association)" },
] as const;
export const CASES = [
  { code: "1A", label: "1A · bâtiment 100 % tertiaire, une seule EFA" },
  { code: "1B", label: "1B · bâtiment 100 % tertiaire, plusieurs EFA" },
  { code: "2", label: "2 · partie(s) de bâtiment à usage mixte (lots)" },
  { code: "3", label: "3 · ensemble de bâtiments sur un même site" },
] as const;
export const STRUCTURE_TYPES = ["SIREN", "RNA", "REF_ETAT", "AUTRE"] as const;

export type Iub = { prefix: string; section: string; parcel: string; name: string; lot: string };
export type LinkedEfa = { ref: string; surface: string };
export type YesNo = "" | "OUI" | "NON";

export type ActivityForm = { surface?: string; from?: string; to?: string; heating: YesNo; cooling: YesNo; indicators: Record<string, string> };
/** Déclaration d'une EFA pour une année. Une énergie sans quantité saisie garde la valeur calculée par Mira. */
export type DeclarationForm = {
  referenceStart?: string;
  chargers: string;
  chargersKwh: string;
  energies: Record<string, Partial<Record<EnergyPart, string>>>;
  activities: Record<string, ActivityForm>;
};

export type EfaForm = {
  included: boolean;
  /** L'EFA est déjà créée dans OPERAT : elle n'est pas écrite dans le fichier EFA. */
  exists: boolean;
  existingRef: string;
  quality: string;
  caseCode: string;
  month: string;
  day: string;
  noSiret: boolean;
  occupant: Identifier;
  owner1: Owner;
  hasOwner2: boolean;
  owner2: Owner;
  vacant: boolean;
  denomination: string;
  address: { street: string; postcode: string; city: string; extra: string };
  syndicate: Identifier;
  hasAgent: boolean;
  agent: Identifier;
  name: string;
  postcode: string;
  number: string;
  iubs: Iub[];
  linked: LinkedEfa[];
  station: string;
  declarations: Record<string, DeclarationForm>;
};
export type Structure = { type: (typeof STRUCTURE_TYPES)[number]; id: string };
/** « 2023 » ou « REFERENCE ». */
export type DeclaredYear = string;
export const REFERENCE = "REFERENCE";
/** Première année déclarée chaque année dans OPERAT ; avant (2010-2019), seule l'année de référence se déclare. */
export const FIRST_ANNUAL_YEAR = 2020;
export type ExportProject = { structure: Structure; year: DeclaredYear; efas: Record<string, EfaForm> };

// Données connues de Mira (préparées par repository.ts) --------------------------------------------------------------

export type ContextActivity = {
  subCode: string;
  subLabel: string;
  categoryCode: string;
  surfaceM2: number;
  /** false : sous-catégorie absente du référentiel. */
  known: boolean;
  /** Éligibilité selon le référentiel d'activités (ajustement climatique). */
  heatable: boolean;
  coolable: boolean;
  isDefault: boolean;
  indicators: { code: string; name: string; standard: number | null }[];
};
export type ContextConsumption = {
  year: number;
  energyType: string;
  annualSpread: boolean;
  months: { month: number; kwh: number; validated: boolean }[];
};
export type ContextEfa = {
  id: string;
  label: string;
  role: string;
  siret: string | null;
  referenceYear: number | null;
  activities: ContextActivity[];
  consumptions: ContextConsumption[];
  /** Parts chauffage / refroidissement (fractions de 1) de la répartition par usage saisie (D29), par énergie de Mira. */
  usageShares: Partial<Record<string, { heating: number; cooling: number; label: string }>>;
};
export type ExportContext = {
  buildingId: string;
  address: string;
  postcode: string;
  city: string;
  selectedEfaId: string;
  stations: Station[];
  buildingStation: string | null;
  referentialVersion: string;
  efas: ContextEfa[];
};

export type Issue = {
  level: "error" | "warning";
  /** Fichier(s) bloqué(s) par une erreur. */
  file: "efa" | "conso" | "both";
  /** null = structure ou fichier entier. */
  efaId: string | null;
  field: string;
  message: string;
};

const ROLE_QUALITY: Record<string, string> = { OWNER_OCCUPIER: "PROP_OCCUPANT", LANDLORD: "PROP", TENANT: "PRENEUR_BAIL" };
const emptyId = (type: IdType): Identifier => ({ type, label: "", id: "" });
export const emptyIub = (): Iub => ({ prefix: "", section: "", parcel: "", name: "", lot: "" });
export const emptyDeclaration = (): DeclarationForm => ({ chargers: "", chargersKwh: "", energies: {}, activities: {} });
export const emptyActivity = (): ActivityForm => ({ heating: "", cooling: "", indicators: {} });

/** Formulaire de départ : repris de Mira quand c'est connu (rôle, SIRET, code postal, station), vide sinon. */
export function initialEfaForm(ctx: ExportContext, efa: ContextEfa): EfaForm {
  return {
    included: efa.id === ctx.selectedEfaId, exists: false, existingRef: "", quality: ROLE_QUALITY[efa.role] ?? "", caseCode: "", month: "1", day: "1",
    noSiret: false, occupant: { ...emptyId("SIRET"), id: efa.siret ?? "" }, owner1: { ...emptyId("SIREN"), since: "" }, hasOwner2: false,
    owner2: { ...emptyId("SIREN"), since: "" }, vacant: false, denomination: "",
    address: { street: ctx.address, postcode: ctx.postcode, city: ctx.city, extra: "" }, syndicate: emptyId("SIRET"), hasAgent: false,
    agent: emptyId("SIRET"), name: "", postcode: ctx.postcode, number: String(ctx.efas.indexOf(efa) + 1), iubs: [emptyIub()], linked: [],
    station: ctx.buildingStation ?? "", declarations: {},
  };
}

/** Années déclarables : celles ≥ 2020 qui ont au moins une donnée (la plus récente d'abord), puis REFERENCE si elle est choisie. */
export function declarableYears(efas: readonly ContextEfa[]): DeclaredYear[] {
  const years = [...new Set(efas.flatMap((e) => e.consumptions.filter((c) => c.months.length > 0).map((c) => c.year)))]
    .filter((y) => y >= FIRST_ANNUAL_YEAR).sort((a, b) => b - a).map(String);
  return efas.some((e) => e.referenceYear !== null) ? [...years, REFERENCE] : years;
}

/** Année proposée : la plus récente où chaque énergie présente de l'EFA affichée a ses 12 mois ; sinon la première de la liste. */
export function suggestedYear(ctx: ExportContext): DeclaredYear {
  const years = declarableYears(ctx.efas);
  const own = ctx.efas.find((e) => e.id === ctx.selectedEfaId)?.consumptions ?? [];
  const complete = (y: string) => {
    const rows = own.filter((c) => String(c.year) === y && c.months.length > 0);
    return rows.length > 0 && rows.every((c) => c.months.length === 12);
  };
  return years.find((y) => y !== REFERENCE && complete(y)) ?? years[0] ?? REFERENCE;
}

export function initialProject(ctx: ExportContext): ExportProject {
  return {
    structure: { type: "SIREN", id: "" }, year: suggestedYear(ctx),
    efas: Object.fromEntries(ctx.efas.map((e) => [e.id, initialEfaForm(ctx, e)])),
  };
}

// Relecture de la saisie gardée dans le navigateur --------------------------------------------------------------------

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Garde de `saved` ce qui a la même forme que `base` : une saisie ancienne ou abîmée ne doit jamais casser la page. */
function mergeShape<T>(base: T, saved: unknown): T {
  if (isObject(base)) {
    if (!isObject(saved)) return base;
    return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, mergeShape(v, saved[k])])) as T;
  }
  return typeof saved === typeof base ? (saved as T) : base;
}
const mergeList = <T>(saved: unknown, empty: T, fallback: T[]): T[] => (Array.isArray(saved) ? saved.map((x) => mergeShape(empty, x)) : fallback);
const entries = (v: unknown) => Object.entries(isObject(v) ? v : {});
const strings = (v: unknown) => Object.fromEntries(entries(v).filter((e): e is [string, string] => typeof e[1] === "string"));
const optional = (o: Record<string, unknown>, ...keys: string[]) => Object.fromEntries(keys.filter((k) => typeof o[k] === "string").map((k) => [k, o[k] as string]));
const yesNo = (v: unknown): YesNo => (v === "OUI" || v === "NON" ? v : "");

function restoreDeclaration(saved: unknown): DeclarationForm {
  const s = isObject(saved) ? saved : {};
  return {
    ...emptyDeclaration(), ...optional(s, "referenceStart", "chargers", "chargersKwh"),
    energies: Object.fromEntries(entries(s.energies).map(([k, v]) => [k, strings(v)])),
    activities: Object.fromEntries(entries(s.activities).flatMap(([k, v]) => (isObject(v)
      ? [[k, { ...optional(v, "surface", "from", "to"), heating: yesNo(v.heating), cooling: yesNo(v.cooling), indicators: strings(v.indicators) }]]
      : []))),
  };
}

/** Saisie gardée dans le navigateur → projet complet. Seules les EFA visibles par l'utilisateur sont relues. */
export function restoreProject(ctx: ExportContext, saved: unknown): ExportProject {
  const base = initialProject(ctx);
  if (!isObject(saved)) return base;
  const savedEfas = isObject(saved.efas) ? saved.efas : {};
  return {
    structure: mergeShape(base.structure, saved.structure),
    year: typeof saved.year === "string" && declarableYears(ctx.efas).includes(saved.year) ? saved.year : base.year,
    efas: Object.fromEntries(Object.entries(base.efas).map(([id, form]) => {
      const s = savedEfas[id];
      if (!isObject(s)) return [id, form];
      const { iubs, linked, declarations, ...fields } = form;
      return [id, {
        ...mergeShape(fields, s),
        iubs: mergeList(s.iubs, emptyIub(), iubs),
        linked: mergeList(s.linked, { ref: "", surface: "" }, linked),
        declarations: { ...declarations, ...Object.fromEntries(entries(s.declarations).map(([k, v]) => [k, restoreDeclaration(v)])) },
      }];
    })),
  };
}
