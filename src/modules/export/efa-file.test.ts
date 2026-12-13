import { describe, expect, it } from "vitest";
import { checkEfa, duplicateReferences, efaReference, efaRows } from "./efa-file";
import { hasValidKey } from "@/lib/siret";
import { checkIdentifier, structureProblem } from "./identifiers";
import type { EfaForm } from "./project";
import { SIREN, SIRET, context, filledProject } from "./test-data";

const structure = { type: "SIREN", id: SIREN } as const;
const form = (o: Partial<EfaForm> = {}): EfaForm => ({ ...filledProject(context()).efas.e1, ...o });
const errors = (o: Partial<EfaForm> = {}) => checkEfa("e1", form(o), structure).filter((i) => i.level === "error").map((i) => i.field);
// SIREN / SIRET d'exemple à clé valide, pour un autre propriétaire ou un syndicat.
const OTHER_SIREN = "111111118";
const OTHER_SIRET = "11111111800019";

describe("cas nominal", () => {
  it("aucune erreur, référence construite", () => {
    expect(checkEfa("e1", form(), structure)).toEqual([]);
    expect(efaReference(form())).toBe(`${SIRET}_02000_CSV_000001`);
  });
  it("ligne : établissement = occupant, adresse VIDE, vacance NON", () => {
    expect(efaRows(form())).toEqual([expect.objectContaining({
      Reference_operat_EFA: `${SIRET}_02000_CSV_000001`, Qualite_assujettissement: "PROP_OCCUPANT", Identifiant_etablissement: SIRET, Identifiant_occupant: SIRET,
      Identifiant_proprietaire_1: SIREN, Vacance: "NON", Numero_lot_iub: "0",
    })]);
    expect(efaRows(form())[0]).not.toHaveProperty("Numero_voie_EFA");
  });
});

describe("règles OPERAT", () => {
  it("bailleur : établissement vide ; vacant : occupant vide, référence sur le propriétaire, adresse présente", () => {
    const f = form({ quality: "PROP", vacant: true });
    expect(checkEfa("e1", f, structure)).toEqual([]);
    expect(efaRows(f)[0]).toMatchObject({
      Reference_operat_EFA: `${SIREN}_02000_CSV_000001`, Identifiant_etablissement: "", Type_identifiant_occupant: "", Identifiant_occupant: "",
      Vacance: "OUI", Code_postal_EFA: "02000",
    });
  });
  it("vacance ignorée hors PROP / COPRO", () => expect(efaRows(form({ vacant: true }))[0].Vacance).toBe("NON"));
  it("sans SIRET : SIREN d'occupant, nom et adresse exigés ; établissement vide", () => {
    expect(errors({ noSiret: true })).toEqual(expect.arrayContaining(["occupant.type", "denomination"]));
    const f = form({ noSiret: true, occupant: { type: "SIREN", label: "", id: SIREN }, denomination: "Mairie" });
    expect(checkEfa("e1", f, structure)).toEqual([]);
    expect(efaRows(f)[0]).toMatchObject({ Type_identifiant_etablissement: "", Denomination_EFA_occupant: "Mairie", Commune_EFA: "Laon" });
  });
  it("SIREN d'occupant refusé avec SIRET", () => expect(errors({ occupant: { type: "SIREN", label: "", id: SIREN } })).toContain("occupant.type"));
  it("propriétaire occupant : propriétaire = début du SIRET ; structure cohérente", () => {
    expect(errors({ owner1: { type: "SIREN", label: "", id: OTHER_SIREN, since: "2009" } })).toContain("owner1.id");
    expect(checkEfa("e1", form(), { type: "SIREN", id: OTHER_SIREN }).map((i) => i.field)).toEqual(expect.arrayContaining(["occupant.id", "owner1.id"]));
  });
  it("propriétaire 2 : différent du premier ; absent du fichier s'il n'est pas activé", () => {
    expect(errors({ hasOwner2: true, owner2: { type: "SIREN", label: "", id: SIREN, since: "2009" } })).toContain("owner2.id");
    expect(efaRows(form())[0]).not.toHaveProperty("Identifiant_proprietaire_2");
  });
  it("copropriété : établissement = syndicat", () => {
    const f = form({ quality: "COPRO", syndicate: { type: "SIRET", label: "", id: OTHER_SIRET } });
    expect(checkEfa("e1", f, structure)).toEqual([]);
    expect(efaRows(f)[0]).toMatchObject({ Identifiant_etablissement: OTHER_SIRET, Identifiant_syndicat: OTHER_SIRET });
  });
  it("cadre de déclaration : 29 février et mois 13 refusés", () => {
    expect(errors({ month: "2", day: "29" })).toEqual(["day"]);
    expect(errors({ month: "13" })).toEqual(["month"]);
  });
  it("bâtiments : une ligne chacun, doublon refusé, EFA liées sur la première ligne seulement", () => {
    const [b] = form().iubs;
    expect(errors({ iubs: [b, { ...b, name: "BATIMENT PRINCIPAL" }] })).toEqual(["iubs.1.lot"]);
    expect(errors({ iubs: [] })).toEqual(["iubs"]);
    const rows = efaRows(form({ iubs: [b, { ...b, lot: "1" }], linked: [{ ref: `${SIRET}_02000_CSV_000009`, surface: "12,5" }] }));
    expect(rows.map((r) => r.Surface_EFA_liee_1)).toEqual(["12,5", undefined]);
  });
  it("champs obligatoires vides", () => {
    expect(errors({ caseCode: "", quality: "" })).toEqual(expect.arrayContaining(["caseCode", "quality"]));
    expect(errors({ iubs: [{ prefix: "", section: "", parcel: "", name: "", lot: "" }] })).toHaveLength(5);
    expect(errors({ owner1: { type: "SIREN", label: "", id: "", since: "" } })).toEqual(expect.arrayContaining(["owner1.id", "owner1.since"]));
  });
  it("EFA déjà dans OPERAT : absente du fichier, seule sa référence est contrôlée", () => {
    expect(efaRows(form({ exists: true, existingRef: `${SIRET}_02000_IHM_000123` }))).toEqual([]);
    expect(errors({ exists: true, existingRef: `${SIRET}_02000_IHM_000123`, caseCode: "" })).toEqual([]);
    expect(errors({ exists: true, existingRef: "123" })).toEqual(["existingRef"]);
  });
  it("deux EFA avec la même référence", () => expect(duplicateReferences([["a", form()], ["b", form()]]).map((i) => i.efaId)).toEqual(["b"]));
});

