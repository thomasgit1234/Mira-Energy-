import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import { buildGasPeriods, spreadPeriods } from "./gas-consumption";
import { isGasInvoice, parseGasInvoices, resolveDay, type GasInvoice, type GasLine } from "./gas-invoice";
import { readPdfPages } from "./invoice-pdf";

// Factures INVENTÉES (valeurs fictives) : seuls les libellés imprimés reproduisent la mise en page. Aucune donnée client ici.
const cover = (over: Partial<{ head: string[]; base: string; totals: string[] }> = {}) => [
  ...(over.head ?? ["facture n° 12345 du 10 mai 2011 (Prévoyez le delai"]), "lieu de consommation",
  over.base ?? "Cette facture est basée sur le relevé de vos consommations.", "Profil et CAR : P12 000 000 010 000",
  ...(over.totals ?? ["total HTVA 1 100,00 €", "TVA à 5,5 % calculée sur 100,00 € 5,50 €", "Total TVA (TVA payée sur les débits) 200,00 €", "total TTC 1 300,00 €"]),
  "Gaz naturel : 0800 00 00 00", "GDF SUEZ - S.A.",
];
const detail = (lines: string[]) => ["votre facture en détail", "compteur index index en m3 conversion en kWh/Qté HT en euros en euros TVA", ...lines];
const SUB = ["- du 01/11/10 au 31/03/11 800 0,05000 40,00 19,6%", "Estimation facturée du 01/11/10 au 04/01/11 -20,00 19,6%", "TICGN* du 01/11/10 au 30/04/11 1200 0,00119 1,43 19,6%"];
const read = (pages: string[][]) => parseGasInvoices(pages, "fictif.pdf")[0];

