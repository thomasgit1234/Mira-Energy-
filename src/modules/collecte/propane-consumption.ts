// Tâche 2.1 — livraisons de propane → consommations mensuelles. PUR (serveur et navigateur) : testé dans propane-consumption.test.ts.
//
// Une livraison N'EST PAS la consommation du mois. Hypothèse (D23, à confirmer avec Mira) : chaque livraison remplace le propane
// consommé depuis la livraison précédente ; sa masse est répartie à parts égales sur les jours de cet intervalle
// (du jour de la livraison précédente inclus au jour de la livraison exclu).
// - La PREMIÈRE livraison ne fait que remplir la citerne : on ignore ce qui a été consommé avant, rien ne lui est attribué.
// - Après la dernière livraison, la consommation est inconnue : rien n'est inventé.
// - Seuls les mois entièrement couverts sont proposés à l'enregistrement.
import { MIN_YEAR, maxYear } from "@/lib/domain";

/** kWh PCI par kg de gaz propane. Arrêté du 10 avril 2020, annexe I (version en vigueur au 24 mars 2026, Légifrance). */
export const PROPANE_KWH_PER_KG = 12.66;
export const PROPANE_FACTOR_SOURCE = "arrêté du 10 avril 2020, annexe I : 1 kg de gaz propane = 12,66 kWh PCI";
/** Au-delà de ce nombre de jours entre deux livraisons, une facture manque peut-être (avertissement, jamais un blocage). */
export const LONG_GAP_DAYS = 120;
/** Masse volumique plausible du propane liquide (kg/l) ; en dehors : erreur de lecture ou de saisie. */
export const DENSITY_RANGE = { min: 0.45, max: 0.6 } as const;

export type DeliveryText = { date: string; litres: string; density: string };
export type Delivery = { date: string; litres: number; density: number; kg: number };
export type DeliveryIssue = { field: keyof DeliveryText; message: string };

const DAY_MS = 86_400_000;
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
const dayOf = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);

function num(text: string): number {
  const t = text.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

/** Masse livrée (kg) = litres × masse volumique, au gramme près (pas d'arrondi au dixième avant les calculs). */
export const massKg = (litres: number, density: number) => round(litres * density, 3);

/** Contrôle d'une livraison relue (texte des cases) : même fonction dans le formulaire et sur le serveur. */
export function checkDelivery(d: DeliveryText, now = new Date()): { ok: true; delivery: Delivery } | { ok: false; issues: DeliveryIssue[] } {
  const issues: DeliveryIssue[] = [];
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(d.date) && !Number.isNaN(Date.parse(`${d.date}T00:00:00Z`))
    && new Date(`${d.date}T00:00:00Z`).toISOString().slice(0, 10) === d.date;
  const year = Number(d.date.slice(0, 4));
  if (!valid) issues.push({ field: "date", message: "Date de livraison invalide." });
  else if (year < MIN_YEAR || year > maxYear(now) || d.date > now.toISOString().slice(0, 10)) {
    issues.push({ field: "date", message: `Date hors période (de ${MIN_YEAR} à aujourd'hui).` });
  }
  const litres = num(d.litres);
  if (!(litres > 0)) issues.push({ field: "litres", message: "Litres : un nombre supérieur à 0." });
  const density = num(d.density);
  if (!(density >= DENSITY_RANGE.min && density <= DENSITY_RANGE.max)) {
    issues.push({ field: "density", message: "Masse volumique entre 0,45 et 0,60 kg/l." });
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, delivery: { date: d.date, litres, density, kg: massKg(litres, density) } };
}

export type DuplicateInput = { number: string | null; deliveryNumber: string | null; deliveryDate: string | null; litres: number | null; density: number | null };
/** EXACT = même facture déjà lue (fichier importé deux fois) ; SUSPECT = deux factures pour la même date et la même quantité. */
export type DuplicateKind = "EXACT" | "SUSPECT" | null;

/** Pour chaque livraison : doublon d'une livraison PRÉCÉDENTE de la liste, ou null. */
export function findDuplicates(list: DuplicateInput[]): DuplicateKind[] {
  return list.map((d, i) => {
    const before = list.slice(0, i);
    if (d.number !== null && before.some((b) => b.number === d.number && b.deliveryNumber === d.deliveryNumber)) return "EXACT";
    const same = (b: DuplicateInput) => b.deliveryDate === d.deliveryDate && b.litres === d.litres && b.density === d.density;
    return d.deliveryDate !== null && d.litres !== null && before.some(same) ? "SUSPECT" : null;
  });
}

export type MonthUse = { year: number; month: number; kg: number; kwh: number };
export type YearUse = { year: number; deliveredKg: number; usedKg: number; usedKwh: number; completeMonths: number };
export type PropaneUse = {
  /** Mois entièrement couverts, dans l'ordre : les seuls enregistrés. */
  months: MonthUse[];
  /** Année civile : masse livrée (dates de livraison) et masse consommée (mois complets). */
  years: YearUse[];
  warnings: string[];
};

const frDay = (iso: string) => iso.split("-").reverse().join("/");

export function spreadDeliveries(deliveries: Delivery[]): PropaneUse {
  const warnings: string[] = [];
  // Plusieurs livraisons le même jour = un seul remplissage.
  const byDate = new Map<string, number>();
  for (const d of deliveries) byDate.set(d.date, (byDate.get(d.date) ?? 0) + d.kg);
  const fills = [...byDate].map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date));
  if (fills.length === 1) warnings.push("Une seule livraison : il en faut au moins deux pour estimer une consommation.");

  const acc = new Map<string, { kg: number; days: number }>();
  for (let i = 1; i < fills.length; i++) {
    const from = dayOf(fills[i - 1].date), to = dayOf(fills[i].date);
    if (to - from > LONG_GAP_DAYS) {
      warnings.push(`${to - from} jours entre les livraisons du ${frDay(fills[i - 1].date)} et du ${frDay(fills[i].date)} : une facture manque peut-être.`);
    }
    const perDay = fills[i].kg / (to - from);
    for (let day = from; day < to; day++) {
      const key = new Date(day * DAY_MS).toISOString().slice(0, 7);
      const m = acc.get(key) ?? { kg: 0, days: 0 };
      m.kg += perDay;
      m.days += 1;
      acc.set(key, m);
    }
  }

  const months: MonthUse[] = [...acc]
    .map(([key, m]) => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5)), ...m }))
    .filter((m) => m.days === new Date(Date.UTC(m.year, m.month, 0)).getUTCDate())
    .sort((a, b) => a.year - b.year || a.month - b.month)
    .map((m) => ({ year: m.year, month: m.month, kg: round(m.kg, 2), kwh: round(m.kg * PROPANE_KWH_PER_KG, 2) }));

  const yearSet = [...new Set([...fills.map((f) => Number(f.date.slice(0, 4))), ...months.map((m) => m.year)])].sort();
  const years = yearSet.map((year) => {
    const mine = months.filter((m) => m.year === year);
    return {
      year,
      deliveredKg: round(fills.filter((f) => f.date.startsWith(`${year}-`)).reduce((s, f) => s + f.kg, 0), 1),
      usedKg: round(mine.reduce((s, m) => s + m.kg, 0), 1),
      usedKwh: round(mine.reduce((s, m) => s + m.kwh, 0), 0),
      completeMonths: mine.length,
    };
  });
  return { months, years, warnings };
}
