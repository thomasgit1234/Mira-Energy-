// Maquette 3D du bâtiment : répartition des EFA en étages. PUR (serveur et navigateur) : testé dans building-model.test.ts.
//
// Représentation SCHÉMATIQUE, pas un relevé : le nombre de niveaux dessinés vient de la surface (≈ 350 m² par niveau, borné
// entre 3 et 7) et chaque EFA reçoit des niveaux en proportion de sa surface (au moins un). La surface du bâtiment qui n'est
// attribuée à aucune EFA visible apparaît en « autres surfaces ». La couleur d'une EFA = son verdict 2030.
import type { VerdictStatus } from "@/modules/conformite";

export type BuildingEfaInput = {
  id: string;
  label: string;
  surfaceM2: number;
  /** Verdict 2030 ; null = non calculé (données manquantes, erreur). */
  status: VerdictStatus | null;
  /** Consommation brute de l'année suivie par m² ; null si inconnue. */
  kwhPerM2: number | null;
};

export type BuildingTone = "ok" | "ko" | "warn" | "none" | "other";

export type BuildingSegment = {
  key: string;
  efaId: string | null;
  label: string;
  surfaceM2: number;
  /** Part de la surface du bâtiment, entre 0 et 1. */
  share: number;
  levels: number;
  tone: BuildingTone;
  statusLabel: string;
  kwhPerM2: number | null;
};

export type BuildingModel = {
  totalM2: number;
  segments: BuildingSegment[];
  /** Niveau par niveau, du rez-de-chaussée vers le toit : indice dans `segments`. */
  levels: number[];
};

export const M2_PER_LEVEL = 350;
export const LEVEL_RANGE = { min: 3, max: 7 } as const;
/** En dessous de cette part, la surface non attribuée n'est pas dessinée. */
const OTHER_MIN_SHARE = 0.02;

const TONES: Record<VerdictStatus, { tone: BuildingTone; label: string }> = {
  CONFORME: { tone: "ok", label: "Conforme 2030" },
  NON_CONFORME: { tone: "ko", label: "Non conforme 2030" },
  INDETERMINE: { tone: "warn", label: "Indéterminé" },
};

export function buildBuildingModel(surfaceTotal: number, efas: BuildingEfaInput[]): BuildingModel {
  const clean = efas.map((e) => ({ ...e, surfaceM2: Number.isFinite(e.surfaceM2) && e.surfaceM2 > 0 ? e.surfaceM2 : 0 }));
  const assigned = clean.reduce((s, e) => s + e.surfaceM2, 0);
  const totalM2 = Math.max(Number.isFinite(surfaceTotal) && surfaceTotal > 0 ? surfaceTotal : 0, assigned);

  const parts: Omit<BuildingSegment, "levels" | "share">[] = clean.map((e) => ({
    key: e.id, efaId: e.id, label: e.label, surfaceM2: e.surfaceM2,
    tone: e.status ? TONES[e.status].tone : "none", statusLabel: e.status ? TONES[e.status].label : "Verdict non calculé",
    kwhPerM2: e.kwhPerM2 !== null && Number.isFinite(e.kwhPerM2) ? e.kwhPerM2 : null,
  }));
  const other = totalM2 - assigned;
  if (totalM2 === 0 || other / totalM2 >= OTHER_MIN_SHARE) {
    parts.push({ key: "autres", efaId: null, label: "Autres surfaces du bâtiment", surfaceM2: other, tone: "other", statusLabel: "Hors EFA affichées", kwhPerM2: null });
  }

  const n = Math.max(parts.length, Math.min(LEVEL_RANGE.max, Math.max(LEVEL_RANGE.min, Math.round(totalM2 / M2_PER_LEVEL))));
  // Plus forts restes, avec au moins un niveau par partie.
  const weights = parts.map((p) => (totalM2 > 0 ? p.surfaceM2 / totalM2 : 1 / parts.length));
  const quota = weights.map((w) => w * n);
  const levelsOf = quota.map((q) => Math.max(1, Math.floor(q)));
  let left = n - levelsOf.reduce((s, l) => s + l, 0);
  const order = quota.map((q, i) => ({ i, rest: q - Math.floor(q) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) levelsOf[order[k].i] += 1;
  while (left < 0) {
    // Trop de niveaux à cause du minimum de 1 : on retire aux plus grandes parties.
    const big = levelsOf.indexOf(Math.max(...levelsOf));
    levelsOf[big] -= 1;
    left += 1;
  }

  const segments = parts.map((p, i) => ({ ...p, share: weights[i], levels: levelsOf[i] }));
  return { totalM2, segments, levels: segments.flatMap((s, i) => Array<number>(s.levels).fill(i)) };
}
