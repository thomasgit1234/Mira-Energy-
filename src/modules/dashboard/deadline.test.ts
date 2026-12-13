import { describe, expect, it } from "vitest";
import { nextDeclaration } from "./deadline";

const at = (iso: string) => new Date(`${iso}T12:00:00`);

describe("prochaine échéance de déclaration OPERAT (30 septembre de l'année suivante)", () => {
  it("décembre 2026 → consommations 2026 avant le 30/09/2027", () => {
    expect(nextDeclaration(at("2026-12-13"))).toEqual({
      consumptionYear: 2026, dueDate: "2027-09-30", daysLeft: 291,
      message: "Prochaine déclaration : consommations 2026 avant le 30/09/2027 (attestation annuelle OPERAT).",
    });
  });

  it("avant le 30 septembre → l'année précédente est encore à déclarer cette année", () => {
    expect(nextDeclaration(at("2027-03-01"))).toMatchObject({ consumptionYear: 2026, dueDate: "2027-09-30" });
  });

  it("le 30 septembre compte encore (0 jour) ; le 1er octobre passe à l'année suivante", () => {
    expect(nextDeclaration(at("2027-09-30"))).toMatchObject({ consumptionYear: 2026, daysLeft: 0 });
    expect(nextDeclaration(at("2027-10-01"))).toMatchObject({ consumptionYear: 2027, dueDate: "2028-09-30", daysLeft: 365 });
  });

  it("l'heure de la journée ne change rien", () => {
    expect(nextDeclaration(new Date("2026-12-13T23:59:00")).daysLeft).toBe(nextDeclaration(new Date("2026-12-13T00:01:00")).daysLeft);
  });
});
