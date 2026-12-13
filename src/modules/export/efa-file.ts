// Phase 08 — fichier EFA : contrôles puis lignes du CSV. PUR : testé dans efa-file.test.ts. Règles : spec EFA V6.0.
// Ce fichier ne sert qu'à CRÉER des EFA dans OPERAT (pas de modification) : une EFA déjà créée n'y figure pas.
import { belongsToStructure, checkIdentifier, type IdRole } from "./identifiers";
import { formatOperatNumber, normalizeText, numberProblem, ownershipStart, type EfaColumn, type OperatRow } from "./operat-format";
import { CASES, QUALITIES, type EfaForm, type Identifier, type Issue, type Structure } from "./project";

const FREE_TEXT = /^[A-Z0-9\\[\]/\-_.:, ]*$/;
const FREE_TEXT_HELP = "lettres, chiffres, espace et \\ [ ] / - _ . : , seulement";
const REF_PATTERN = /^[A-Z0-9_\-+%.@]{1,100}_\d{5}_(CSV|IHM)_\d{6}$/i;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const NO_ID: Identifier = { type: "", label: "", id: "" };

export const isVacant = (f: EfaForm) => (f.quality === "PROP" || f.quality === "COPRO") && !f.noSiret && f.vacant;
/** L'adresse ne doit figurer que dans ces deux cas (sinon OPERAT rejette). */
export const needsAddress = (f: EfaForm) => isVacant(f) || f.noSiret;

/** Référence OPERAT : celle qui existe déjà, sinon [occupant, ou propriétaire si vacant]_[code postal]_CSV_[6 chiffres] ; "" si incomplète. */
export function efaReference(f: EfaForm): string {
  if (f.exists) return f.existingRef.trim().toUpperCase();
  const id = (isVacant(f) ? f.owner1.id : f.occupant.id).trim(), cp = f.postcode.trim(), n = f.number.trim();
  return id && cp && n ? `${id}_${cp}_CSV_${n.padStart(6, "0")}`.toUpperCase() : "";
}

/** Établissement exporté : l'occupant ou le syndicat selon la qualité ; vide pour un bailleur (ignoré par OPERAT). */
function establishment(f: EfaForm): Identifier {
  if (f.noSiret) return NO_ID;
  if (f.quality === "PROP_OCCUPANT" || f.quality === "PRENEUR_BAIL") return f.occupant;
  return f.quality === "COPRO" ? f.syndicate : NO_ID;
}

/** Cadre de déclaration : utile aux deux fichiers (c'est lui qui fixe la période déclarée). */
export function reportingProblem(f: EfaForm): { field: "month" | "day"; message: string } | null {
  if (!/^([1-9]|1[0-2])$/.test(f.month)) return { field: "month", message: "Cadre de déclaration : mois de 1 à 12." };
  const max = DAYS[Number(f.month) - 1], day = Number(f.day);
  return /^\d{1,2}$/.test(f.day.trim()) && day >= 1 && day <= max ? null : { field: "day", message: `Cadre de déclaration : jour de 1 à ${max} pour ce mois.` };
}

