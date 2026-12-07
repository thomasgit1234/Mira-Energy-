import { describe, expect, it } from "vitest";
import { checkDeclaration, declarationRows } from "./conso-file";
import { buildOperatFiles } from "./files";
import { CONSO_COLUMNS, EFA_COLUMNS } from "./operat-format";
import { REFERENCE, declarableYears, initialProject, restoreProject, suggestedYear, type DeclarationForm, type EfaForm, type ExportContext } from "./project";
import { annualPeriod, quantitiesFor, yearFrom } from "./quantities";
import { SIRET, activity, consumption, context, filledProject, months } from "./test-data";

const TODAY = "2026-12-01";
const NOW = new Date(2026, 11, 1);

function check(ctx: ExportContext, o: Partial<DeclarationForm> = {}, year = "2023", form: Partial<EfaForm> = {}) {
  const p = filledProject(ctx, year);
  Object.assign(p.efas.e1.declarations[year], o);
  Object.assign(p.efas.e1, form);
  const issues = checkDeclaration(ctx.efas[0], p.efas.e1, year, ctx.stations, TODAY);
  const fields = (level: string) => issues.filter((i) => i.level === level).map((i) => i.field);
  return { errors: fields("error"), warnings: fields("warning"), rows: declarationRows(ctx.efas[0], p.efas.e1, year) };
}

describe("périodes et quantités", () => {
  it("cadre de janvier à juillet : année N ; d'août à décembre : commence en N−1", () => {
    expect(annualPeriod(2023, 1, 1)).toEqual({ start: "2023-01-01", end: "2023-12-31" });
    expect(annualPeriod(2021, 4, 1)).toEqual({ start: "2021-04-01", end: "2022-03-31" });
    expect(annualPeriod(2021, 10, 1)).toEqual({ start: "2020-10-01", end: "2021-09-30" });
    expect(yearFrom("2015-03-01")).toEqual({ start: "2015-03-01", end: "2016-02-29" });
  });
  it("unités d'achat : électricité et gaz en kWh facturés (pas de 0,90), propane en kg (÷ 12,66)", () => {
    const { quantities } = quantitiesFor(
      [consumption(2023, "ELECTRICITY", 100), consumption(2023, "GAS", 100.04), consumption(2023, "PROPANE", 1266)], annualPeriod(2023, 1, 1));
    expect(quantities.map((q) => [q.key, q.value])).toEqual([["elec", "1200"], ["gaz_nat_reseaux_kWh", "1200,5"], ["gaz_propane_kg", "1200"]]);
  });
  it("cadre décalé : mois pris sur deux années civiles ; mois manquants et énergie inconnue signalés", () => {
    const r = quantitiesFor([
      consumption(2022, "ELECTRICITY", 10, { annualSpread: true }), consumption(2023, "ELECTRICITY", 1, { months: months(1, 8) }), consumption(2023, "FIOUL", 5),
    ], annualPeriod(2023, 10, 1));
    expect(r.quantities).toMatchObject([{ kwh: 38, missingMonths: ["09/2023"], spreadOutsideYear: true }]);
    expect(r.unknownEnergies).toEqual(["FIOUL"]);
  });
});