describe("identifiants", () => {
  it("clé de contrôle : avertissement, jamais un blocage", () => {
    expect([hasValidKey(SIREN), hasValidKey(SIRET), hasValidKey(OTHER_SIRET), hasValidKey("123456789")]).toEqual([true, true, true, false]);
    expect(checkIdentifier({ type: "SIREN", label: "", id: "123456789" }, "owner")).toMatchObject([{ level: "warning" }]);
  });
  it("particulier (PP), RNA, REF_ETAT, AUTRE", () => {
    const n = (type: "AUTRE" | "RNA" | "REF_ETAT", label: string, id: string, role: "owner" | "occupant" = "owner") => checkIdentifier({ type, label, id }, role).length;
    expect([n("AUTRE", "PP", "a.b@exemple.fr"), n("AUTRE", "PP", "a b"), n("AUTRE", "", "X1"), n("AUTRE", "SIRET", "X1"), n("AUTRE", "PP", "a@b.fr", "occupant")])
      .toEqual([0, 1, 1, 1, 1]);
    expect([
      n("RNA", "", "W123456789"), n("RNA", "", "123"), n("REF_ETAT", "", "ETAT_ABC_DE"), n("REF_ETAT", "", "ETAT_ABC_DE_123456", "occupant"),
      n("REF_ETAT", "", "ETAT_ABC_DE", "occupant"),
    ]).toEqual([0, 1, 0, 0, 1]);
  });
  it("structure : jamais de séparateur de chemin dans le nom de fichier", () => {
    expect(structureProblem(structure)).toBeNull();
    expect([structureProblem({ type: "AUTRE", id: "../x" }), structureProblem({ type: "SIREN", id: "12" }), structureProblem({ type: "SIREN", id: "" })]
      .every((p) => p !== null)).toBe(true);
  });
});
