// Données FICTIVES des tests de l'export (aucun identifiant réel ; clés de contrôle valides).
import { initialProject, type ContextActivity, type ContextConsumption, type ContextEfa, type ExportContext, type ExportProject } from "./project";

export const SIREN = "123456782";
export const SIRET = "12345678200010";

export const activity = (o: Partial<ContextActivity> = {}): ContextActivity => ({
  subCode: "SCAP1803", subLabel: "Restaurant traditionnel ou Brasserie", categoryCode: "CAP18", surfaceM2: 1200, known: true, heatable: true, coolable: true,
  isDefault: false, indicators: [{ code: "NB_H_OUVREES", name: "Heures d'ouverture", standard: 2688 }], ...o,
});
export const months = (kwh: number, count = 12, validated = true) => Array.from({ length: count }, (_, i) => ({ month: i + 1, kwh, validated }));
export const consumption = (year: number, energyType: string, kwh: number, o: Partial<ContextConsumption> = {}): ContextConsumption => ({
  year, energyType, annualSpread: false, months: months(kwh), ...o,
});

export function context(o: { activities?: ContextActivity[]; consumptions?: ContextConsumption[]; referenceYear?: number | null; usageShares?: ContextEfa["usageShares"] } = {}): ExportContext {
  return {
    buildingId: "b1", address: "1 rue de l'Exemple", postcode: "02000", city: "Laon", selectedEfaId: "e1", buildingStation: "02320001", referentialVersion: "9.0",
    stations: [{ code: "02320001", department: "02", name: "Saint Quentin", altitudeM: 98, zone: "H1a" }],
    efas: [{
      id: "e1", label: "Restaurant", role: "OWNER_OCCUPIER", siret: SIRET, referenceYear: o.referenceYear === undefined ? 2015 : o.referenceYear,
      activities: o.activities ?? [activity()], consumptions: o.consumptions ?? [consumption(2023, "ELECTRICITY", 100), consumption(2015, "ELECTRICITY", 200)],
      usageShares: o.usageShares ?? {},
    }],
  };
}

/** Projet entièrement rempli : les deux fichiers sont téléchargeables. */
export function filledProject(ctx: ExportContext, year = "2023"): ExportProject {
  const p = initialProject(ctx);
  p.structure = { type: "SIREN", id: SIREN };
  p.year = year;
  Object.assign(p.efas.e1, {
    caseCode: "1A", owner1: { type: "SIREN", label: "", id: SIREN, since: "2009" },
    iubs: [{ prefix: "000", section: "AB", parcel: "0123", name: "Bâtiment principal", lot: "0" }],
  });
  p.efas.e1.declarations[year] = {
    chargers: "", chargersKwh: "", energies: {},
    activities: Object.fromEntries(ctx.efas[0].activities.map((a) => [a.subCode, { heating: "OUI", cooling: "NON", indicators: {} }])),
  };
  return p;
}