describe("facture de gaz (fictive)", () => {
  it("relevé : une seule ligne principale, les sous-lignes et la TICGN ne sont pas comptées", () => {
    const i = read([cover(), detail(["Consommation du 01/11/10 au 30/04/11 411 1000 1100 100 12,00 1200", ...SUB])]);
    expect(i).toMatchObject({ kind: "RELEVE", base: "RELEVE", number: "12345", date: "2011-05-10", profile: "P12 000 000 010 000", totalHt: 1100, totalVat: 200, totalTtc: 1300, issues: [] });
    expect(i.lines).toEqual([{
      label: "Consommation", printedFrom: "01/11/10", printedTo: "30/04/11", from: "2010-11-01", to: "2011-04-30", meter: "411",
      oldIndex: 1000, newIndex: 1100, m3: 100, coefficient: 12, kwh: 1200,
    }]);
  });
  it("estimation : m³ vides, « ** », kWh et prix sur la même ligne, écart d'arrondi admis", () => {
    const i = read([cover({ base: "Cette facture est basée sur une estimation de vos consommations." }), detail(["Estimation du 05/01 au 04/03 ** 411 1000 1101 12,00 1207 0,03660 44,00 19,6%"])]);
    expect(i).toMatchObject({ kind: "ESTIMATION", issues: [] });
    expect(i.lines[0]).toMatchObject({ m3: null, kwh: 1207, from: "2011-01-05", to: "2011-03-04", printedFrom: "05/01" });
  });
  it("format ENGIE : deux lignes de relevé, numéro sur sa ligne, total à la ligne suivante, solde en faveur du client ignoré", () => {
    const i = read([
      cover({ head: ["Votre facture récapitulative du 13 mai 2011", "N° 500"], totals: ["MONTANT TTC en votre faveur -9,00 €", "total HTVA", "-10,00 €", "Total TVA (TVA payée sur les débits) -2,00 €", "total TTC -12,00 €"] }),
      detail(["Consommation du 01/09/10 au 10/11/10 411 100 200 100 12,00 1200", "Consommation du 11/11/10 au 11/05/11 411 200 300 100 12,10 1210", "- Consommation TQ1 du 01/09/10 au 11/05/11 2410 0,04000 96,40 20,0%"]),
    ]);
    expect(i).toMatchObject({ number: "500", date: "2011-05-13", totalHt: -10, totalVat: -2, totalTtc: -12, issues: [] });
    expect(i.lines.map((l) => l.kwh)).toEqual([1200, 1210]);
  });
  it("régularisation (kWh négatifs) et mise en service sans consommation", () => {
    const c = read([cover(), detail(["Consommation TQ1 du 01/03/11 au 31/03/11 411 100 110 10 12,00 50 0,04 -3,00 20,0%", "Consommation du 01/03/11 au 04/05/11 411 100 140 -30 12,00 -360"])]);
    expect(c).toMatchObject({ kind: "REGULARISATION", issues: [] });
    expect(c.lines.map((l) => [l.label, l.m3, l.kwh])).toEqual([["Consommation TQ1", 10, 50], ["Consommation", -30, -360]]);
    expect(read([cover({ base: "" }), detail(["Relève à la mise en service le 05/09/2011 411 45"])])).toMatchObject({ kind: "MISE_EN_SERVICE", lines: [], base: null, issues: [] });
  });
  it("recoupements : kWh, index et totaux faux sont signalés ; aucune ligne = signalé", () => {
    expect(read([cover(), detail(["Consommation du 01/11/10 au 30/04/11 411 1000 1100 100 12,00 1300"])]).issues).toEqual([expect.stringContaining("coefficient")]);
    expect(read([cover(), detail(["Consommation du 01/11/10 au 30/04/11 411 1000 1150 100 12,00 1200"])]).issues).toEqual([expect.stringContaining("Index et m³")]);
    expect(read([cover({ totals: ["total HTVA 10,00 €", "Total TVA (TVA payée sur les débits) 2,00 €", "total TTC 13,00 €"] }), detail(["Consommation du 01/11/10 au 30/04/11 411 1 2 1 12,00 12"])]).issues).toEqual([expect.stringContaining("TTC")]);
    expect(read([cover(), detail([])])).toMatchObject({ kind: "AUTRE", issues: [expect.stringContaining("Aucune ligne")] });
    expect(read([cover(), detail(["Consommation du 01/11/10 au 30/04/11 411 1000 1100 ?? 12,00 1200"])]).issues.join()).toContain("non lue");
    expect(read([cover(), detail(["Consommation du 31/02/11 au 30/04/11 411 1 2 1 12,00 12"])]).issues.join()).toContain("Période illisible");
  });
  it("plusieurs factures dans un fichier ; un autre document n'est pas une facture de gaz", () => {
    const one = [cover(), detail(["Consommation du 01/11/10 au 30/04/11 411 1 2 1 12,00 12"])];
    expect(parseGasInvoices([...one, ["page 3"], ...one], "f").map((i) => i.page)).toEqual([1, 4]);
    expect(isGasInvoice(one)).toBe(true);
    expect(isGasInvoice([["BUTAGAZ", "PROPANE GAZ EN CITERNE"]])).toBe(false);
  });
  it("année absente : déduite de la date de facture, y compris au passage de l'an", () => {
    expect([resolveDay("04/01", "2012-01-05"), resolveDay("09/11", "2012-01-04"), resolveDay("05/01/13", "2013-03-04"), resolveDay("31/02", "2013-03-04")])
      .toEqual(["2012-01-04", "2011-11-09", "2013-01-05", null]);
  });
});

