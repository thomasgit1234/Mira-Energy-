// Maquette 3D : données du bâtiment affiché et verdict 2030 de chacune de ses EFA visibles. LECTURE SEULE. Serveur uniquement.
// Ne lève jamais d'erreur : sans bâtiment lisible, renvoie null (la page n'affiche pas la maquette) ; une EFA dont le verdict
// ne peut pas être calculé reste grise (« verdict non calculé »).
import { loadBuildingSheet } from "@/modules/batiment";
import { loadConformite } from "@/modules/conformite";
import { buildBuildingModel, type BuildingEfaInput, type BuildingModel } from "./building-model";

export type BuildingView = { label: string; selectedEfaId: string; model: BuildingModel };

export async function loadBuildingView(efaId?: string): Promise<BuildingView | null> {
  try {
    const sheet = await loadBuildingSheet(efaId);
    const efas = await Promise.all(sheet.efas.map(async (e): Promise<BuildingEfaInput> => {
      // Surface propre de l'EFA ; à défaut (D14), celle du bâtiment s'il n'a qu'une EFA.
      const surfaceM2 = e.ownSurface ?? (sheet.efas.length === 1 ? sheet.surfaceTotal : 0);
      try {
        const c = await loadConformite(e.id);
        const kwhPerM2 = c.current && surfaceM2 > 0 ? c.current.consumptionKwh / surfaceM2 : null;
        return { id: e.id, label: e.label, surfaceM2, status: c.verdict.main.status, kwhPerM2 };
      } catch {
        return { id: e.id, label: e.label, surfaceM2, status: null, kwhPerM2: null };
      }
    }));
    return {
      label: `${sheet.address}, ${sheet.postcode} ${sheet.city}`,
      selectedEfaId: sheet.selectedEfaId,
      model: buildBuildingModel(sheet.surfaceTotal, efas),
    };
  } catch {
    return null;
  }
}
