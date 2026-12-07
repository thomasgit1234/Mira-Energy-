// Phase 08 — fichier CONSOMMATIONS : contrôles puis lignes du CSV. PUR : testé dans conso-file.test.ts. Règles : spec CONSOMMATIONS V9.0.
// Une ligne par sous-catégorie d'activité ; tout le reste (énergies, station, bornes) est RÉPÉTÉ à l'identique sur chaque ligne.
import { efaReference, reportingProblem } from "./efa-file";
import {
  ENERGY_PARTS, MAX_INDICATORS, OPERAT_ENERGIES, PART_LABELS, energyColumn, formatOperatDate, formatOperatNumber, isIsoDay, isUsage, numberProblem,
  ownershipStart, parseOperatNumber, type EnergyPart, type OperatRow,
} from "./operat-format";
import {
  FIRST_ANNUAL_YEAR, REFERENCE, emptyActivity, emptyDeclaration, type ContextActivity, type ContextEfa, type DeclaredYear, type EfaForm, type Issue,
  type Station, type YesNo,
} from "./project";
import { TO_OPERAT, annualPeriod, quantitiesFor, yearFrom, type Period, type Quantity } from "./quantities";
import type { EnergyType } from "@/lib/domain";

/** RG 3.1 : début de l'année de référence. */
export const REFERENCE_START = { min: "2010-01-01", max: "2019-01-01" } as const;
const SUPPLIES = ["indi", "rep", "com"] as const;
const ENERGY_NAMES: Record<string, string> = { ELECTRICITY: "Électricité", GAS: "Gaz naturel", PROPANE: "Propane" };

export type ResolvedActivity = ContextActivity & { surface: string; from: string; to: string; heating: YesNo; cooling: YesNo; values: Record<string, string> };
export type ResolvedEnergy = {
  key: string;
  label: string;
  unit: string;
  parts: Record<EnergyPart, string>;
  /** Calcul de Mira ; null si l'énergie est saisie à la main. */
  computed: Quantity | null;
  /** L'utilisateur a saisi au moins une quantité : le calcul de Mira n'est plus utilisé. */
  overridden: boolean;
  /** Chauffage / refroidissement préremplis depuis la répartition par usage (D29) : origine affichée, sinon null. */
  usageFrom: string | null;
};
export type ResolvedDeclaration = {
  referenceStart: string;
  period: Period | null;
  energies: ResolvedEnergy[];
  activities: ResolvedActivity[];
  unknownEnergies: string[];
  wholeMonths: boolean;
  chargers: string;
  chargersKwh: string;
};

function periodOf(year: DeclaredYear, referenceStart: string, f: EfaForm): Period | null {
  if (year === REFERENCE) return isIsoDay(referenceStart) ? yearFrom(referenceStart) : null;
  if (!/^\d{4}$/.test(year) || reportingProblem(f)) return null;
  return annualPeriod(Number(year), Number(f.month), Number(f.day));
}

