// Phase 08 — contrôle des identifiants OPERAT (SIREN, SIRET, RNA, REF_ETAT, AUTRE). PUR. Règles : spec EFA V6.0, colonnes 6 à 33.
import { normalizeText } from "./operat-format";
import type { Identifier, IdType, Structure } from "./project";

export type IdRole = "occupant" | "owner" | "syndicate" | "agent";
export const ID_TYPES: Record<IdRole, IdType[]> = {
  occupant: ["SIRET", "SIREN", "RNA", "REF_ETAT", "AUTRE"],
  owner: ["SIREN", "RNA", "REF_ETAT", "AUTRE"],
  syndicate: ["SIRET", "RNA", "REF_ETAT", "AUTRE"],
  agent: ["SIRET", "RNA", "REF_ETAT", "AUTRE"],
};
/** Intitulé d'un particulier quand le type est AUTRE ; l'identifiant est alors le courriel du compte OPERAT. */
export const PERSON = "PP";
const FORBIDDEN_LABELS = ["SIREN", "SIRET", "RNA", "REF_ETAT", "PERSONNE PHYSIQUE"];

/** Clé de contrôle (Luhn) d'un SIREN ou d'un SIRET ; les SIRET de La Poste suivent une autre règle. */
export function hasValidKey(digits: string): boolean {
  if (digits.startsWith("356000000")) return true;
  const sum = [...digits].reverse().reduce((s, c, i) => s + (i % 2 === 0 ? Number(c) : [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][Number(c)]), 0);
  return sum % 10 === 0;
}

const PATTERNS: Partial<Record<IdType, [RegExp, string]>> = {
  SIREN: [/^\d{9}$/, "un SIREN compte 9 chiffres."],
  SIRET: [/^\d{14}$/, "un SIRET compte 14 chiffres."],
  RNA: [/^W[A-Z0-9]{9}$/i, "un RNA s'écrit W suivi de 9 caractères."],
};
const STATE_OWNER = /^ETAT_[A-Z]{3}_[A-Z]{2,3}$/i;
const STATE_SITE = /^ETAT_[A-Z]{3}_[A-Z]{2,3}_\d{6}$/i;

export type IdProblem = { level: "error" | "warning"; field: "type" | "label" | "id"; message: string };

export function checkIdentifier(v: Identifier, role: IdRole): IdProblem[] {
  const out: IdProblem[] = [];
  const add = (field: IdProblem["field"], message: string, level: IdProblem["level"] = "error") => out.push({ level, field, message });
  if (!ID_TYPES[role].includes(v.type)) return [{ level: "error", field: "type", message: "choisissez un type d'identifiant." }];
  const id = v.id.trim(), label = v.label.trim();
  const person = v.type === "AUTRE" && normalizeText(label) === PERSON;
  const pattern = PATTERNS[v.type];
  if (id === "") add("id", "identifiant obligatoire.");
  else if (pattern && !pattern[0].test(id)) add("id", pattern[1]);
  else if ((v.type === "SIREN" || v.type === "SIRET") && !hasValidKey(id)) {
    add("id", `clé de contrôle fausse : vérifiez le ${v.type} (faute de frappe ?).`, "warning");
  } else if (v.type === "REF_ETAT" && !(role === "owner" ? STATE_OWNER : STATE_SITE).test(id)) {
    add("id", role === "owner" ? "format attendu : ETAT_XXX_XX." : "format attendu : ETAT_XXX_XX_123456.");
  } else if (v.type === "AUTRE" && (id.length > 100 || !(person ? /^[A-Z0-9_\-+%.@]+$/i : /^[A-Z0-9-]+$/i).test(id))) {
    add("id", person ? "courriel attendu (100 caractères maximum, lettres, chiffres et _ - + % . @)." : "100 caractères maximum : lettres sans accent, chiffres et tiret.");
  }
  if (v.type === "AUTRE") {
    if (label === "") add("label", "intitulé obligatoire quand le type est AUTRE (PP pour un particulier).");
    else if (!/^[A-Z0-9-]{1,100}$/i.test(label) || FORBIDDEN_LABELS.includes(normalizeText(label))) {
      add("label", "intitulé refusé (lettres sans accent, chiffres, tiret ; ni SIREN, SIRET, RNA, REF_ETAT).");
    } else if (role === "occupant" && person) add("label", "un occupant ne peut pas être un particulier (PP).");
  }
  return out;
}

export function structureProblem(s: Structure): string | null {
  const id = s.id.trim();
  if (id === "") return "Structure : renseignez son identifiant, il donne son nom aux fichiers.";
  if (s.type === "SIREN" && !/^\d{9}$/.test(id)) return "Structure : un SIREN compte 9 chiffres.";
  if (s.type === "RNA" && !/^W[A-Z0-9]{9}$/i.test(id)) return "Structure : un RNA s'écrit W suivi de 9 caractères.";
  if (s.type === "REF_ETAT" && !STATE_OWNER.test(id)) return "Structure : format attendu ETAT_XXX_XX.";
  // L'identifiant entre dans un nom de fichier : ni « / », ni « \ », ni espace.
  if (!/^[A-Z0-9_\-+%.@]{1,100}$/i.test(id)) return "Structure : 100 caractères maximum, sans espace ni accent.";
  return null;
}

/** L'identifiant appartient-il à la structure (nom du fichier) ? SIRET : ses 9 premiers chiffres sont le SIREN de la structure. */
export function belongsToStructure(v: Identifier, s: Structure): boolean {
  const id = v.id.trim().toUpperCase(), structure = s.id.trim().toUpperCase();
  return s.type === "SIREN" && v.type === "SIRET" ? id.slice(0, 9) === structure : id === structure;
}
