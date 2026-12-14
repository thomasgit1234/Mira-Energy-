import { describe, expect, it } from "vitest";
import { BUILDING_CONFIRM_WORD, deletionSummary, isDeletionConfirmed } from "./building-deletion";

describe("suppression d'un bâtiment (D34)", () => {
  it("dit tout ce qui disparaît : site de Laon (2 EFA, consommations, locataire)", () => {
    expect(deletionSummary({ efaCount: 2, consumptionCount: 34, surfaceLineCount: 2, occupantCount: 1 })).toEqual([
      "2 EFA",
      "2 lignes de surface par activité",
      "34 années × énergie de consommations, mois validés compris",
      "1 rattachement de compte locataire (le compte lui-même est conservé)",
    ]);
  });

  it("bâtiment vide : le dit aussi", () => {
    expect(deletionSummary({ efaCount: 1, consumptionCount: 0, surfaceLineCount: 0, occupantCount: 0 })).toEqual(["1 EFA", "aucune consommation"]);
  });

  it("le mot exact est exigé", () => {
    expect(BUILDING_CONFIRM_WORD).toBe("SUPPRIMER");
    expect([isDeletionConfirmed("SUPPRIMER"), isDeletionConfirmed("  SUPPRIMER "), isDeletionConfirmed("supprimer"), isDeletionConfirmed("")]).toEqual([true, true, false, false]);
  });
});