export function checkEfa(efaId: string, f: EfaForm, structure: Structure): Issue[] {
  const issues: Issue[] = [];
  const add = (field: string, message: string, level: Issue["level"] = "error", file: Issue["file"] = "efa") =>
    issues.push({ level, file, efaId, field, message });
  const reporting = reportingProblem(f);
  if (reporting) add(reporting.field, reporting.message, "error", "both");
  if (f.exists) {
    const ref = f.existingRef.trim();
    if (ref.length > 117 || !REF_PATTERN.test(ref)) {
      add("existingRef", "Référence OPERAT existante : format attendu IDENTIFIANT_CODEPOSTAL_CSV_123456 (ou _IHM_).", "error", "both");
    }
    return issues;
  }

  const identifier = (v: Identifier, role: IdRole, field: string, name: string) =>
    checkIdentifier(v, role).forEach((p) => add(`${field}.${p.field}`, `${name} : ${p.message}`, p.level));
  const text = (field: string, name: string, value: string, max: number, required: boolean) => {
    const t = normalizeText(value);
    if (t === "") {
      if (required) add(field, `${name} : obligatoire.`);
    } else if (t.length > max || !FREE_TEXT.test(t)) add(field, `${name} : ${max} caractères maximum, ${FREE_TEXT_HELP}.`);
  };

  if (!QUALITIES.some((q) => q.code === f.quality)) add("quality", "Choisissez la qualité de l'assujetti.");
  if (!CASES.some((c) => c.code === f.caseCode)) add("caseCode", "Choisissez le cas d'assujettissement.");

  // Occupant et vacance
  const vacant = isVacant(f);
  if (!vacant) {
    if (f.noSiret && f.occupant.type !== "SIREN") add("occupant.type", "Établissement sans SIRET : l'occupant doit être identifié par son SIREN.");
    if (!f.noSiret && f.occupant.type === "SIREN") add("occupant.type", "Occupant : le SIREN n'est accepté que pour un établissement sans SIRET.");
    identifier(f.occupant, "occupant", "occupant", "Occupant");
  }
  if (f.noSiret) text("denomination", "Nom de l'établissement sans SIRET", f.denomination, 250, true);
  text("name", "Nom de l'EFA", f.name, 100, false);

  // Propriétaires, syndicat, prestataire
  const owner = (o: EfaForm["owner1"], field: string, name: string) => {
    identifier(o, "owner", field, name);
    if (ownershipStart(o.since) === null) add(`${field}.since`, `${name} : date de début de propriété obligatoire (AAAA, MM/AAAA ou JJ/MM/AAAA).`);
  };
  owner(f.owner1, "owner1", "Propriétaire 1");
  if (f.hasOwner2) {
    owner(f.owner2, "owner2", "Propriétaire 2");
    if (f.owner2.id.trim() !== "" && normalizeText(f.owner2.id) === normalizeText(f.owner1.id)) add("owner2.id", "Le propriétaire 2 doit être différent du propriétaire 1.");
  }
  if (f.quality === "COPRO") identifier(f.syndicate, "syndicate", "syndicate", "Syndicat");
  if (f.hasAgent) identifier(f.agent, "agent", "agent", "Prestataire mandaté");

  // Cohérence avec la structure (nom du fichier)
  const owners = f.hasOwner2 ? [f.owner1, f.owner2] : [f.owner1];
  if (f.quality === "PROP_OCCUPANT" && !f.noSiret && f.occupant.type === "SIRET" && /^\d{14}$/.test(f.occupant.id.trim())) {
    const siren = f.occupant.id.trim().slice(0, 9);
    if (!owners.some((o) => o.type === "SIREN" && o.id.trim() === siren)) {
      add("owner1.id", `Propriétaire occupant : le SIREN du propriétaire doit être ${siren} (début du SIRET de l'occupant).`);
    }
  }
  if (structure.id.trim() !== "") {
    const file = `${structure.id.trim()} (identifiant du nom de fichier)`;
    if ((f.quality === "PROP_OCCUPANT" || f.quality === "PRENEUR_BAIL") && f.occupant.id.trim() !== "" && !belongsToStructure(f.occupant, structure)) {
      add("occupant.id", `Occupant : il doit appartenir à la structure ${file}.`);
    }
    if ((f.quality === "PROP_OCCUPANT" || f.quality === "PROP") && f.owner1.id.trim() !== "" && !owners.some((o) => belongsToStructure(o, structure))) {
      add("owner1.id", `Propriétaire : le propriétaire 1 ou 2 doit être la structure ${file}.`);
    }
  }

  // Adresse et référence
  if (needsAddress(f)) {
    const short = (v: string) => v.trim() !== "" && v.trim().length <= 100;
    if (!short(f.address.street)) add("address.street", "Adresse obligatoire (local vacant ou établissement sans SIRET), 100 caractères maximum.");
    if (!/^\d{5}$/.test(f.address.postcode.trim())) add("address.postcode", "Adresse : code postal à 5 chiffres.");
    else if (f.address.postcode.trim() !== f.postcode.trim()) add("postcode", "Le code postal de la référence doit être celui de l'adresse de l'EFA.");
    if (!short(f.address.city)) add("address.city", "Adresse : commune obligatoire, 100 caractères maximum.");
    if (f.address.extra.trim().length > 100) add("address.extra", "Complément d'adresse : 100 caractères maximum.");
  }
  if (!/^\d{5}$/.test(f.postcode.trim())) add("postcode", "Code postal de l'EFA à 5 chiffres.");
  if (!/^\d{1,6}$/.test(f.number.trim())) add("number", "Numéro d'ordre de la référence : 1 à 6 chiffres.");
  if (efaReference(f).length > 117) add("number", "Référence trop longue (117 caractères maximum).");

  // Bâtiments (IUB)
  if (f.iubs.length === 0) add("iubs", "Au moins un bâtiment (référence cadastrale) est obligatoire.");
  const seen = new Set<string>();
  f.iubs.forEach((b, i) => {
    const name = `Bâtiment ${i + 1}`;
    for (const [key, label] of [["prefix", "préfixe"], ["section", "section"], ["parcel", "parcelle"]] as const) {
      if (!/^[A-Z0-9]{1,4}$/i.test(b[key].trim())) add(`iubs.${i}.${key}`, `${name}, ${label} cadastral(e) : 1 à 4 lettres ou chiffres.`);
    }
    text(`iubs.${i}.name`, `${name}, nom`, b.name, 50, true);
    text(`iubs.${i}.lot`, `${name}, lot (0 si aucun)`, b.lot, 20, true);
    const key = [b.prefix, b.section, b.parcel, b.name, b.lot].map(normalizeText).join("_");
    if (seen.has(key)) add(`iubs.${i}.lot`, `${name} : identique à un autre bâtiment de cette EFA.`);
    seen.add(key);
  });
  if (f.caseCode === "3" && f.iubs.length < 2) add("iubs", "Cas 3 (site) : un site compte en général plusieurs bâtiments.", "warning");

  // EFA liées
  if (f.linked.length > 3) add("linked", "3 EFA liées maximum.");
  f.linked.forEach((l, i) => {
    if (l.ref.trim().length > 117 || !REF_PATTERN.test(l.ref.trim())) {
      add(`linked.${i}.ref`, `EFA liée ${i + 1} : référence IDENTIFIANT_CODEPOSTAL_CSV_123456 (ou _IHM_) attendue.`);
    }
    const p = numberProblem(l.surface, { positive: true });
    if (p) add(`linked.${i}.surface`, `EFA liée ${i + 1}, surface : ${p}`);
  });
  return issues;
}

