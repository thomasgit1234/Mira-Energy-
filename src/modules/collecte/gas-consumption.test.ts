import { describe, expect, it } from "vitest";
import { buildGasPeriods, checkPeriod, findOverlaps, spreadPeriods } from "./gas-consumption";
import type { GasInvoice, GasLine } from "./gas-invoice";

// Valeurs fictives.
const line = (from: string, to: string, oldIndex: number, newIndex: number, over: Partial<GasLine> = {}): GasLine => ({
  label: "Consommation", printedFrom: from, printedTo: to, from, to, meter: "411", oldIndex, newIndex, m3: newIndex - oldIndex,
  coefficient: 10, kwh: (newIndex - oldIndex) * 10, ...over,
});
const invoice = (kind: GasInvoice["kind"], number: string, date: string, lines: GasLine[]): GasInvoice => ({
  file: `${number}.pdf`, page: 1, kind, number, date, base: kind === "RELEVE" ? "RELEVE" : "ESTIMATION", profile: null, lines,
  totalHt: 1, totalVat: 0, totalTtc: 1, issues: [],
});

describe("périodes proposées", () => {
  const releve = invoice("RELEVE", "R1", "2015-05-12", [line("2014-11-11", "2015-05-10", 100, 200)]);
  const estimee = invoice("ESTIMATION", "E1", "2015-01-05", [line("2014-11-11", "2015-01-04", 100, 140, { m3: null })]);

  it("l'estimation couverte par un relevé n'est jamais additionnée avec lui", () => {
    const { periods } = buildGasPeriods([estimee, releve]);
    expect(periods.filter((p) => p.included).map((p) => p.kwh)).toEqual([1000]);
    expect(periods.find((p) => p.origin === "ESTIMATION")!.note).toContain("Remplacée par le relevé du 11/11/2014 au 10/05/2015");
  });
  it("estimation sans relevé : proposée mais décochée ; annulée par une régularisation : dit", () => {
    const late = invoice("ESTIMATION", "E2", "2015-07-05", [line("2015-05-11", "2015-07-04", 200, 220, { m3: null })]);
    expect(buildGasPeriods([releve, late]).periods[1]).toMatchObject({ included: false, note: expect.stringContaining("Aucun relevé") });
    const fix = invoice("REGULARISATION", "C1", "2015-07-12", [line("2015-05-11", "2015-07-04", 200, 220, { m3: -5, kwh: -50 })]);
    const r = buildGasPeriods([releve, late, fix]);
    expect(r.periods).toHaveLength(2);
    expect(r.periods[1].note).toContain("Annulée par la facture de régularisation C1");
    expect(r.notes.join()).toContain("C1");
  });
  it("trou entre deux relevés : période déduite des index, décochée ; jamais si l'index recule ou si le compteur ou le coefficient change", () => {
    const after = (over: Partial<GasLine>, start = 260) => invoice("RELEVE", "R2", "2016-01-12", [line("2015-09-05", "2016-01-10", start, start + 100, over)]);
    const p = buildGasPeriods([releve, after({})]).periods.find((x) => x.origin === "INDEX");
    expect(p).toMatchObject({ from: "2015-05-11", to: "2015-09-04", kwh: 600, included: false });
    for (const other of [after({ meter: "999" }), after({ coefficient: 11 }), after({}, 150)]) {
      expect(buildGasPeriods([releve, other]).periods.some((x) => x.origin === "INDEX")).toBe(false);
    }
  });
  it("même facture deux fois, relevés qui se recouvrent, index discontinus", () => {
    expect(buildGasPeriods([releve, { ...releve }]).periods).toHaveLength(1);
    const clash = invoice("RELEVE", "R3", "2015-06-01", [line("2015-05-01", "2015-05-31", 190, 210)]);
    expect(buildGasPeriods([releve, clash]).periods.map((p) => p.included)).toEqual([true, false]);
    const jump = invoice("RELEVE", "R4", "2015-12-01", [line("2015-05-11", "2015-11-10", 205, 300)]);
    expect(buildGasPeriods([releve, jump]).notes.join()).toContain("discontinus");
  });
});

describe("contrôles et répartition", () => {
  it("checkPeriod : dates, ordre, durée, kWh", () => {
    const now = new Date("2026-12-01");
    expect(checkPeriod({ from: "2015-01-01", to: "2015-06-30", kwh: "1 234,5" }, now)).toEqual({ ok: true, period: { from: "2015-01-01", to: "2015-06-30", kwh: 1234.5 } });
    const bad = (p: Partial<{ from: string; to: string; kwh: string }>) => {
      const c = checkPeriod({ from: "2015-01-01", to: "2015-06-30", kwh: "1", ...p }, now);
      return c.ok ? [] : c.issues.map((i) => i.field);
    };
    expect([bad({ from: "2008-01-01" }), bad({ to: "2027-01-01" }), bad({ to: "2014-01-01" }), bad({ to: "2017-01-01" }), bad({ kwh: "-5" }), bad({ kwh: "" }), bad({ from: "2015-02-30" })])
      .toEqual([["from"], ["to"], ["to"], ["to"], ["kwh"], ["kwh"], ["from"]]);
  });
  it("recouvrement détecté, même caché derrière une longue période ; bout à bout accepté", () => {
    const p = (from: string, to: string) => ({ from, to, kwh: 1 });
    expect(findOverlaps([p("2015-01-01", "2015-06-30"), p("2015-07-01", "2015-12-31")])).toEqual([]);
    expect(findOverlaps([p("2015-01-01", "2015-12-31"), p("2015-02-01", "2015-02-10"), p("2015-06-01", "2015-06-10")])).toHaveLength(2);
    expect(findOverlaps([])).toEqual([]);
  });
  it("prorata des jours (bornes incluses), mois complets seulement, total conservé", () => {
    const use = spreadPeriods([{ from: "2015-01-01", to: "2015-02-28", kwh: 590 }, { from: "2015-03-01", to: "2015-04-15", kwh: 460 }]);
    expect(use.months).toEqual([{ year: 2015, month: 1, kwh: 310 }, { year: 2015, month: 2, kwh: 280 }, { year: 2015, month: 3, kwh: 310 }]);
    expect(use.years).toEqual([{ year: 2015, kwh: 900, completeMonths: 3 }]);
    expect(use.warnings).toEqual([]);
  });
  it("trou : mois touchés absents et signalés ; avant 2010 : non enregistré ; année bissextile", () => {
    const use = spreadPeriods([{ from: "2009-12-01", to: "2010-01-31", kwh: 620 }, { from: "2010-03-02", to: "2010-03-31", kwh: 10 }]);
    expect(use.months).toEqual([{ year: 2010, month: 1, kwh: 310 }]);
    expect(use.warnings).toEqual([expect.stringContaining("du 01/02/2010 au 01/03/2010"), expect.stringContaining("avant 2010")]);
    expect(spreadPeriods([{ from: "2016-02-01", to: "2016-02-29", kwh: 29 }]).months).toEqual([{ year: 2016, month: 2, kwh: 29 }]);
  });
});
