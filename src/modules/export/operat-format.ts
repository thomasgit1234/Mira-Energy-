// Phase 08 — format des fichiers d'import CSV d'OPERAT. PUR (serveur et navigateur) : testé dans operat-format.test.ts.
//
// ⚠️ C'est le SEUL fichier qui connaît les colonnes, leur ordre, l'encodage et le nom des fichiers. OPERAT rejette un fichier dont la
// structure diffère : ne rien réordonner, ne rien renommer. Si l'ADEME publie une nouvelle version, on ne change que ce fichier.
//
// Sources (data/referentiels/operat/spec/) : ADEME « Description CSV Import EFA » V6.0 (44 colonnes) et « Description Import CSV
// CONSOMMATIONS » V9.0 (173 colonnes). En-têtes : ceux des outils Excel ADEME (le format de sortie des outils fait foi, README du pack
// Mira). Trois intitulés diffèrent du document de description : voir HEADER_DIFFERENCES.

export const EFA_COLUMNS = [
  "Reference_operat_EFA", "Qualite_assujettissement", "Cas_assujettissement", "Mois_debut_cadre_reporting", "Jour_debut_cadre_reporting",
  "Etablissement_sans_SIRET", "Type_identifiant_etablissement", "Intitule_identifiant_autre_etablissement", "Identifiant_etablissement",
  "Type_identifiant_proprietaire_1", "Intitule_identifiant_autre_proprietaire_1", "Identifiant_proprietaire_1", "Debut_propriete_proprietaire_1",
  "Type_identifiant_proprietaire_2", "Intitule_identifiant_autre_proprietaire_2", "Identifiant_proprietaire_2", "Debut_propriete_proprietaire_2",
  "Type_identifiant_occupant", "Intitule_identifiant_autre_occupant", "Identifiant_occupant", "Complement_nom_EFA", "Vacance",
  "Denomination_EFA_occupant", "Numero_voie_EFA", "Code_postal_EFA", "Commune_EFA", "Complement_adresse_EFA",
  "Type_identifiant_syndicat", "Intitule_identifiant_autre_syndicat", "Identifiant_syndicat",
  "Type_identifiant_prestataire_mandate", "Intitule_identifiant_autre_prestataire_mandate", "Identifiant_prestataire_mandate",
  "Prefixe_iub", "Section_iub", "Numero_parcelle_iub", "Denomination_iub", "Numero_lot_iub",
  "Ref_OPERAT_EFA_liee_1", "Surface_EFA_liee_1", "Ref_OPERAT_EFA_liee_2", "Surface_EFA_liee_2", "Ref_OPERAT_EFA_liee_3", "Surface_EFA_liee_3",
] as const;
export type EfaColumn = (typeof EFA_COLUMNS)[number];

/** Les 17 énergies d'OPERAT, dans l'ordre des colonnes. `column` : suffixe des consommations ; `usage` : suffixe des parts par usage. */
export type OperatEnergy = { key: string; label: string; unit: string; column: string; usage: string };
const energy = (key: string, label: string, unit: string, column = key, usage = key): OperatEnergy => ({ key, label, unit, column, usage });
export const OPERAT_ENERGIES: readonly OperatEnergy[] = [
  energy("elec", "Électricité (hors bornes de recharge)", "kWh", "hors_IRVE_kWh", "elec_kWh"),
  energy("gaz_nat_reseaux_kWh", "Gaz naturel (réseau)", "kWh PCS"),
  energy("gaz_nat_liquefie_kg", "Gaz naturel liquéfié", "kg"),
  energy("gaz_propane_kg", "Propane", "kg"),
  energy("gaz_propane_m3", "Propane", "m³"),
  energy("gaz_butane_kg", "Butane", "kg"),
  energy("gaz_butane_m3", "Butane", "m³"),
  energy("fioul_domesti_litre", "Fioul domestique", "litres"),
  energy("charbon_agglo_briq_kg", "Charbon aggloméré et briquettes", "kg"),
  energy("houille_kg", "Houille", "kg"),
  energy("bois_plaq_industrie_kg", "Bois, plaquettes d'industrie", "kg"),
  energy("bois_plaq_forest_kg", "Bois, plaquettes forestières", "kg"),
  energy("bois_gran_briq_kg", "Bois, granulés ou briquettes", "kg"),
  energy("bois_buches_stere", "Bois, bûches", "stères"),
  energy("reseau_chaleur_kWh", "Réseau de chaleur", "kWh"),
  energy("reseau_froid_kWh", "Réseau de froid", "kWh"),
  energy("gazole_non_routier_litre", "Gazole non routier", "litres"),
];