describe("déclaration annuelle", () => {
  it("cas nominal", () => {
    const r = check(context());
    expect([r.errors, r.warnings]).toEqual([[], []]);
    expect(r.rows).toEqual([expect.objectContaining({
      Ref_operat_efa: `${SIRET}_02000_CSV_000001`, Annee_declaree: "2023", Date_debut_conso_reference: "", Categorie_activite_principale: "CAP18",
      Sous_categorie_activite: "SCAP1803", Surface_plancher_m2: "1200", Date_debut_activite: "01/01/2023", Date_fin_activite: "31/12/2023",
      Chauffage: "OUI", Refroidissement: "NON", Conso_indi_hors_IRVE_kWh: "1200", Station_meteo_efa: "02320001",
    })]);
  });
  it("plusieurs activités : une ligne chacune, énergies et station répétées, catégorie principale = la plus grande", () => {
    const r = check(context({ activities: [activity(), activity({ subCode: "SCAP0401", categoryCode: "CAP04", surfaceM2: 1500, indicators: [] })] }));
    expect(r.rows.map((x) => [x.Sous_categorie_activite, x.Categorie_activite_principale, x.Conso_indi_hors_IRVE_kWh, x.Station_meteo_efa]))
      .toEqual([["SCAP1803", "CAP04", "1200", "02320001"], ["SCAP0401", "CAP04", "1200", "02320001"]]);
  });
  it("mois manquants : bloquant, sauf quantité saisie ; mois non validés : avertissement", () => {
    const ctx = context({ consumptions: [consumption(2023, "ELECTRICITY", 100, { months: months(100, 11, false) })] });
    expect(check(ctx)).toMatchObject({ errors: ["energies.elec.indi"], warnings: ["energies.elec.indi"] });
    const typed = check(ctx, { energies: { elec: { indi: "1300,5" } } });
    expect(typed.errors).toEqual([]);
    expect(typed.rows[0].Conso_indi_hors_IRVE_kWh).toBe("1300,5");
  });
  it("quantité déplacée en « commune » : jamais comptée deux fois", () => {
    const [row] = check(context(), { energies: { elec: { com: "1200" } } }).rows;
    expect([row.Conso_indi_hors_IRVE_kWh, row.Conso_com_hors_IRVE_kWh]).toEqual(["", "1200"]);
  });
  it("répartition par usage (D29) : chauffage et refroidissement préremplis = quantité × part, en unité OPERAT", () => {
    const usageShares = { ELECTRICITY: { heating: 0.3, cooling: 0.1, label: "audit énergétique 2024" } };
    const r = check(context({ usageShares }));
    expect(r.errors).toEqual([]);
    expect([r.rows[0].Chauffage_conso_elec_kWh, r.rows[0].Refroidissement_conso_elec_kWh]).toEqual(["360", "120"]);
    // Propane : stocké en kWh PCI, déclaré en kg (÷ 12,66) ; une part nulle reste vide.
    const propane = check(context({
      consumptions: [consumption(2023, "PROPANE", 1266)], usageShares: { PROPANE: { heating: 1, cooling: 0, label: "estimation" } },
    }));
    expect([propane.rows[0].Chauffage_conso_gaz_propane_kg, propane.rows[0].Refroidissement_conso_gaz_propane_kg]).toEqual(["1200", ""]);
  });
  it("répartition par usage : une saisie à la main l'emporte ; sans répartition, rien n'est prérempli", () => {
    const usageShares = { ELECTRICITY: { heating: 0.3, cooling: 0.1, label: "audit" } };
    expect(check(context({ usageShares }), { energies: { elec: { ch: "500" } } }).rows[0].Chauffage_conso_elec_kWh).toBe("500");
    expect(check(context({ usageShares }), { energies: { elec: { indi: "1000" } } }).rows[0].Chauffage_conso_elec_kWh).toBe("");
    expect(check(context()).rows[0].Chauffage_conso_elec_kWh).toBe("");
  });
  it("parts chauffage : jamais au-delà de la consommation, jamais sans consommation", () => {
    expect(check(context(), { energies: { elec: { ch: "800", rf: "400" } } }).errors).toEqual([]);
    expect(check(context(), { energies: { elec: { ch: "800", rf: "401" } } }).errors).toEqual(["energies.elec.ch"]);
    expect(check(context(), { energies: { fioul_domesti_litre: { ch: "10" } } }).errors).toEqual(["energies.fioul_domesti_litre.ch"]);
  });
  it("chauffage et refroidissement : NON si non éligible, réponse exigée sinon", () => {
    expect(check(context({ activities: [activity({ heatable: false })] })).rows[0].Chauffage).toBe("NON");
    expect(check(context(), { activities: {} }).errors).toEqual(["activities.SCAP1803.heating", "activities.SCAP1803.cooling"]);
  });
  it("indicateurs : seulement ceux de la sous-catégorie", () => {
    const a = (indicators: Record<string, string>) => ({ activities: { SCAP1803: { heating: "OUI" as const, cooling: "NON" as const, indicators } } });
    expect(check(context(), a({ NB_H_OUVREES: "4380" })).rows[0]).toMatchObject({ Nom_indicateur_1: "NB_H_OUVREES", Valeur_indicateur_1: "4380" });
    expect(check(context(), a({ INCONNU: "1" })).errors).toEqual(["activities.SCAP1803.ind.INCONNU"]);
  });
  it("autres refus : année, station, surface absente, dates hors période, valeur par défaut combinée, jour différent du 1er", () => {
    expect(check(context(), {}, "2019").errors).toContain("year");
    expect(check(context(), {}, "2026").errors).toContain("year");
    expect(check(context(), {}, "2023", { station: "99999999" }).errors).toEqual(["station"]);
    expect(check(context({ activities: [] })).errors).toEqual(["activities"]);
    expect(check(context(), { activities: { SCAP1803: { heating: "NON", cooling: "NON", indicators: {}, from: "2022-12-31" } } }).errors)
      .toEqual(["activities.SCAP1803.from"]);
    expect(check(context({ activities: [activity(), activity({ subCode: "S2", isDefault: true })] })).errors).toEqual(["activities"]);
    const twoYears = context({ consumptions: [consumption(2023, "ELECTRICITY", 1), consumption(2024, "ELECTRICITY", 1)] });
    expect(check(twoYears, {}, "2023", { day: "15" }).errors).toEqual(["energies.elec.indi"]);
    expect(check(context({ consumptions: [] })).errors).toEqual(["energies"]);
  });
  it("énergie absente cette année : avertissement", () => {
    expect(check(context({ consumptions: [consumption(2023, "ELECTRICITY", 1), consumption(2016, "GAS", 1)] }))).toMatchObject({ errors: [], warnings: ["energies"] });
  });
});

