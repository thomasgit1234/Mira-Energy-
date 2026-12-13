import { describe, expect, it } from "vitest";
import { validateBuildingInput } from "./building-form";
import { APP_EFA_PREFIX, deletionProblem, newEfaId, validateEfaInput, type EfaInput } from "./efa-form";

// Site fictif de Laon : 1 700 m², restaurant 1 200 m².
const OK: EfaInput = { entityType: "SCI", role: "LANDLORD", siret: "", surface: "500" };
const CTX = { buildingSurface: 1700, otherSurfaces: [1200], lineSum: null };
const fields = (o: Partial<EfaInput>, ctx = {}) => {
  const r = validateEfaInput({ ...OK, ...o }, { ...CTX, ...ctx });
  return r.ok ? [] : r.issues.map((i) => i.field);
};

describe("contrôle d'une EFA", () => {
  it("acceptée, données nettoyées", () => {
    expect(validateEfaInput({ ...OK, siret: "123 456 782 00010", surface: "499,5" }, CTX))
      .toEqual({ ok: true, data: { entityType: "SCI", role: "LANDLORD", siret: "12345678200010", surfaceTotal: 499.5, meterSharePercent: null }, warnings: [] });
  });
  it("part du compteur commun (D33) : facultative, en % ou en fraction, dans ]0 ; 100]", () => {
    const share = (meterShare: string) => validateEfaInput({ ...OK, meterShare }, CTX);
    expect([share(""), share("75"), share("3/4"), share("70,59")].map((r) => r.ok && r.data.meterSharePercent)).toEqual([null, 75, 75, 70.59]);
    expect([fields({ meterShare: "0" }), fields({ meterShare: "150" }), fields({ meterShare: "beaucoup" })]).toEqual([["meterShare"], ["meterShare"], ["meterShare"]]);
  });
  it("valeurs hors vocabulaire, SIRET et surface illisibles", () => {
    expect(fields({ entityType: "X", role: "toString", siret: "12", surface: "abc" })).toEqual(["entityType", "role", "siret", "surface"]);
    expect([fields({ surface: "0" }), fields({ surface: "" }), fields({ surface: "-5" })]).toEqual([["surface"], ["surface"], ["surface"]]);
  });
  it("somme des EFA ≤ surface du bâtiment, avec le reste disponible", () => {
    expect(fields({ surface: "500" })).toEqual([]);
    const r = validateEfaInput({ ...OK, surface: "500,1" }, CTX);
    expect(!r.ok && r.issues[0].message.replace(/\s/g, " ")).toContain("il reste 500 m² sur les 1 700 m²");
  });
  it("une autre EFA sans surface propre doit être renseignée d'abord (D14)", () => expect(fields({}, { otherSurfaces: [null] })).toEqual(["surface"]));
  it("avertissements : clé du SIRET, lignes de surface à revoir ; jamais bloquants", () => {
    const r = validateEfaInput({ ...OK, siret: "12345678900010", surface: "400" }, { ...CTX, lineSum: 500 });
    expect([r.ok, r.warnings.length]).toEqual([true, 2]);
    expect(validateEfaInput(OK, { ...CTX, lineSum: 500 }).warnings).toEqual([]);
  });
});

describe("identifiants et suppression", () => {
  it("EFA créées dans l'application : triées après celles du seed, puis par date", () => {
    const ids = [newEfaId(2_000_000_000_000, "a"), newEfaId(1_000_000_000_000, "z"), "ffffffff-ffff-4fff-8fff-ffffffffffff", "0a-bureaux"];
    expect([...ids].sort()).toEqual([ids[3], ids[2], ids[1], ids[0]]);
    expect(ids[0].startsWith(APP_EFA_PREFIX)).toBe(true);
  });
  it("jamais de suppression d'une EFA qui a des consommations", () => {
    expect(deletionProblem({ consumptionCount: 0 })).toBeNull();
    expect(deletionProblem({ consumptionCount: 2 })).toContain("supprimez-les d'abord");
  });
});

describe("station météo de la fiche bâtiment", () => {
  const building = { address: "1 rue de l'Exemple", postcode: "02000", city: "Laon", rnbId: "", surfaceTotal: "1700" };
  const ctx = { efaSurfaces: [], stationCode: null, stationCodes: ["02320001", "13054001"] };
  it("choisie dans le référentiel : enregistrée ; inconnue ou vide : refusée", () => {
    expect(validateBuildingInput({ ...building, stationCode: "02320001" }, ctx)).toMatchObject({ ok: true, data: { climateZone: "02320001" }, warnings: [] });
    for (const stationCode of ["", "99999999"]) expect(validateBuildingInput({ ...building, stationCode }, ctx)).toMatchObject({ ok: false, issues: [{ field: "stationCode" }] });
  });
  it("autre station : accepté, correction climatique annoncée indisponible", () => {
    const r = validateBuildingInput({ ...building, postcode: "13001", stationCode: "13054001" }, ctx);
    expect([r.ok, r.warnings.length]).toEqual([true, 1]);
    expect(r.warnings[0]).toContain("Correction climatique indisponible");
  });
  it("station non transmise : non modifiée", () => {
    const r = validateBuildingInput(building, ctx);
    expect(r.ok && "climateZone" in r.data).toBe(false);
  });
});