/** Parts d'une énergie : trois façons de la consommer, puis deux usages (« dont »). */
export const ENERGY_PARTS = ["indi", "rep", "com", "ch", "rf"] as const;
export type EnergyPart = (typeof ENERGY_PARTS)[number];
export const PART_LABELS: Record<EnergyPart, string> = {
  indi: "Individuelle", rep: "Répartie", com: "Commune", ch: "dont chauffage", rf: "dont refroidissement",
};
const PART_PREFIX: Record<EnergyPart, string> = {
  indi: "Conso_indi_", rep: "Conso_rep_", com: "Conso_com_", ch: "Chauffage_conso_", rf: "Refroidissement_conso_",
};
export const isUsage = (p: EnergyPart) => p === "ch" || p === "rf";
export const energyColumn = (e: OperatEnergy, part: EnergyPart) => PART_PREFIX[part] + (isUsage(part) ? e.usage : e.column);

export const MAX_INDICATORS = 10;

export const CONSO_COLUMNS: readonly string[] = [
  "Ref_operat_efa", "Annee_declaree", "Date_debut_conso_reference", "Categorie_activite_principale", "Sous_categorie_activite",
  "Surface_plancher_m2", "Date_debut_activite", "Date_fin_activite", "Chauffage", "Refroidissement",
  "Logistique_de_froid", "Froid_commercial", "Conservation_doc_collections", // dépréciées : toujours vides
  "Vehi_elec_nb_bornes", "Vehi_elec_conso_avc_IRVE_kWh",
  ...(["indi", "rep", "com"] as const).flatMap((p) => OPERAT_ENERGIES.map((e) => energyColumn(e, p))),
  "Station_meteo_efa",
  ...(["ch", "rf"] as const).flatMap((p) => OPERAT_ENERGIES.map((e) => energyColumn(e, p))),
  "Froid_logist_hauteur_refroidie", // dépréciées : toujours vides, jusqu'à Conservation_doc_conso_*
  ...["Froid_logist_conso_", "Froid_com_conso_", "Conservation_doc_conso_"].flatMap((p) => OPERAT_ENERGIES.map((e) => p + e.usage)),
  ...Array.from({ length: MAX_INDICATORS }, (_, i) => [`Nom_indicateur_${i + 1}`, `Valeur_indicateur_${i + 1}`]).flat(),
];

/** Intitulés où le document de description (spec) et les outils Excel ADEME diffèrent ; on écrit celui des outils. */
export const HEADER_DIFFERENCES: Record<string, string> = {
  Qualite_assujetti: "Qualite_assujettissement",
  Conso_indi_fioul_domesti_Iitre: "Conso_indi_fioul_domesti_litre", // « I » majuscule au lieu de « l » dans la description
  "Conso_rep_ hors_IRVE_kWh": "Conso_rep_hors_IRVE_kWh", // espace parasite dans la description
};

/** Une ligne du fichier : seules les colonnes renseignées ; le reste est vide. */
export type OperatRow = Record<string, string>;