// Preuve sur le vrai jeu de Mira. Données internes : jamais dans le dépôt (public). Test ignoré si le dossier est absent.
const DIR = join(process.cwd(), "data", "prive", "factures-gaz");
const TRUTH = join(DIR, "verite_terrain_extraction.csv");
describe.skipIf(!existsSync(TRUTH))("vérité terrain du gaz (data/prive, locale)", () => {
  it("toutes les valeurs sont identiques, et la répartition ne perd ni n'ajoute de kWh", async () => {
    const truth = parseCsv(readFileSync(TRUTH, "utf8"), ";");
    const files = [...new Set(truth.map((t) => t.fichier))];
    const invoices: GasInvoice[] = [];
    for (const f of files) {
      const pages = await readPdfPages(new Uint8Array(readFileSync(join(DIR, f))));
      expect(isGasInvoice(pages), f).toBe(true);
      invoices.push(...parseGasInvoices(pages, f));
    }
    expect(invoices).toHaveLength(43);
    const dec = (v: number | null | undefined) => (v === null || v === undefined ? "" : v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?=,))/g, " "));
    const diffs: string[] = [];
    let compared = 0;
    const rows = invoices.flatMap((i): { i: GasInvoice; l: GasLine | null }[] => (i.lines.length > 0 ? i.lines.map((l) => ({ i, l })) : [{ i, l: null }]));
    expect(rows).toHaveLength(truth.length);
    truth.forEach((t, n) => {
      const { i, l } = rows[n];
      const values: Record<string, string> = {
        fichier: i.file, numero_facture: i.number ?? "", date_facture: i.date ?? "", profil_car: i.profile ?? "",
        base_facture: i.base === null ? "" : i.base.toLowerCase(),
        type_ligne: l?.label ?? "", periode_debut: l?.printedFrom ?? "", periode_fin: l?.printedTo ?? "", numero_compteur: l?.meter ?? "",
        ancien_index: l?.oldIndex.toString() ?? "", nouvel_index: l?.newIndex.toString() ?? "", consommation_m3: l?.m3?.toString() ?? "",
        coefficient_conversion: dec(l?.coefficient), consommation_kwh: l?.kwh.toString() ?? "",
        total_htva_eur: dec(i.totalHt), total_tva_eur: dec(i.totalVat), total_ttc_eur: dec(i.totalTtc),
      };
      // Colonne CALCULÉE (index ou m³ × coefficient) : comparée à un demi-kWh près (les deux côtés n'arrondissent pas 0,5 pareil).
      const control = l === null ? null : (l.m3 ?? l.newIndex - l.oldIndex) * l.coefficient;
      compared++;
      if ((control === null) !== (t.controle_kwh_calcule === "") || (control !== null && Math.abs(control - Number(t.controle_kwh_calcule)) > 0.501)) {
        diffs.push(`${t.fichier} controle_kwh_calcule : ${control}, attendu ${t.controle_kwh_calcule}`);
      }
      for (const [k, v] of Object.entries(values)) {
        compared++;
        if (v !== t[k]) diffs.push(`${t.fichier} ${k} : lu « ${v} », attendu « ${t[k]} »`);
      }
    });
    for (const i of invoices) if (i.issues.length > 0) diffs.push(`${i.file} à relire : ${i.issues.join(" ")}`);
    console.log(`Vérité terrain gaz : ${invoices.length} factures, ${compared} valeurs comparées, ${diffs.length} écart(s).`);
    expect(diffs).toEqual([]);

    // Relevés retenus : tous, sans recouvrement ; avec la période déduite des index, aucun trou ; les totaux sont conservés.
    const { periods } = buildGasPeriods(invoices);
    const kept = periods.filter((p) => p.included);
    expect(kept.every((p) => p.origin === "RELEVE")).toBe(true);
    const inverse = periods.filter((p) => p.included || p.origin === "INDEX");
    const use = spreadPeriods(inverse);
    expect(use.warnings.filter((w) => w.startsWith("Aucune consommation"))).toEqual([]);
    expect(use.years.filter((y) => y.completeMonths === 12).map((y) => y.year)).toEqual([2010, 2011, 2012, 2013, 2014, 2015, 2016]);
    expect(spreadPeriods(kept).years.find((y) => y.year === 2016)!.completeMonths).toBeLessThan(12);
  }, 60_000);
});