describe("année de référence", () => {
  it("REFERENCE, date de début au 1er janvier de l'année choisie, consommation de cette année", () => {
    const r = check(context(), {}, REFERENCE);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({
      Annee_declaree: "REFERENCE", Date_debut_conso_reference: "01/01/2015", Conso_indi_hors_IRVE_kWh: "2400", Date_fin_activite: "31/12/2015",
    });
  });
  it("hors 01/01/2010 – 01/01/2019, non choisie, ou EFA liée : refusé", () => {
    expect(check(context(), { referenceStart: "2019-01-02" }, REFERENCE).errors).toContain("referenceStart");
    expect(check(context({ referenceYear: null }), {}, REFERENCE).errors).toContain("referenceStart");
    expect(check(context(), {}, REFERENCE, { linked: [{ ref: `${SIRET}_02000_CSV_000009`, surface: "1" }] }).errors).toContain("year");
  });
});

describe("fichiers complets", () => {
  it("prêts quand tout est rempli : bon nom, bon nombre de colonnes sur chaque ligne, ASCII", () => {
    const ctx = context(), { efa, conso } = buildOperatFiles(ctx, filledProject(ctx), NOW);
    expect([efa.ready, conso.ready, efa.name, conso.name])
      .toEqual([true, true, "123456782_EFA_01122026.csv", "123456782_CONSOMMATIONS_2023_01122026.csv"]);
    for (const [f, columns] of [[efa, EFA_COLUMNS], [conso, CONSO_COLUMNS]] as const) {
      const lines = f.text.split("\r\n");
      expect(lines.pop()).toBe("");
      expect(lines.map((l) => l.split(";").length)).toEqual([columns.length, columns.length]);
      expect(f.text).toMatch(/^[\x20-\x7e\r\n]*$/);
    }
  });
  it("rien de rempli, ou aucune EFA choisie : les deux fichiers sont bloqués", () => {
    const ctx = context();
    expect(buildOperatFiles(ctx, initialProject(ctx), NOW)).toMatchObject({ efa: { ready: false }, conso: { ready: false } });
    const none = filledProject(ctx);
    none.efas.e1.included = false;
    expect(buildOperatFiles(ctx, none, NOW)).toMatchObject({ efa: { ready: false, rows: [] }, conso: { ready: false, rows: [] } });
  });
});

describe("saisie gardée dans le navigateur", () => {
  it("années proposées", () => {
    const ctx = context({ consumptions: [
      consumption(2024, "ELECTRICITY", 1, { months: months(1, 3) }), consumption(2023, "ELECTRICITY", 1), consumption(2015, "GAS", 1),
    ] });
    expect(declarableYears(ctx.efas)).toEqual(["2024", "2023", REFERENCE]);
    expect(suggestedYear(ctx)).toBe("2023");
  });
  it("relue à l'identique ; abîmée ou d'une autre EFA : ignorée", () => {
    const ctx = context(), p = filledProject(ctx);
    p.efas.e1.declarations["2023"].energies = { elec: { com: "5" } };
    expect(restoreProject(ctx, JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(restoreProject(ctx, { efas: { e1: { iubs: "x", month: 3, owner1: null, declarations: { 2023: [] } } } }).efas.e1).toMatchObject({ month: "1", owner1: { id: "" } });
    expect(restoreProject(ctx, "x")).toEqual(initialProject(ctx));
    expect(Object.keys(restoreProject(ctx, { efas: { autre: p.efas.e1 } }).efas)).toEqual(["e1"]);
  });
});
