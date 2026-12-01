import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import { itemsToLines, readPdfPages } from "./invoice-pdf";
import { massKg } from "./propane-consumption";
import { frDate, frNumber, parsePropaneInvoice, type ExtractedInvoice } from "./propane-invoice";

// Facture INVENTÉE (valeurs fictives) : seuls les libellés imprimés reproduisent la mise en page. Aucune donnée client ici.
const page = (body: string[], totals = ["TOTAL soumis à TVA 500,00 EUR", "TOTAL TVA 100,00 EUR", "TOTAL TTC en EUR 600,00 EUR"]) => [
  "SIRET 000 000 000 000 00 APE 4671 Z", "FACTURE", "N° 1234567", "Exemplaire original", "DATE : 05.03.2011",
  "LIEU DE LIVRAISON BAREME SERVICE DE LIVRAISON", "SOCIETE FICTIVE V1PROP", "AU 01.01.2011",
  "DESIGNATION QUANTITE PRIX UNITAIRE PRIX UNITAIRE MONTANT TAUX", ...body,
  totals[0], "01.04.2011 " + totals[1], totals[2], "BUTAGAZ - fournisseur", "FACTURE N° 7654321",
];
const delivery = (over: Partial<{ q: string; m: string; t: string }> = {}) => [
  "PROPANE GAZ EN CITERNE", "Commande du 01.03.2011", "Bon de livraison N° 8880001 du 04.03.2011",
  `Quantité livrée : Q = ${over.q ?? "1 000"} litres`, "Température du produit : -2 °C",
  `Masse volumique du produit : M = ${over.m ?? "0,540"} Kg/litre à -2 °C`,
  `PRIX BAREME ${over.t ?? "0,540"} 1000,00 1200,00 540,00 20,00`, `PRIX NET ${over.t ?? "0,540"} 925,93 1111,11 500,00 20,00`,
];
const read = (lines: string[]) => {
  const r = parsePropaneInvoice(lines, "fictif.pdf", 1);
  if (!r.ok) throw new Error(r.message);
  return r.invoice;
};

describe("facture de livraison (fictive)", () => {
  it("toutes les valeurs, nombres et dates français, température négative, aucun point à relire", () => {
    expect(read(page(delivery()))).toEqual({
      file: "fictif.pdf", page: 1, kind: "LIVRAISON", number: "1234567", date: "2011-03-05", tariff: "V1PROP", period: null,
      orderDate: "2011-03-01", deliveryNumber: "8880001", deliveryDate: "2011-03-04", litres: 1000, temperatureC: -2, density: 0.54,
      billedTonnes: 0.54, totalHt: 500, totalVat: 100, totalTtc: 600, issues: [],
    });
  });
  it("sans date de commande : null, pas d'erreur", () => {
    expect(read(page(delivery().filter((l) => !l.startsWith("Commande"))))).toMatchObject({ orderDate: null, issues: [] });
  });
  it("recoupement litres × masse volumique ≠ tonnes facturées : signalé", () => {
    expect(read(page(delivery({ q: "2000" }))).issues).toEqual([expect.stringContaining("tonnes facturées")]);
  });
  it("HT + TVA ≠ TTC : signalé", () => {
    const i = read(page(delivery(), ["TOTAL soumis à TVA 500,00 EUR", "TOTAL TVA 100,00 EUR", "TOTAL TTC en EUR 610,00 EUR"]));
    expect(i.issues).toEqual([expect.stringContaining("TTC")]);
  });
  it("valeur absente : null et signalée, jamais devinée", () => {
    const i = read(page(delivery().filter((l) => !/Quantité|Masse/.test(l))));
    expect([i.litres, i.density]).toEqual([null, null]);
    expect(i.issues).toEqual(["Litres livrés non lus.", "Masse volumique non lue."]);
  });
});

describe("autres factures et pages", () => {
  it("abonnement (première période), contrôle, mise en service : aucune quantité", () => {
    const sub = read(page(["Abonnement reduit cit.", "Période du 10.03.2011 au 31.03.2011", "PRIX NET 1 5,00 6,00 5,00 20,00", "Période du 01.04.2011 au 30.06.2011"]));
    expect(sub).toMatchObject({ kind: "ABONNEMENT", period: { from: "2011-03-10", to: "2011-03-31" }, litres: null, billedTonnes: null, issues: [] });
    expect(read(page(["Contrôle technique citerne"])).kind).toBe("CONTROLE");
    expect(read(page(["Frais mise en service cit."])).kind).toBe("MISE_EN_SERVICE");
    expect(read(page(["Prestation inconnue"]))).toMatchObject({ kind: "AUTRE", issues: [expect.stringContaining("inconnu")] });
  });
  it("page sans texte et autre fournisseur : refusés avec une raison", () => {
    expect(parsePropaneInvoice([], "f", 1)).toMatchObject({ ok: false, message: expect.stringContaining("sans texte") });
    expect(parsePropaneInvoice(["AUTRE FOURNISSEUR", "Total 12"], "f", 2)).toMatchObject({ ok: false, page: 2, message: expect.stringContaining("non reconnue") });
  });
  it("frNumber, frDate", () => {
    expect([frNumber("1 024,50"), frNumber("12"), frNumber("abc"), frNumber(undefined)]).toEqual([1024.5, 12, null, null]);
    expect([frDate("29.02.2016"), frDate("31.02.2016"), frDate("2016-02-01")]).toEqual(["2016-02-29", null, null]);
  });
});

