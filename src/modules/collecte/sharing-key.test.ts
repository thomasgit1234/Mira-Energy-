import { describe, expect, it } from "vitest";
import { checkSharingKey, parsePercent, splitAmount, splitMonths, surfaceKey } from "./sharing-key";

const key = (...p: [string, string][]) => p.map(([efaId, percent]) => ({ efaId, percent }));

describe("clé de répartition d'un compteur partagé", () => {
  it("lit 75, « 75 % », « 70,59 » et « 3/4 »", () => {
    expect([parsePercent("75"), parsePercent("75 %"), parsePercent("70,59"), parsePercent("3/4"), parsePercent("1/3")]).toEqual([75, 75, 70.59, 75, 33.33]);
    expect([parsePercent("abc"), parsePercent("1/0"), parsePercent("-5")]).toEqual([null, null, null]);
  });

  it("accepte 3/4 - 1/4 et refuse une clé incomplète, en double ou à une seule EFA", () => {
    expect(checkSharingKey(key(["resto", "3/4"], ["bureaux", "1/4"]))).toEqual({ ok: true, total: 100, parts: [{ efaId: "resto", percent: 75 }, { efaId: "bureaux", percent: 25 }] });
    const short = checkSharingKey(key(["resto", "70"], ["bureaux", "20"]));
    expect(!short.ok && short.issues.map((i) => i.message)).toEqual(["Les parts totalisent 90 % au lieu de 100 %."]);
    expect(checkSharingKey(key(["resto", "100"])).ok).toBe(false);
    expect(checkSharingKey(key(["resto", "50"], ["resto", "50"])).ok).toBe(false);
    const zero = checkSharingKey(key(["resto", "0"], ["bureaux", "100"]));
    expect(!zero.ok && zero.issues[0]).toEqual({ efaId: "resto", message: "Chaque part doit être comprise entre 0 (exclu) et 100 %." });
  });

  it("tolère les arrondis 33,33 + 33,33 + 33,34", () => {
    expect(checkSharingKey(key(["a", "33,33"], ["b", "33,33"], ["c", "33,34"])).ok).toBe(true);
  });

  it("conserve le total de chaque mois au centime près", () => {
    const parts = [{ efaId: "a", percent: 33.33 }, { efaId: "b", percent: 33.33 }, { efaId: "c", percent: 33.34 }];
    const shares = splitAmount(1000.01, parts);
    expect(shares).toEqual([333.3, 333.3, 333.41]);
    expect(Math.round(shares.reduce((s, v) => s + v, 0) * 100)).toBe(100001);
  });

  it("répartit chaque mois : 3/4 au restaurant, 1/4 aux bureaux", () => {
    const months = [{ month: 1, kwh: 4000 }, { month: 2, kwh: 3001 }];
    expect(splitMonths(months, [{ efaId: "resto", percent: 75 }, { efaId: "bureaux", percent: 25 }])).toEqual([
      { efaId: "resto", percent: 75, months: [{ month: 1, kwh: 3000 }, { month: 2, kwh: 2250.75 }] },
      { efaId: "bureaux", percent: 25, months: [{ month: 1, kwh: 1000 }, { month: 2, kwh: 750.25 }] },
    ]);
  });

  it("propose par défaut le prorata des surfaces (1 200 et 500 m² → 70,59 / 29,41), sans rien deviner si une surface manque", () => {
    expect(surfaceKey([{ id: "resto", surfaceM2: 1200 }, { id: "bureaux", surfaceM2: 500 }])).toEqual(key(["resto", "70,59"], ["bureaux", "29,41"]));
    expect(surfaceKey([{ id: "resto", surfaceM2: 1200 }, { id: "bureaux", surfaceM2: 0 }])).toEqual(key(["resto", ""], ["bureaux", ""]));
  });
});