/** MAJUSCULES sans accent, comme les outils Excel ADEME (œ → OE, guillemets et apostrophes droits). */
export function normalizeText(v: string): string {
  return v.trim().replace(/œ/gi, "OE").replace(/æ/gi, "AE").replace(/[’‘]/g, "'").replace(/[«»“”]/g, '"')
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

export const csvCell = (v: string | undefined) => normalizeText((v ?? "").replace(/;/g, ",").replace(/[\r\n]+/g, " "));

/** Fichier complet : en-tête exact, une ligne par enregistrement, « ; », CRLF (y compris à la fin), sans BOM. */
export function toOperatCsv(columns: readonly string[], rows: readonly OperatRow[]): string {
  for (const r of rows) for (const k of Object.keys(r)) if (!columns.includes(k)) throw new Error(`Colonne OPERAT inconnue : ${k}`);
  return [columns.join(";"), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(";"))].map((l) => l + "\r\n").join("");
}

/** Cellules qui ne peuvent pas être écrites telles quelles (caractère hors ASCII ou guillemet) : le fichier serait mal lu. */
export function unwritableCells(rows: readonly OperatRow[]): { column: string; value: string }[] {
  return rows.flatMap((r) => Object.entries(r)
    .filter(([, v]) => !/^[\x20-\x7e]*$/.test(csvCell(v)) || csvCell(v).includes('"'))
    .map(([column, value]) => ({ column, value })));
}

// Nombres et dates ------------------------------------------------------------------------------------------------

export function parseOperatNumber(text: string): number {
  const t = text.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

/** Raison du refus d'un nombre (10 chiffres, 1 décimale, jamais négatif), ou null s'il est bon. */
export function numberProblem(text: string, o: { decimals?: 0 | 1; positive?: boolean } = {}): string | null {
  const decimals = o.decimals ?? 1;
  const t = text.replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(t)) return "un nombre positif est attendu (chiffres et virgule).";
  const [int, dec = ""] = t.split(".");
  if (int.replace(/^0+(?=\d)/, "").length > 10) return "10 chiffres maximum avant la virgule.";
  if (dec.replace(/0+$/, "").length > decimals) return decimals === 0 ? "un nombre entier est attendu." : "une seule décimale.";
  if (o.positive && Number(t) <= 0) return "la valeur doit être supérieure à 0.";
  return null;
}

/** « 1234.56 » → « 1234,6 » (une décimale, virgule). Vide ou illisible → vide. */
export function formatOperatNumber(text: string): string {
  const n = parseOperatNumber(text);
  return Number.isNaN(n) ? "" : (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, "").replace(".", ",");
}

export function isIsoDay(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

/** AAAA-MM-JJ → JJ/MM/AAAA ; vide si la date n'existe pas. */
export const formatOperatDate = (iso: string) => (isIsoDay(iso) ? iso.split("-").reverse().join("/") : "");

/** Premier jour d'une date de propriété (AAAA, MM/AAAA ou JJ/MM/AAAA) en AAAA-MM-JJ ; null si le format est refusé. */
export function ownershipStart(text: string): string | null {
  const m = /^(?:(?:(\d{1,2})\/)?(\d{1,2})\/)?(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]}-${(m[2] ?? "1").padStart(2, "0")}-${(m[1] ?? "1").padStart(2, "0")}`;
  return isIsoDay(iso) ? iso : null;
}

// Noms de fichiers ------------------------------------------------------------------------------------------------

/** Date du jour JJMMAAAA (heure locale). */
export const fileDay = (d: Date) => `${String(d.getDate()).padStart(2, "0")}${String(d.getMonth() + 1).padStart(2, "0")}${d.getFullYear()}`;
export const efaFileName = (structureId: string, d: Date) => `${structureId.trim().toUpperCase()}_EFA_${fileDay(d)}.csv`;
/** `year` : « 2023 » ou « REFERENCE » (doit être identique à la colonne Annee_declaree). */
export const consoFileName = (structureId: string, year: string, d: Date) => `${structureId.trim().toUpperCase()}_CONSOMMATIONS_${year}_${fileDay(d)}.csv`;
