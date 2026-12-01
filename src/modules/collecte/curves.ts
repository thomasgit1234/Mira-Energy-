// Courbes par énergie (page /collecte/courbes). Fonctions PURES : testées dans curves.test.ts, utilisables côté navigateur.
//
// Règles :
// - on montre les données TELLES QUE RENSEIGNÉES (kWh bruts, par mois) : aucune correction, aucune interpolation ;
// - un mois absent reste un trou (null), jamais 0 ; un 0 saisi reste un 0 ;
// - toutes les énergies partagent le même axe des temps (de la première à la dernière année renseignée, toutes énergies) ;
// - une énergie de domain.ts sans donnée donne une courbe vide (la page propose de la renseigner).
import { ENERGY_TYPES, type EnergyType } from "@/lib/domain";

export type CurveRecord = {
  energyType: string;
  year: number;
  months: { month: number; kwh: number; validated: boolean; source: string }[];
};

export type CurvePoint = { year: number; month: number; kwh: number | null; validated: boolean; source: string | null };

export type CurveYear = { year: number; totalKwh: number; monthCount: number };

export type EnergyCurve = {
  energyType: EnergyType;
  /** 12 points par année de l'axe commun, dans l'ordre du temps ; kwh = null si le mois n'est pas renseigné. */
  points: CurvePoint[];
  /** Années ayant au moins un mois renseigné, dans l'ordre. */
  years: CurveYear[];
  monthCount: number;
  validatedCount: number;
};

export type EnergyCurves = {
  /** Années de l'axe commun (continues) ; vide si aucune donnée. */
  axisYears: number[];
  curves: EnergyCurve[];
};

const round2 = (v: number) => Math.round(v * 100) / 100;

export function buildEnergyCurves(records: CurveRecord[], energyTypes: readonly EnergyType[] = ENERGY_TYPES): EnergyCurves {
  const known = records.filter((r) => (energyTypes as readonly string[]).includes(r.energyType) && r.months.length > 0);
  const years = known.map((r) => r.year);
  const first = Math.min(...years);
  const axisYears = years.length === 0 ? [] : Array.from({ length: Math.max(...years) - first + 1 }, (_, i) => first + i);

  const curves = energyTypes.map((energyType): EnergyCurve => {
    const mine = known.filter((r) => r.energyType === energyType);
    const byMonth = new Map(mine.flatMap((r) => r.months.map((m) => [`${r.year}-${m.month}`, m] as const)));
    const points = axisYears.flatMap((year) =>
      Array.from({ length: 12 }, (_, i): CurvePoint => {
        const m = byMonth.get(`${year}-${i + 1}`);
        return { year, month: i + 1, kwh: m?.kwh ?? null, validated: m?.validated ?? false, source: m?.source ?? null };
      }),
    );
    const filled = points.filter((p) => p.kwh !== null);
    return {
      energyType,
      points,
      years: axisYears
        .map((year) => {
          const ofYear = filled.filter((p) => p.year === year);
          return { year, totalKwh: round2(ofYear.reduce((s, p) => s + p.kwh!, 0)), monthCount: ofYear.length };
        })
        .filter((y) => y.monthCount > 0),
      monthCount: filled.length,
      validatedCount: filled.filter((p) => p.validated).length,
    };
  });
  return { axisYears, curves };
}

/** Les 12 points d'une année (tous à null si l'année est hors de l'axe). */
export function pointsOfYear(curve: EnergyCurve, year: number): CurvePoint[] {
  return Array.from({ length: 12 }, (_, i) =>
    curve.points.find((p) => p.year === year && p.month === i + 1) ?? { year, month: i + 1, kwh: null, validated: false, source: null });
}

/** Suites de points renseignés consécutifs (indices) : une ligne par suite, pour ne jamais relier deux mois autour d'un trou. */
export function segments(points: { kwh: number | null }[]): number[][] {
  const out: number[][] = [];
  points.forEach((p, i) => {
    if (p.kwh === null) return;
    const last = out[out.length - 1];
    if (last && last[last.length - 1] === i - 1) last.push(i);
    else out.push([i]);
  });
  return out;
}

/** Années incomplètes, et années sans donnée ENTRE la première et la dernière année renseignées de cette énergie. */
export function curveGaps(curve: EnergyCurve): { incomplete: CurveYear[]; missing: number[] } {
  const incomplete = curve.years.filter((y) => y.monthCount < 12);
  if (curve.years.length === 0) return { incomplete, missing: [] };
  const have = new Set(curve.years.map((y) => y.year));
  const from = curve.years[0].year;
  const to = curve.years[curve.years.length - 1].year;
  const missing = Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((y) => !have.has(y));
  return { incomplete, missing };
}

/** [2020, 2021, 2022, 2024] → « 2020-2022, 2024 ». */
export function yearRanges(years: number[]): string {
  const out: [number, number][] = [];
  for (const y of years) {
    const last = out[out.length - 1];
    if (last && last[1] === y - 1) last[1] = y;
    else out.push([y, y]);
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ");
}

/** Haut d'axe lisible, divisible en 4 graduations : 1, 2, 4, 6, 8 × 10^n. */
export function niceMax(v: number): number {
  if (v <= 0) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 4, 6, 8, 10].find((m) => m * p >= v) ?? 10) * p;
}
