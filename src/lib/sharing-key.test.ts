import { describe, expect, it } from "vitest";
import { buildingKey, checkMeterShare, parsePercent, splitAmount, splitMonths } from "./sharing-key";

describe("clé de répartition d'un compteur commun (parts saisies avec les EFA)", () => {
  it("lit 75, « 75 % », « 70,59 » et « 3/4 »", () => {
    expect([parsePercent("75"), parsePercent("75 %"), parsePercent("70,59"), parsePercent("3/4"), parsePercent("1/3")]).toEqual([75, 75, 70.59, 75, 33.33]);
    expect([parsePercent("abc"), parsePercent("1/0"), parsePercent("-5")]).toEqual([null, null, null]);
  });

  it("part d'une EFA : vide = pas de compteur commun ; sinon dans ]0 ; 100] %", () => {
    expect(checkMeterShare("")).toEqual({ ok: true, percent: null });
    expect(checkMeterShare(undefined)).toEqual({ ok: true, percent: null });
    expect(checkMeterShare("60")).toEqual({ ok: true, percent: 60 });
    expect(checkMeterShare("0").ok).toBe(false);
    expect(checkMeterShare("120").ok).toBe(false);
    expect(checkMeterShare("beaucoup").ok).toBe(false);
  });

  it("clé du bâtiment : n'importe quelle clé saisie (60 / 40, 3 EFA…), total 100 %", () => {
    expect(buildingKey([{ id: "resto", meterSharePercent: 60 }, { id: "bureaux", meterSharePercent: 40 }])).toEqual({
      parts: [{ efaId: "resto", percent: 60 }, { efaId: "bureaux", percent: 40 }], total: 100, ok: true,
      message: "Clé du compteur commun : 60 % / 40 % (total 100 %).",
    });
    expect(buildingKey([{ id: "a", meterSharePercent: 33.33 }, { id: "b", meterSharePercent: 33.33 }, { id: "c", meterSharePercent: 33.34 }]).ok).toBe(true);
    // Une EFA sans part ne fait pas partie du compteur commun.
    expect(buildingKey([{ id: "a", meterSharePercent: 50 }, { id: "b", meterSharePercent: 50 }, { id: "entrepot", meterSharePercent: null }]).parts).toHaveLength(2);
  });

  it("clé incomplète : refusée avec un message, jamais complétée à la place de l'utilisateur", () => {
    expect(buildingKey([{ id: "resto", meterSharePercent: 70 }, { id: "bureaux", meterSharePercent: 20 }])).toMatchObject({
      ok: false, total: 90, message: "Les parts des EFA totalisent 90 % au lieu de 100 % : corrigez-les sur la page Bâtiment.",
    });
    expect(buildingKey([{ id: "resto", meterSharePercent: 100 }, { id: "bureaux", meterSharePercent: null }]).ok).toBe(false);
  });

  it("conserve le total de chaque mois au centime près", () => {
    const parts = [{ efaId: "a", percent: 33.33 }, { efaId: "b", percent: 33.33 }, { efaId: "c", percent: 33.34 }];
    const shares = splitAmount(1000.01, parts);
    expect(shares).toEqual([333.3, 333.3, 333.41]);
    expect(Math.round(shares.reduce((s, v) => s + v, 0) * 100)).toBe(100001);
  });

  it("répartit chaque mois selon la clé (ici 60 / 40)", () => {
    const months = [{ month: 1, kwh: 4000 }, { month: 2, kwh: 3001 }];
    expect(splitMonths(months, [{ efaId: "resto", percent: 60 }, { efaId: "bureaux", percent: 40 }])).toEqual([
      { efaId: "resto", percent: 60, months: [{ month: 1, kwh: 2400 }, { month: 2, kwh: 1800.6 }] },
      { efaId: "bureaux", percent: 40, months: [{ month: 1, kwh: 1600 }, { month: 2, kwh: 1200.4 }] },
    ]);
  });
});