/** Deux EFA ne peuvent pas porter la même référence. */
export function duplicateReferences(forms: readonly (readonly [string, EfaForm])[]): Issue[] {
  const seen = new Set<string>();
  return forms.flatMap(([efaId, f]): Issue[] => {
    const ref = efaReference(f);
    const duplicate = ref !== "" && seen.has(ref);
    seen.add(ref);
    if (!duplicate) return [];
    return [{ level: "error", file: "both", efaId, field: f.exists ? "existingRef" : "number", message: `Référence ${ref} déjà utilisée par une autre EFA : changez le numéro d'ordre.` }];
  });
}

/** Une ligne par bâtiment (IUB) ; les EFA liées ne figurent que sur la première. */
export function efaRows(f: EfaForm): OperatRow[] {
  if (f.exists) return [];
  const vacant = isVacant(f);
  const id = (suffix: string, v: Identifier): OperatRow => ({
    [`Type_identifiant_${suffix}`]: v.type, [`Intitule_identifiant_autre_${suffix}`]: v.type === "AUTRE" ? v.label : "", [`Identifiant_${suffix}`]: v.id,
  });
  const common: Partial<Record<EfaColumn, string>> = {
    Reference_operat_EFA: efaReference(f), Qualite_assujettissement: f.quality, Cas_assujettissement: f.caseCode,
    Mois_debut_cadre_reporting: f.month.trim(), Jour_debut_cadre_reporting: f.day.trim().replace(/^0/, ""), Etablissement_sans_SIRET: f.noSiret ? "OUI" : "NON",
    ...id("etablissement", establishment(f)),
    ...id("proprietaire_1", f.owner1), Debut_propriete_proprietaire_1: f.owner1.since,
    ...(f.hasOwner2 ? { ...id("proprietaire_2", f.owner2), Debut_propriete_proprietaire_2: f.owner2.since } : {}),
    ...id("occupant", vacant ? NO_ID : f.occupant),
    Complement_nom_EFA: f.name, Vacance: vacant ? "OUI" : "NON", Denomination_EFA_occupant: f.noSiret ? f.denomination : "",
    ...(needsAddress(f) ? { Numero_voie_EFA: f.address.street, Code_postal_EFA: f.address.postcode, Commune_EFA: f.address.city, Complement_adresse_EFA: f.address.extra } : {}),
    ...(f.quality === "COPRO" ? id("syndicat", f.syndicate) : {}),
    ...(f.hasAgent ? id("prestataire_mandate", f.agent) : {}),
  };
  return f.iubs.map((b, i) => ({
    ...(common as OperatRow),
    Prefixe_iub: b.prefix, Section_iub: b.section, Numero_parcelle_iub: b.parcel, Denomination_iub: b.name, Numero_lot_iub: b.lot,
    ...Object.fromEntries((i === 0 ? f.linked.slice(0, 3) : []).flatMap((l, n) => [[`Ref_OPERAT_EFA_liee_${n + 1}`, l.ref], [`Surface_EFA_liee_${n + 1}`, formatOperatNumber(l.surface)]])),
  }));
}
