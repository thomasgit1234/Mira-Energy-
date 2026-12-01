import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import {
  CONSO_COLUMNS, EFA_COLUMNS, HEADER_DIFFERENCES, consoFileName, efaFileName, formatOperatDate, formatOperatNumber, normalizeText, numberProblem,
  ownershipStart, toOperatCsv, unwritableCells,
} from "./operat-format";
import { readStations } from "@/modules/batiment/stations-source";

const spec = (file: string) => parseCsv(readFileSync(`data/referentiels/operat/spec/${file}`, "utf8")).filter((r) => /^\d+$/.test(r.n));
const expected = (file: string) => spec(file).map((r) => HEADER_DIFFERENCES[r.nom_colonne] ?? r.nom_colonne);

describe("structure des fichiers (spécifications ADEME versionnées)", () => {
  it("EFA : 44 colonnes, mêmes noms, même ordre", () => {
    expect(EFA_COLUMNS).toHaveLength(44);
    expect([...EFA_COLUMNS]).toEqual(expected("spec_import_csv_EFA_v6.0.csv"));
  });
  it("CONSOMMATIONS : 173 colonnes, mêmes noms, même ordre", () => {
    expect(CONSO_COLUMNS).toHaveLength(173);
    expect(CONSO_COLUMNS).toEqual(expected("spec_import_csv_CONSOMMATIONS_v9.0.csv"));
    expect([CONSO_COLUMNS[66], CONSO_COLUMNS[101], CONSO_COLUMNS[172]]).toEqual(["Station_meteo_efa", "Froid_logist_hauteur_refroidie", "Valeur_indicateur_10"]);
  });
  it("seulement trois intitulés diffèrent de la description, et ils existent tous", () => {
    const names = [...spec("spec_import_csv_EFA_v6.0.csv"), ...spec("spec_import_csv_CONSOMMATIONS_v9.0.csv")].map((r) => r.nom_colonne);
    expect(Object.keys(HEADER_DIFFERENCES)).toHaveLength(3);
    expect(Object.keys(HEADER_DIFFERENCES).every((n) => names.includes(n))).toBe(true);
  });
});

describe("écriture", () => {
  it("« ; », CRLF partout (fin comprise), sans BOM, colonnes vides gardées, en-tête non modifié", () => {
    expect(toOperatCsv(["Aa", "Bb", "Cc"], [{ Bb: "é;x\ny" }, {}])).toBe("Aa;Bb;Cc\r\n;E,X Y;\r\n;;\r\n");
  });
  it("une colonne inconnue est refusée", () => expect(() => toOperatCsv(["A"], [{ B: "1" }])).toThrow(/inconnue/));
  it("majuscules sans accent", () => expect(normalizeText("  Hôtel l’Œuvre ")).toBe("HOTEL L'OEUVRE"));
  it("caractères qui casseraient le fichier", () => expect(unwritableCells([{ A: "ok é", B: "x€", C: "«x»" }]).map((c) => c.column)).toEqual(["B", "C"]));
  it("nombres : une décimale, virgule", () => {
    expect(["1200", "1234.56", "0,04", "1 200,50", "", "abc", "-3"].map(formatOperatNumber)).toEqual(["1200", "1234,6", "0", "1200,5", "", "", ""]);
    expect([
      numberProblem("12,5"), numberProblem("12345678901"), numberProblem("1,25"), numberProblem("-1"), numberProblem("0", { positive: true }),
      numberProblem("1,5", { decimals: 0 }),
    ].map((p) => p === null)).toEqual([true, false, false, false, false, false]);
  });
  it("dates", () => {
    expect([formatOperatDate("2023-01-31"), formatOperatDate("2023-02-30"), formatOperatDate("")]).toEqual(["31/01/2023", "", ""]);
    expect(["2009", "4/2009", "30/04/2009", "31/04/2009", "13/2009", "2009-04-30"].map(ownershipStart)).toEqual(["2009-01-01", "2009-04-01", "2009-04-30", null, null, null]);
  });
  it("noms de fichiers", () => {
    const d = new Date(2026, 11, 1);
    expect(efaFileName(" 123456782 ", d)).toBe("123456782_EFA_01122026.csv");
    expect(consoFileName("w1", "REFERENCE", d)).toBe("W1_CONSOMMATIONS_REFERENCE_01122026.csv");
  });
});

it("stations : 169 codes à 8 chiffres, dont Saint-Quentin", () => {
  const s = readStations();
  expect(s).toHaveLength(169);
  expect(s.find((x) => x.code === "02320001")).toMatchObject({ department: "02", zone: "H1a" });
});
