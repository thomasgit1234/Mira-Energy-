// Suppression de consommations — règles PURES (serveur et navigateur) : testées dans deletion.test.ts.

/** Mot à taper pour confirmer (contrôlé à l'écran ET par le serveur). */
export const CONFIRM_WORD = "SUPPRIMER";

export type DeletableMonth = { month: number; kwh: number; validated: boolean };
/** Unité de sélection : une année × une énergie × une origine. */
export type DeletableGroup = { year: number; energyType: string; source: string; months: DeletableMonth[] };

export function groupForDeletion(
  records: { year: number; energyType: string; months: { month: number; kwh: number; validated: boolean; source: string }[] }[],
): DeletableGroup[] {
  const groups = new Map<string, DeletableGroup>();
  for (const r of records) {
    for (const { source, month, kwh, validated } of r.months) {
      const key = groupKey({ year: r.year, energyType: r.energyType, source });
      const g = groups.get(key) ?? { year: r.year, energyType: r.energyType, source, months: [] };
      g.months.push({ month, kwh, validated });
      groups.set(key, g);
    }
  }
  return [...groups.values()]
    .map((g) => ({ ...g, months: g.months.sort((a, b) => a.month - b.month) }))
    .sort((a, b) => b.year - a.year || a.energyType.localeCompare(b.energyType) || a.source.localeCompare(b.source));
}

export const groupKey = (g: { year: number; energyType: string; source: string }) => `${g.year}|${g.energyType}|${g.source}`;

/** Ce que la suppression ferait : affiché AVANT de confirmer. */
export function previewDeletion(groups: DeletableGroup[], includeValidated: boolean) {
  const all = groups.flatMap((g) => g.months);
  const removed = includeValidated ? all : all.filter((m) => !m.validated);
  return {
    months: removed.length,
    kwh: Math.round(removed.reduce((s, m) => s + m.kwh, 0)),
    keptValidated: all.length - removed.length,
    years: [...new Set(groups.filter((g) => g.months.some((m) => includeValidated || !m.validated)).map((g) => g.year))].sort(),
  };
}

/** Sauvegarde au format de l'import CSV (annee;mois;energie;kwh) : réimportable. L'origine et la validation ne sont pas restaurées. */
export function backupCsv(groups: DeletableGroup[]): string {
  const names: Record<string, string> = { ELECTRICITY: "electricite", GAS: "gaz", PROPANE: "propane" };
  const lines = groups
    .flatMap((g) => g.months.map((m) => ({ ...m, year: g.year, energy: names[g.energyType] ?? g.energyType })))
    .sort((a, b) => a.year - b.year || a.energy.localeCompare(b.energy) || a.month - b.month)
    .map((m) => `${m.year};${m.month};${m.energy};${String(m.kwh).replace(".", ",")}`);
  return ["annee;mois;energie;kwh", ...lines, ""].join("\r\n");
}