describe("lecture du PDF", () => {
  it("mots remis en lignes d'après leur position, quel que soit leur ordre dans le fichier", () => {
    expect(itemsToLines([
      { x: 150, y: 449.5, text: "du 04.03.2011" }, { x: 33, y: 440, text: "ligne 2" },
      { x: 33, y: 449.5, text: "Bon de livraison N°" }, { x: 103, y: 449.1, text: "8880001" }, { x: 1, y: 449, text: " " },
    ])).toEqual(["Bon de livraison N° 8880001 du 04.03.2011", "ligne 2"]);
  });
  it("fichier qui n'est pas un PDF, ou PDF abîmé : message clair", async () => {
    await expect(readPdfPages(new TextEncoder().encode("bonjour"))).rejects.toThrow("n'est pas un PDF");
    await expect(readPdfPages(new TextEncoder().encode("%PDF-1.4 abîmé"))).rejects.toThrow("illisible");
  });
});

// Preuve sur le vrai jeu de Mira, page par page. Données internes : jamais dans le dépôt (public). Test ignoré si le dossier est absent.
const DIR = join(process.cwd(), "data", "prive", "factures-propane");
const TRUTH = join(DIR, "verite_terrain_extraction.csv");
describe.skipIf(!existsSync(TRUTH))("vérité terrain (data/prive, locale)", () => {
  it("toutes les valeurs de toutes les pages sont identiques à la vérité terrain", async () => {
    const truth = parseCsv(readFileSync(TRUTH, "utf8"), ";");
    const got = new Map<string, ExtractedInvoice>();
    for (const file of new Set(truth.map((t) => t.fichier))) {
      const pages = await readPdfPages(new Uint8Array(readFileSync(join(DIR, file))));
      pages.forEach((lines, i) => {
        const r = parsePropaneInvoice(lines, file, i + 1);
        if (r.ok) got.set(`${file}#${i + 1}`, r.invoice);
      });
    }
    const KIND: Record<string, string> = {
      LIVRAISON: "livraison propane", ABONNEMENT: "abonnement citerne", CONTROLE: "controle technique citerne", MISE_EN_SERVICE: "frais mise en service",
    };
    const fr = (iso: string | null) => (iso ? iso.split("-").reverse().join(".") : "");
    const dec = (v: number | null, d: number) => (v === null ? "" : v.toFixed(d).replace(".", ","));
    const diffs: string[] = [];
    let compared = 0;
    for (const t of truth) {
      const i = got.get(`${t.fichier}#${t.page}`);
      if (!i) { diffs.push(`${t.fichier}#${t.page} non lue`); continue; }
      const values: Record<string, string> = {
        numero_facture: i.number ?? "", date_facture: fr(i.date), objet: KIND[i.kind] ?? "?",
        // Le barème des abonnements (MADV) est imprimé sur la facture mais laissé vide dans la vérité terrain.
        bareme: i.kind === "ABONNEMENT" ? "" : i.tariff ?? "",
        periode_abonnement: i.period ? `${fr(i.period.from)} au ${fr(i.period.to)}` : "",
        date_commande: fr(i.orderDate), numero_bon_livraison: i.deliveryNumber ?? "", date_livraison: fr(i.deliveryDate),
        quantite_livree_litres: i.litres?.toString() ?? "", temperature_produit_C: i.temperatureC?.toString() ?? "",
        masse_volumique_kg_par_litre: dec(i.density, 3), total_ht_eur: dec(i.totalHt, 2), total_tva_eur: dec(i.totalVat, 2), total_ttc_eur: dec(i.totalTtc, 2),
      };
      // Colonne CALCULÉE (arrondie au dixième dans la vérité terrain) : comparée à un demi-dixième près.
      const kg = i.litres !== null && i.density !== null ? massKg(i.litres, i.density) : null;
      compared++;
      if ((kg === null) !== (t.masse_livree_kg_calculee === "") || (kg !== null && Math.abs(kg - Number(t.masse_livree_kg_calculee)) > 0.0501)) {
        diffs.push(`${t.fichier}#${t.page} masse : ${kg}, attendu ${t.masse_livree_kg_calculee}`);
      }
      for (const [k, v] of Object.entries(values)) {
        compared++;
        if (v !== t[k]) diffs.push(`${t.fichier}#${t.page} ${k} : lu « ${v} », attendu « ${t[k]} »`);
      }
      if (i.issues.length > 0) diffs.push(`${t.fichier}#${t.page} à relire : ${i.issues.join(" ")}`);
    }
    console.log(`Vérité terrain : ${truth.length} pages, ${compared} valeurs comparées, ${diffs.length} écart(s).`);
    expect(diffs).toEqual([]);
    expect(truth).toHaveLength(91);
    expect([...got.values()].filter((i) => i.kind === "LIVRAISON")).toHaveLength(79);
  }, 60_000);
});
