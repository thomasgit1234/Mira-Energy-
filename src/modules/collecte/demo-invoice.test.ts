import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import { isDemoInvoice, parseDemoInvoices } from "./demo-invoice";
import { buildGasPeriods, spreadPeriods } from "./gas-consumption";
import { isGasInvoice } from "./gas-invoice";
import { readPdfPages } from "./invoice-pdf";

// Page d'une facture FICTIVE, telle que readPdfPages la rend (jeu de démonstration, scripts/generer-jeu-demo.mjs).
const page = (over: Record<string, string> = {}) => [
  "FACTURE FICTIVE - DÉMONSTRATION",
  "Document fictif généré pour la démonstration du projet Mira Énergie (PFE ECE). Aucune valeur commerciale.",
  "Fournisseur fictif : Énergie Démo",
  over.head ?? "Facture fictive n° DEMO-GN-2026-01 du 05/02/2026",
  "Énergie : gaz naturel",
  "Point de comptage fictif : DEMO-GAZ-001",
  over.period ?? "Relevé du 01/01/2026 au 31/01/2026",
  "Index début : 48200 m3",
  "Index fin : 49101 m3",
  over.volume ?? "Volume : 901 m3",
  "Coefficient de conversion : 11,20 kWh/m3",
  over.kwh ?? "Consommation : 10091 kWh PCS",
  "Montant HT : 958,65 EUR",
  "TVA 20 % : 191,73 EUR",
  over.ttc ?? "Montant TTC : 1 150,38 EUR",
];

describe("facture fictive du jeu de démonstration", () => {
  it("est reconnue seulement si elle se déclare FICTIVE, chez le fournisseur fictif", () => {
    expect(isDemoInvoice([page()])).toBe(true);
    expect(isGasInvoice([page()])).toBe(false);
    expect(isDemoInvoice([page().filter((l) => !l.startsWith("FACTURE FICTIVE"))])).toBe(false);
    expect(isDemoInvoice([page().map((l) => l.replace("Énergie Démo", "Autre fournisseur"))])).toBe(false);
  });

  it("lit le relevé, la date et les montants, et dit qu'elle est fictive", () => {
    const [i] = parseDemoInvoices([page()], "f.pdf");
    expect(i).toMatchObject({ kind: "RELEVE", base: "RELEVE", number: "DEMO-GN-2026-01", date: "2026-02-05", totalHt: 958.65, totalVat: 191.73, totalTtc: 1150.38 });
    expect(i.lines).toEqual([{ label: "Relevé", printedFrom: "01/01/2026", printedTo: "31/01/2026", from: "2026-01-01", to: "2026-01-31",
      meter: "DEMO-GAZ-001", oldIndex: 48200, newIndex: 49101, m3: 901, coefficient: 11.2, kwh: 10091 }]);
    expect(i.issues).toEqual(["Facture FICTIVE (jeu de démonstration)."]);
  });

  it("signale les incohérences au lieu de les corriger", () => {
    expect(parseDemoInvoices([page({ volume: "Volume : 900 m3" })], "f.pdf")[0].issues).toContain("Index et m³ incohérents du 01/01/2026 au 31/01/2026.");
    expect(parseDemoInvoices([page({ kwh: "Consommation : 9000 kWh PCS" })], "f.pdf")[0].issues)
      .toContain("m³ × coefficient ne donne pas les kWh du 01/01/2026 au 31/01/2026 : relire la facture.");
    expect(parseDemoInvoices([page({ ttc: "Montant TTC : 1 000,00 EUR" })], "f.pdf")[0].issues).toContain("HT + TVA ne donne pas le TTC : relire la facture.");
    const bad = parseDemoInvoices([page({ period: "Relevé du 31/02/2026 au 31/01/2026" })], "f.pdf")[0];
    expect(bad.kind).toBe("AUTRE");
    expect(bad.issues).toContain("Période du relevé illisible.");
  });

  it("lit les 11 PDF du jeu de démonstration : mêmes kWh que le CSV de secours, sans aucun point à relire", async () => {
    const dir = "public/exemples/jeu-demo/factures-gaz-2026";
    const files = readdirSync(dir).filter((f) => f.endsWith(".pdf")).sort();
    expect(files).toHaveLength(11);
    const invoices = [];
    for (const f of files) {
      const pages = await readPdfPages(new Uint8Array(readFileSync(join(dir, f))));
      expect(isDemoInvoice(pages)).toBe(true);
      invoices.push(...parseDemoInvoices(pages, f));
    }
    expect(invoices.flatMap((i) => i.issues.filter((x) => !x.startsWith("Facture FICTIVE")))).toEqual([]);

    const { periods } = buildGasPeriods(invoices);
    expect(periods.every((p) => p.included)).toBe(true);
    const months = spreadPeriods(periods).months.map((m) => `${m.year};${m.month};gaz;${Math.round(m.kwh)}`);
    const planB = parseCsv(readFileSync("public/exemples/jeu-demo/restaurant-2026-gaz-plan-b.csv", "utf8")).map((r) => [r.annee, r.mois, r.energie, r.kwh].join(";"));
    expect(months).toEqual(planB);
  });
});