/** Saisie + données de Mira → déclaration complète. */
export function resolveDeclaration(efa: ContextEfa, f: EfaForm, year: DeclaredYear): ResolvedDeclaration {
  const form = f.declarations[year] ?? emptyDeclaration();
  const referenceStart = form.referenceStart ?? (efa.referenceYear === null ? "" : `${efa.referenceYear}-01-01`);
  const period = periodOf(year, referenceStart, f);
  const result = period ? quantitiesFor(efa.consumptions, period) : { quantities: [], unknownEnergies: [], wholeMonths: true };
  const listed = OPERAT_ENERGIES.filter((e) => form.energies[e.key] !== undefined || result.quantities.some((q) => q.key === e.key));
  return {
    referenceStart, period, unknownEnergies: result.unknownEnergies, wholeMonths: result.wholeMonths, chargers: form.chargers, chargersKwh: form.chargersKwh,
    energies: listed.map((e) => {
      const computed = result.quantities.find((q) => q.key === e.key) ?? null;
      const typed = form.energies[e.key] ?? {};
      const overridden = SUPPLIES.some((p) => typed[p] !== undefined);
      const usage = computed && !overridden ? usagePrefill(computed, efa.usageShares[computed.energyType]) : null;
      const parts = Object.fromEntries(ENERGY_PARTS.map((p) => [
        p, typed[p] ?? (p === "indi" && !overridden ? computed?.value ?? "" : (usage?.[p as "ch" | "rf"] ?? "")),
      ])) as Record<EnergyPart, string>;
      const usageFrom = usage && ((typed.ch === undefined && usage.ch !== "") || (typed.rf === undefined && usage.rf !== "")) ? usage.label : null;
      return { key: e.key, label: e.label, unit: e.unit, parts, computed, overridden, usageFrom };
    }),
    activities: efa.activities.map((a) => {
      const t = form.activities[a.subCode] ?? emptyActivity();
      return {
        ...a, surface: t.surface ?? formatOperatNumber(String(a.surfaceM2)), from: t.from ?? period?.start ?? "", to: t.to ?? period?.end ?? "",
        // Non éligible : NON. Éligible : à l'utilisateur de répondre (jamais deviné).
        heating: a.heatable ? t.heating : "NON", cooling: a.coolable ? t.cooling : "NON", values: t.indicators,
      };
    }),
  };
}

/**
 * Chauffage et refroidissement d'une énergie = quantité calculée par Mira × part de la répartition par usage (D29),
 * dans l'unité OPERAT. Une part nulle reste vide (champ facultatif). null sans répartition saisie : rien n'est deviné.
 */
export function usagePrefill(q: Quantity, shares: ContextEfa["usageShares"][string]): { ch: string; rf: string; label: string } | null {
  if (!shares || !Object.hasOwn(TO_OPERAT, q.energyType)) return null;
  const amount = q.kwh / TO_OPERAT[q.energyType as EnergyType].divideBy;
  const part = (share: number) => (share > 0 ? formatOperatNumber((amount * share).toFixed(6)) : "");
  return { ch: part(shares.heating), rf: part(shares.cooling), label: shares.label };
}

/** Catégorie principale : celle de l'activité la plus grande. */
export function mainCategory(activities: readonly ResolvedActivity[]): string {
  const size = (a: ResolvedActivity) => parseOperatNumber(a.surface) || 0;
  return activities.reduce<ResolvedActivity | null>((best, a) => (best === null || size(a) > size(best) ? a : best), null)?.categoryCode ?? "";
}

