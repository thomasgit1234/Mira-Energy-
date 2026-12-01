// Courbes par énergie — lecture en base. LECTURE SEULE, serveur uniquement.
// L'accès (utilisateur, EFA choisie, 401 / 404) est celui de loadCollecteContext : aucune règle recodée.
import { db } from "@/lib/db";
import { buildEnergyCurves, type EnergyCurves } from "./curves";
import { loadCollecteContext } from "./repository";

export type EnergyCurvesContext = EnergyCurves & { efaId: string; buildingLabel: string };

export async function loadEnergyCurves(efaId?: string): Promise<EnergyCurvesContext> {
  const context = await loadCollecteContext(efaId);
  const records = await db.consumption.findMany({
    where: { efaId: context.efaId },
    select: { energyType: true, year: true, months: { select: { month: true, kwh: true, validated: true, source: true } } },
  });
  return { efaId: context.efaId, buildingLabel: context.buildingLabel, ...buildEnergyCurves(records) };
}
