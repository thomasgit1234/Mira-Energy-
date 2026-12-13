import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CABS_FILE, readCabsFile } from "./cabs-source";
import { computeCrelat } from "./crelat";
import { cabsForEfas } from "./site-efas";
import { evaluateVerdict } from "./verdict";

// Site de démonstration de Laon (02000 → H1a, altitude < 400 m à confirmer), sur le VRAI fichier Cabs.
const rows = readCabsFile(join(process.cwd(), CABS_FILE)).rows;
const RESTO = { id: "resto", surfaceTotal: 1200, lines: [{ subCategoryCode: "SCAP1803", surfaceM2: 1200 }] };
const BUREAUX = { id: "resto-bureaux", surfaceTotal: 500, lines: [{ subCategoryCode: "SCAP0401", surfaceM2: 500 }] };
const base = { currentKwh: 40500, currentYear: 2025, referenceYear: 2013 };

describe("site de Laon — Cabs par EFA (codes OPERAT des lignes de surface)", () => {
  const [resto, bureaux] = cabsForEfas(rows, [RESTO, BUREAUX], "H1a", "<400");

  it("restauration SCAP1803, H1a, < 400 m, 1 200 m² : 232 × 1 200 = 278 400 kWh/an", () => {
    expect(resto.cabs).toMatchObject({ ok: true, objectiveKwh: 278400, surfaceTotal: 1200 });
    expect(resto.codes).toEqual(["SCAP1803"]);
  });

  it("bureaux SCAP0401 (CAP04, lus dans l'annexe I, D30) : 57 + 50 = 107 × 500 m² = 53 500 kWh/an", () => {
    expect(bureaux.cabs).toMatchObject({ ok: true, objectiveKwh: 53500, surfaceTotal: 500 });
  });

  it("bureaux : les deux méthodes calculables, conforme si au moins une est respectée", () => {
    const v = evaluateVerdict({ ...base, crelat: computeCrelat(52800), cabs: bureaux.cabs, currentKwh: 30000 }).main;
    expect(v.cabs).toMatchObject({ calculable: true, objectiveKwh: 53500, met: true });
    expect(v.crelat).toMatchObject({ calculable: true, objectiveKwh: 31680, met: true });
    expect(v.status).toBe("CONFORME");
  });

  it("bureaux sans année de référence : Cabs seul décide (40 500 ≤ 53 500 → CONFORME)", () => {
    const v = evaluateVerdict({ ...base, referenceYear: null, crelat: { ok: false, reason: "Aucune année de référence choisie." }, cabs: bureaux.cabs }).main;
    expect(v.status).toBe("CONFORME");
    expect(v.favorable).toBe("CABS");
  });

  it("cas particulier non repris (centre de données SCAP1901) : non calculable, jamais de valeur inventée", () => {
    const [dc] = cabsForEfas(rows, [{ id: "dc", surfaceTotal: 80, lines: [{ subCategoryCode: "SCAP1901", surfaceM2: 80 }] }], "H1a", "<400");
    expect(dc.cabs).toEqual({ ok: false, code: "SOUS_CATEGORIE_INCONNUE", message: "Sous-catégorie SCAP1901 absente du référentiel Cabs." });
    const v = evaluateVerdict({ ...base, referenceYear: null, crelat: { ok: false, reason: "Aucune année de référence choisie." }, cabs: dc.cabs }).main;
    expect(v.status).toBe("INDETERMINE");
  });

  it("restauration : CONFORME par Cabs avec la référence 2013 (Créf 52 800) et 40 500 kWh en 2025", () => {
    const v = evaluateVerdict({ ...base, crelat: computeCrelat(52800), cabs: resto.cabs }).main;
    expect(v.status).toBe("CONFORME");
    expect(v.favorable).toBe("CABS");
  });
});