/** `today` : AAAA-MM-JJ. */
export function checkDeclaration(efa: ContextEfa, f: EfaForm, year: DeclaredYear, stations: readonly Station[], today: string): Issue[] {
  const issues: Issue[] = [];
  const add = (field: string, message: string, level: Issue["level"] = "error") => issues.push({ level, file: "conso", efaId: efa.id, field, message });
  const d = resolveDeclaration(efa, f, year);
  const fr = formatOperatDate;

  if (efaReference(f) === "") add("ref", "La référence de l'EFA est incomplète (occupant, code postal, numéro d'ordre).");
  if (year === REFERENCE) {
    if (!isIsoDay(d.referenceStart)) add("referenceStart", "Date de début de l'année de référence obligatoire (choisissez l'année dans « Année de référence »).");
    else if (d.referenceStart < REFERENCE_START.min || d.referenceStart > REFERENCE_START.max) add("referenceStart", "Année de référence : début entre le 01/01/2010 et le 01/01/2019.");
  } else if (!/^\d{4}$/.test(year) || Number(year) < FIRST_ANNUAL_YEAR) {
    add("year", "Les déclarations annuelles commencent en 2020 ; pour 2010 à 2019, choisissez l'année de référence.");
  }
  if (d.period && d.period.end >= today) add("year", `Période non terminée (fin le ${fr(d.period.end)}) : déclarez une année complète.`);
  if (!f.exists && f.linked.length > 0 && [REFERENCE, "2020", "2021"].includes(year)) {
    add("year", "EFA liée à d'autres EFA : OPERAT refuse 2020, 2021 et l'année de référence.");
  }
  if (f.station === "") add("station", "Station météo obligatoire.");
  else if (!stations.some((s) => s.code === f.station)) add("station", `Station ${f.station} absente du référentiel OPERAT.`);
  else if (f.station === "81192005") add("station", "Cette station a été renumérotée 34107006 le 16 avril 2026.", "warning");

  // Énergies
  for (const t of d.unknownEnergies) add("energies", `Énergie « ${t} » enregistrée dans Mira sans équivalent OPERAT connu.`);
  let any = false;
  for (const e of d.energies) {
    const name = `${e.label} (${e.unit})`, field = `energies.${e.key}`;
    const filled = SUPPLIES.some((p) => e.parts[p].trim() !== "");
    any ||= filled;
    for (const p of ENERGY_PARTS) {
      const problem = e.parts[p].trim() === "" ? null : numberProblem(e.parts[p]);
      if (problem) add(`${field}.${p}`, `${name}, ${PART_LABELS[p].toLowerCase()} : ${problem}`);
    }
    const sum = (parts: readonly EnergyPart[]) => parts.reduce((s, p) => s + (parseOperatNumber(e.parts[p]) || 0), 0);
    if (!filled && ENERGY_PARTS.some((p) => isUsage(p) && e.parts[p].trim() !== "")) {
      add(`${field}.ch`, `${name} : pas de consommation saisie, les parts chauffage et refroidissement sont refusées.`);
    } else if (sum(["ch", "rf"]) > sum(SUPPLIES) + 1e-9) add(`${field}.ch`, `${name} : chauffage + refroidissement dépassent la consommation.`);
    if (!e.computed) continue;
    const q = e.computed;
    if (e.overridden) {
      add(`${field}.indi`, `${name} : quantité saisie à la main (calcul de Mira : ${q.value}).`, "warning");
      continue;
    }
    if (q.missingMonths.length > 0) {
      add(`${field}.indi`, `${name} : ${12 - q.missingMonths.length} mois sur 12 dans Mira (manque ${q.missingMonths.join(", ")}). Complétez la collecte, ou saisissez la quantité de l'année.`);
    }
    if (!d.wholeMonths) add(`${field}.indi`, `${name} : la période ne commence pas un 1er du mois, or Mira compte par mois entiers. Saisissez la quantité.`);
    if (q.unvalidatedMonths > 0) add(`${field}.indi`, `${name} : ${q.unvalidatedMonths} mois non validés, à vérifier avant l'envoi.`, "warning");
    if (q.spreadOutsideYear) add(`${field}.indi`, `${name} : total annuel réparti par jour, or la période n'est pas l'année civile (valeur approchée).`, "warning");
  }
  // Une énergie connue de Mira mais absente de la période n'est pas déclarée : le dire.
  for (const t of [...new Set(efa.consumptions.map((c) => c.energyType))].sort()) {
    if (d.period && !d.energies.some((e) => e.computed?.energyType === t) && !d.unknownEnergies.includes(t)) {
      add("energies", `${ENERGY_NAMES[t] ?? t} : présent dans Mira d'autres années, aucune donnée sur la période. Vérifiez que cette énergie n'était pas utilisée.`, "warning");
    }
  }
  if (!any) add("energies", "Aucune consommation à déclarer pour cette période.");
  for (const [field, text, decimals] of [["chargers", d.chargers, 0], ["chargersKwh", d.chargersKwh, 1]] as const) {
    const problem = text.trim() === "" ? null : numberProblem(text, { decimals });
    if (problem) add(field, `Bornes de recharge : ${problem}`);
  }
  if ((parseOperatNumber(d.chargersKwh) || 0) > 0 && d.energies.some((e) => e.key === "elec" && e.computed && !e.overridden)) {
    add("chargersKwh", "L'électricité se déclare HORS bornes de recharge : retirez leur consommation si elles sont sur le même compteur.", "warning");
  }

  // Activités
  if (d.activities.length === 0) add("activities", "Aucune surface par activité : renseignez la page « Surfaces ».");
  if (d.activities.length > 1 && d.activities.some((a) => a.isDefault)) add("activities", "Une sous-catégorie « valeur par défaut » doit être la seule activité de l'EFA.");
  for (const a of d.activities) {
    const k = `activities.${a.subCode}`, name = a.known ? a.subLabel : a.subCode;
    if (!a.known) add(k, `${name} : sous-catégorie absente du référentiel OPERAT.`);
    const surface = numberProblem(a.surface, { positive: true });
    if (surface) add(`${k}.surface`, `${name}, surface : ${surface}`);
    for (const [field, day, label] of [["from", a.from, "début"], ["to", a.to, "fin"]] as const) {
      if (!isIsoDay(day)) add(`${k}.${field}`, `${name} : date de ${label} d'activité obligatoire.`);
      else if (d.period && (day < d.period.start || day > d.period.end)) {
        add(`${k}.${field}`, `${name} : date de ${label} hors de la période (${fr(d.period.start)} au ${fr(d.period.end)}).`);
      }
    }
    if (isIsoDay(a.from) && isIsoDay(a.to) && a.from > a.to) add(`${k}.to`, `${name} : la fin d'activité doit suivre le début.`);
    if (a.heating === "") add(`${k}.heating`, `${name} : indiquez si le local est chauffé (OUI ou NON).`);
    if (a.cooling === "") add(`${k}.cooling`, `${name} : indiquez si le local est refroidi (OUI ou NON).`);
    const filled = Object.entries(a.values).filter(([, v]) => v.trim() !== "");
    if (filled.length > MAX_INDICATORS) add(k, `${name} : ${MAX_INDICATORS} indicateurs maximum.`);
    for (const [code, v] of filled) {
      const problem = a.indicators.some((x) => x.code === code) ? numberProblem(v) : "indicateur non prévu pour cette sous-catégorie.";
      if (problem) add(`${k}.ind.${code}`, `${name}, ${code} : ${problem}`);
    }
  }
  if (!f.exists && f.quality === "PROP" && d.period) {
    const since = ownershipStart(f.owner1.since);
    if (since !== null && since > d.period.end) add("owner1.since", "Le propriétaire ne l'était pas encore pendant la période déclarée : OPERAT refusera la déclaration.");
  }
  return issues;
}

