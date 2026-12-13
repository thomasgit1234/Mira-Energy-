import { describe, expect, it } from "vitest";
import { SUBJECT_THRESHOLD_M2, subjection } from "./assujettissement";

describe("assujettissement au décret tertiaire (seuil de 1 000 m²)", () => {
  it("site de Laon : 1 700 m² → assujetti", () => {
    expect(subjection(1700)).toEqual({
      status: "ASSUJETTI",
      message: "1 700 m² de tertiaire, au-delà du seuil de 1 000 m² : bâtiment assujetti au décret tertiaire.",
    });
  });

  it("le seuil est inclus : 1 000 m² → assujetti ; 999,5 m² → non assujetti", () => {
    expect(SUBJECT_THRESHOLD_M2).toBe(1000);
    expect(subjection(1000).status).toBe("ASSUJETTI");
    expect(subjection(999.5).status).toBe("NON_ASSUJETTI");
    expect(subjection(999.5).message).toContain("sous le seuil de 1 000 m²");
  });

  it("surface absente ou invalide → inconnu, jamais deviné", () => {
    for (const v of [null, undefined, 0, -5, Number.NaN]) expect(subjection(v).status).toBe("INCONNU");
  });
});
