import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { checkAnnual, parseAnnualKwh, parseEnedisRows, spreadYear, sumSites } from "./enedis-source";
import { XlsxReadError, readXlsxRows } from "./xlsx-reader";

// Valeurs fictives.
const NOW = new Date("2026-12-01");
const HEAD = ["PRM", "RAISON_SOCIALE", "CODE_POSTAL", "COMMUNE", "DATE_MES", "2018_kWh", "2019_kWh", "2020_KWH", "STATUT", "COMMENTAIRE"];
const row = (prm: string, kwh: string[], over: Partial<{ date: string; status: string }> = {}) =>
  [prm, "SOCIETEFICTIVE", "02999", "VILLE", over.date ?? "30/04/2009", ...kwh, over.status ?? "OK", ""];
const A = row("00000000000007", ["1000", "2000", "1500"]);

/** Petit .xlsx fabriqué pour le test : mêmes parties qu'Excel. */
function makeXlsx(sheet: string, shared?: string): Uint8Array {
  const parts: [string, string][] = [
    ["xl/workbook.xml", '<workbook><sheets><sheet name="F" sheetId="1" r:id="rId9"/></sheets></workbook>'],
    ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId9" Type="x" Target="/xl/worksheets/sheet1.xml"/></Relationships>'],
    ["xl/worksheets/sheet1.xml", `<worksheet><sheetData>${sheet}</sheetData></worksheet>`],
    ...(shared ? [["xl/sharedStrings.xml", shared] as [string, string]] : []),
  ];
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of parts) {
    const data = deflateRawSync(Buffer.from(text));
    const l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(data.length, 18); l.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    locals.push(l, Buffer.from(name), data);
    centrals.push(c, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(parts.length, 8); end.writeUInt16LE(parts.length, 10); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, ...centrals, end]));
}

describe("lecture du classeur Excel", () => {
  it("texte en ligne, textes partagés, nombres, cellule sautée, entités : tout en texte, zéros de tête gardés", () => {
    const bytes = makeXlsx(
      '<row r="1"><c r="A1" t="inlineStr"><is><t>00000000000007</t></is></c><c r="C1" t="s"><v>0</v></c></row><row r="2"><c r="B2" s="1"><v>1234</v></c><c r="D2"/></row>',
      "<sst><si><r><t>A &amp; B</t></r><r><t xml:space=\"preserve\"> é</t></r></si></sst>",
    );
    expect(readXlsxRows(bytes)).toEqual([["00000000000007", "", "A & B é"], ["", "1234", "", ""]]);
  });
  it("autre fichier ou classeur abîmé : message clair", () => {
    expect(() => readXlsxRows(new TextEncoder().encode("bonjour"))).toThrow(XlsxReadError);
    const cut = makeXlsx("<row/>");
    cut.fill(255, 30, 120);
    expect(() => readXlsxRows(cut)).toThrow(XlsxReadError);
  });
});

describe("export Enedis", () => {
  it("colonnes d'années détectées, PRM en texte, mise en service", () => {
    const f = parseEnedisRows([["titre"], HEAD, A]);
    expect(f.years).toEqual([2018, 2019, 2020]);
    expect(f.sites).toEqual([expect.objectContaining({ prm: "00000000000007", startDate: "2009-04-30", line: 3, issues: [], years: [{ year: 2018, kwh: 1000 }, { year: 2019, kwh: 2000 }, { year: 2020, kwh: 1500 }] })]);
  });
  it("PRM abîmé ou en double, statut, kWh illisible : signalés, jamais devinés", () => {
    const f = parseEnedisRows([HEAD, A, A, row("7", ["abc", "", "-3"], { status: "KO", date: "31/02/2009" })]);
    expect(f.sites[1].issues).toEqual([expect.stringContaining("deux fois")]);
    expect(f.sites[2].issues.join(" ")).toMatch(/14 chiffres.*KO.*illisible.*2018, 2020/);
    expect(f.sites[2].years.map((y) => y.kwh)).toEqual([null, null, null]);
  });
  it("autre fichier, fichier vide, année en double : refusés", () => {
    expect(parseEnedisRows([["a", "b"]]).fileIssues[0]).toContain("Format non reconnu");
    expect(parseEnedisRows([HEAD]).fileIssues[0]).toContain("aucun PRM");
    expect(parseEnedisRows([["PRM", "2018_kWh", "2018_KWH"], ["1", "1", "1"]]).fileIssues[0]).toContain("même année");
  });
  it("plusieurs compteurs additionnés ; année partielle, non terminée ou incomplète décochée", () => {
    const B = row("00000000000008", ["", "10", ""], { date: "15/03/2019" });
    const f = parseEnedisRows([HEAD, A, B]);
    expect(sumSites(f, f.sites, NOW)).toEqual([
      { year: 2018, kwh: 1000, included: true, note: "" }, // B pas encore en service : rien ne manque
      { year: 2019, kwh: 2010, included: false, note: expect.stringContaining("Mise en service") },
      { year: 2020, kwh: 1500, included: false, note: expect.stringContaining("Donnée absente pour 1") },
    ]);
    expect(sumSites(f, f.sites, new Date("2020-06-01"))[2].note).toContain("non terminée");
    expect(sumSites(f, [], NOW)).toEqual([]);
  });
  it("contrôle d'une année et lecture des nombres", () => {
    expect(checkAnnual({ year: "2019", kwh: "1 234,5" }, NOW)).toEqual({ ok: true, year: 2019, kwh: 1234.5 });
    for (const a of [{ year: "2026", kwh: "1" }, { year: "2009", kwh: "1" }, { year: "2019", kwh: "" }, { year: "2019", kwh: "-1" }]) expect(checkAnnual(a, NOW).ok).toBe(false);
    expect([parseAnnualKwh("2.4E5"), parseAnnualKwh(""), parseAnnualKwh("x"), parseAnnualKwh("1e300")]).toEqual([240000, null, Number.NaN, Number.NaN]);
  });
  it("répartition : 12 mois, total annuel exact, février plus court", () => {
    for (const [year, kwh] of [[2019, 100_001.37], [2020, 366], [2021, 0]] as const) {
      const months = spreadYear(year, kwh);
      expect(months).toHaveLength(12);
      expect(Math.round(months.reduce((s, m) => s + m.kwh, 0) * 100)).toBe(Math.round(kwh * 100));
    }
    expect(spreadYear(2020, 366).map((m) => m.kwh).slice(0, 2)).toEqual([31, 29]);
  });
});

// Preuve sur le vrai export de Mira. Données internes : jamais dans le dépôt (public). Test ignoré si le fichier est absent.
const FILE = join(process.cwd(), "data", "prive", "enedis", "Enedis_historique_conso_anonymise.xlsx");
describe.skipIf(!existsSync(FILE))("export Enedis réel (data/prive, local)", () => {
  it("un PRM, 13 années lues sans point à relire", () => {
    const f = parseEnedisRows(readXlsxRows(new Uint8Array(readFileSync(FILE))));
    expect(f.fileIssues).toEqual([]);
    expect(f.years).toEqual(Array.from({ length: 13 }, (_, i) => 2011 + i));
    expect(f.sites).toHaveLength(1);
    expect(f.sites[0].issues).toEqual([]);
    expect(f.sites[0].prm).toMatch(/^0{13}1$/);
    expect(sumSites(f, f.sites, NOW).every((y) => y.included && y.kwh > 0)).toBe(true);
  });
});