export function declarationRows(efa: ContextEfa, f: EfaForm, year: DeclaredYear): OperatRow[] {
  const d = resolveDeclaration(efa, f, year);
  const common: OperatRow = {
    Ref_operat_efa: efaReference(f), Annee_declaree: year, Date_debut_conso_reference: year === REFERENCE ? formatOperatDate(d.referenceStart) : "",
    Vehi_elec_nb_bornes: formatOperatNumber(d.chargers), Vehi_elec_conso_avc_IRVE_kWh: formatOperatNumber(d.chargersKwh), Station_meteo_efa: f.station,
  };
  for (const e of OPERAT_ENERGIES) {
    const r = d.energies.find((x) => x.key === e.key);
    if (r) for (const p of ENERGY_PARTS) common[energyColumn(e, p)] = formatOperatNumber(r.parts[p]);
  }
  const category = mainCategory(d.activities);
  return d.activities.map((a) => ({
    ...common,
    Categorie_activite_principale: category, Sous_categorie_activite: a.subCode, Surface_plancher_m2: formatOperatNumber(a.surface),
    Date_debut_activite: formatOperatDate(a.from), Date_fin_activite: formatOperatDate(a.to), Chauffage: a.heating, Refroidissement: a.cooling,
    ...Object.fromEntries(a.indicators.filter((x) => (a.values[x.code] ?? "").trim() !== "").slice(0, MAX_INDICATORS)
      .flatMap((x, i) => [[`Nom_indicateur_${i + 1}`, x.code], [`Valeur_indicateur_${i + 1}`, formatOperatNumber(a.values[x.code])]])),
  }));
}
