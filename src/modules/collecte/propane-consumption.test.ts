import { describe, expect, it } from "vitest";
import { PROPANE_KWH_PER_KG, checkDelivery, findDuplicates, massKg, spreadDeliveries, type Delivery } from "./propane-consumption";

// Livraisons FICTIVES.
const d = (date: string, kg: number): Delivery => ({ date, litres: kg * 2, density: 0.5, kg });
const NOW = new Date("2026-12-01T12:00:00Z");

describe("spreadDeliveries : une livraison n'est pas une consommation du mois", () => {
  it("chaque livraison est répartie par jour depuis la précédente ; la première n'attribue rien", () => {
    // 1er janvier → 1er mars 2015 : 59 jours, 590 kg = 10 kg par jour.
    const u = spreadDeliveries([d("2015-01-01", 900), d("2015-03-01", 590)]);
    expect(u.months.map((m) => [m.year, m.month, m.kg])).toEqual([[2015, 1, 310], [2015, 2, 280]]);
    expect(u.months[0].kwh).toBeCloseTo(310 * 12.66, 2);
    expect(u.warnings).toEqual([]);
  });
  it("seuls les mois entièrement couverts sont gardés (début et fin de série partiels exclus)", () => {
    const u = spreadDeliveries([d("2015-01-15", 1), d("2015-03-10", 540)]);
    expect(u.months.map((m) => m.month)).toEqual([2]);
    expect(u.months[0].kg).toBe(280);
  });
  it("ordre du fichier indifférent ; deux livraisons le même jour = un seul remplissage", () => {
    const a = spreadDeliveries([d("2015-03-01", 290), d("2015-01-01", 900), d("2015-03-01", 300)]);
    expect(a.months).toEqual(spreadDeliveries([d("2015-01-01", 900), d("2015-03-01", 590)]).months);
  });
  it("année complète, bissextile comprise : la masse répartie est conservée", () => {
    const u = spreadDeliveries([d("2015-12-31", 500), d("2016-05-01", 1000), d("2016-09-01", 700), d("2017-01-01", 900)]);
    const y = u.years.find((x) => x.year === 2016)!;
    expect(y.completeMonths).toBe(12);
    expect(y.deliveredKg).toBe(1700); // livrée dans l'année civile…
    expect(y.usedKg).toBeCloseTo(2600 - 1000 / 122, 0); // …différente de la consommée (1 jour de 2015 retiré)
  });
  it("une seule livraison : aucun mois, avertissement ; longue interruption : avertissement", () => {
    expect(spreadDeliveries([d("2015-01-01", 900)])).toMatchObject({ months: [], warnings: [expect.stringContaining("au moins deux")] });
    expect(spreadDeliveries([d("2015-01-01", 1), d("2015-07-01", 1)]).warnings).toEqual([expect.stringContaining("01/01/2015")]);
    expect(spreadDeliveries([])).toEqual({ months: [], years: [], warnings: [] });
  });
  it("coefficient de l'arrêté du 10 avril 2020, annexe I", () => {
    expect(PROPANE_KWH_PER_KG).toBe(12.66);
  });
});

describe("findDuplicates", () => {
  const i = (number: string, deliveryNumber: string, deliveryDate: string | null, litres: number | null) => ({ number, deliveryNumber, deliveryDate, litres, density: 0.5 });
  it("même facture lue deux fois = EXACT ; même date et même quantité sous un autre numéro = SUSPECT ; sinon null", () => {
    expect(findDuplicates([
      i("1", "a", "2015-01-01", 1000), i("2", "b", "2015-01-01", 1000), i("1", "a", "2015-01-01", 1000), i("3", "c", "2015-01-01", 900), i("4", "d", "2015-02-01", 1000),
    ])).toEqual([null, "SUSPECT", "EXACT", null, null]);
  });
  it("valeurs non lues : jamais déclarées identiques", () => {
    expect(findDuplicates([i("1", "a", null, null), i("2", "b", null, null)])).toEqual([null, null]);
  });
});

describe("checkDelivery", () => {
  it("accepte la virgule et calcule la masse", () => {
    expect(checkDelivery({ date: "2015-02-18", litres: "1 000", density: "0,536" }, NOW)).toEqual({ ok: true, delivery: { date: "2015-02-18", litres: 1000, density: 0.536, kg: 536 } });
    expect(massKg(1110, 0.505)).toBe(560.55);
  });
  it.each([
    ["date", { date: "2015-02-30", litres: "1", density: "0,5" }], ["date", { date: "2009-01-01", litres: "1", density: "0,5" }],
    ["date", { date: "2026-12-25", litres: "1", density: "0,5" }], ["litres", { date: "2015-01-01", litres: "0", density: "0,5" }],
    ["litres", { date: "2015-01-01", litres: "abc", density: "0,5" }], ["density", { date: "2015-01-01", litres: "1", density: "5,2" }],
  ])("refuse : %s", (field, input) => {
    expect(checkDelivery(input, NOW)).toMatchObject({ ok: false, issues: [{ field }] });
  });
});
