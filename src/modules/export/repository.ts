// Phase 08 — ce que Mira sait déjà pour l'export OPERAT (EFA visibles par l'utilisateur seulement). LECTURE SEULE. Serveur uniquement.
import { db } from "@/lib/db";
import { BatimentError, OPERAT_DIR, loadUserSite, readOperatActivities, readStations } from "@/modules/batiment";
import { breakdownShares, groupBreakdowns, SOURCE_LABELS } from "@/modules/climat";
import type { ContextActivity, ExportContext } from "./project";

export class ExportError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ExportError";
  }
}

export async function loadExportContext(efaId?: string): Promise<ExportContext> {
  const site = await loadUserSite(efaId).catch((e: unknown) => {
    throw e instanceof BatimentError ? new ExportError(e.status, e.message) : e;
  });
  const [building, records] = await Promise.all([
    db.building.findUniqueOrThrow({ where: { id: site.buildingId }, select: { address: true, climateZone: true } }),
    db.eFA.findMany({
      where: { id: { in: site.efas.map((e) => e.id) } },
      select: {
        id: true, siret: true, referenceYear: true,
        consumptions: { select: { year: true, energyType: true, data: true, months: { select: { month: true, kwh: true, validated: true } } } },
        usageShares: { select: { energyType: true, usage: true, percent: true, auditYear: true, source: true } },
      },
    }),
  ]);
  const referential = readOperatActivities(OPERAT_DIR);
  const subs = new Map(referential.subCategories.map((s) => [s.code, s]));
  const stations = readStations();

  /** Une activité par sous-catégorie : les lignes de surface du même code sont additionnées. */
  function activitiesOf(lines: { categoryCode: string; subCategoryCode: string; surfaceM2: number }[]): ContextActivity[] {
    const found = new Map<string, ContextActivity>();
    for (const l of lines) {
      const same = found.get(l.subCategoryCode);
      if (same) {
        same.surfaceM2 += l.surfaceM2;
        continue;
      }
      const s = subs.get(l.subCategoryCode);
      found.set(l.subCategoryCode, {
        subCode: l.subCategoryCode, subLabel: s?.label ?? "", categoryCode: s?.categoryCode ?? l.categoryCode, surfaceM2: l.surfaceM2, known: s !== undefined,
        heatable: s?.ajustements.chauffage ?? false,
        // RG 81.1 : tout le froid se déclare en refroidissement.
        coolable: s ? s.ajustements.refroidissement || s.ajustements.logistiqueFroid || s.ajustements.froidCommercial : false,
        isDefault: /défaut/i.test(s?.label ?? ""),
        indicators: (s?.indicateurs ?? []).map((i) => ({ code: i.code, name: i.nom, standard: i.valeurEtalon })),
      });
    }
    return [...found.values()];
  }

  return {
    buildingId: site.buildingId, address: building.address, postcode: site.postcode, city: site.city, selectedEfaId: site.selectedEfaId, stations,
    buildingStation: stations.some((s) => s.code === building.climateZone) ? building.climateZone : null, // climateZone porte le code station (D16)
    referentialVersion: referential.version,
    efas: site.efas.map((e) => {
      const r = records.find((x) => x.id === e.id);
      return {
        id: e.id, label: e.label, role: e.role, siret: r?.siret ?? null, referenceYear: r?.referenceYear ?? null, activities: activitiesOf(e.lines),
        consumptions: (r?.consumptions ?? []).map((c) => ({
          year: c.year, energyType: c.energyType, months: c.months,
          annualSpread: typeof c.data === "object" && c.data !== null && !Array.isArray(c.data) && c.data.spread === "ANNUAL",
        })),
        usageShares: Object.fromEntries(groupBreakdowns(r?.usageShares ?? []).map((b) => {
          const s = breakdownShares(b.percents);
          return [b.energyType, { heating: s.heating, cooling: s.cooling, label: `${SOURCE_LABELS[b.source].toLowerCase()}${b.auditYear ? ` ${b.auditYear}` : ""}` }];
        })),
      };
    }),
  };
}
