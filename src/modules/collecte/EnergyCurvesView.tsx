"use client";
// Page /collecte/courbes — un graphique par énergie (SVG sans dépendance), à partir des données renseignées.
// Deux vues : toute la période (mois par mois) ou une année (janvier → décembre), avec une année de comparaison.
// Survol ou flèches du clavier : valeur du mois. Point creux = mois non validé. Trou = mois absent (jamais relié, jamais 0).
import Link from "next/link";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { EnergyType } from "@/lib/domain";
import styles from "./EnergyCurves.module.css";
import { curveGaps, niceMax, pointsOfYear, segments, yearRanges, type CurvePoint, type EnergyCurve, type EnergyCurves } from "./curves";
import { ENERGY_LABELS, MONTH_LABELS, SOURCE_LABELS } from "./manual";

const W = 900, H = 250, LEFT = 62, RIGHT = 24, TOP = 14, BOTTOM = 30;
const PLOT_W = W - LEFT - RIGHT, PLOT_H = H - TOP - BOTTOM, BASE = TOP + PLOT_H;
const COLORS: Partial<Record<string, string>> = { ELECTRICITY: "#2a78d6", GAS: "#c2571a", PROPANE: "#7a3fa8" };
const FALLBACK = "#0e5c54"; // énergie ajoutée plus tard à domain.ts
const COMPARE = "#6b7773";
const MONTHS_SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const label = (e: EnergyType) => ENERGY_LABELS[e] ?? e;
/** Écran étroit : le graphique défile ; on l'ouvre sur la période la plus récente. */
const scrollToEnd = (el: HTMLDivElement | null) => { if (el) el.scrollLeft = el.scrollWidth; };

type Mode = "PERIODE" | "ANNEE";

type ChartProps = {
  curve: EnergyCurve; points: CurvePoint[]; compare: CurvePoint[] | null; compareYear: number | null;
  yMax: number; mode: Mode; axisYears: number[];
};

function Chart({ curve, points, compare, compareYear, yMax, mode, axisYears }: ChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const color = COLORS[curve.energyType] ?? FALLBACK;
  const n = points.length; // toujours un multiple de 12, donc au moins 12
  const x = (i: number) => LEFT + (i / (n - 1)) * PLOT_W;
  const y = (kwh: number) => BASE - (kwh / yMax) * PLOT_H;
  const path = (pts: CurvePoint[], seg: number[]) => seg.map((i) => `${x(i)},${y(pts[i].kwh!)}`).join(" ");
  const lines = segments(points);
  const compareLines = compare ? segments(compare) : [];
  // Sur toute la période : points dessinés seulement s'ils sont isolés ou non validés (sinon la courbe devient illisible).
  const isolated = new Set(lines.filter((s) => s.length === 1).flat());
  const showDot = (i: number) => mode === "ANNEE" || isolated.has(i) || !points[i].validated;
  const yearStep = Math.max(1, Math.ceil(axisYears.length / 16));

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setActive(Math.min(n - 1, Math.max(0, Math.round(((px - LEFT) / PLOT_W) * (n - 1)))));
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    setActive((a) => Math.min(n - 1, Math.max(0, (a ?? (step > 0 ? -1 : n)) + step)));
  }

  const p = active === null ? null : points[active];
  const c = active === null || !compare ? null : compare[active];
  const from = points[0].year, to = points[n - 1].year;
  return (
    <div className={styles.chartScroll} ref={mode === "PERIODE" ? scrollToEnd : undefined}>
      <div className={styles.chartBox}>
        <svg viewBox={`0 0 ${W} ${H}`} className={styles.chart} role="img" tabIndex={0} data-testid={`chart-${curve.energyType}`}
          aria-label={`${label(curve.energyType)} : kWh par mois, ${from === to ? from : `${from} à ${to}`}. Flèches gauche et droite pour lire les valeurs ; tableau sous le graphique.`}
          onPointerMove={onMove} onPointerLeave={() => setActive(null)} onKeyDown={onKey} onBlur={() => setActive(null)}>
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <g key={f}>
              <line x1={LEFT} x2={W - RIGHT} y1={y(f * yMax)} y2={y(f * yMax)} stroke={f === 0 ? "#b9c4bf" : "#e8edeb"} />
              <text x={LEFT - 8} y={y(f * yMax) + 4} textAnchor="end" className={styles.axis}>{nf.format(f * yMax)}</text>
            </g>
          ))}
          {mode === "PERIODE"
            ? axisYears.map((yr, i) => i % yearStep === 0 && (
                <g key={yr}>
                  <line x1={x(i * 12)} x2={x(i * 12)} y1={BASE} y2={BASE + 5} stroke="#b9c4bf" />
                  <text x={x(i * 12 + 5.5)} y={BASE + 20} textAnchor="middle" className={styles.axis}>{yr}</text>
                </g>
              ))
            : MONTHS_SHORT.map((m, i) => <text key={m} x={x(i)} y={BASE + 20} textAnchor="middle" className={styles.axis}>{m}</text>)}

          {active !== null && <line x1={x(active)} x2={x(active)} y1={TOP} y2={BASE} stroke="#8b9793" strokeDasharray="3 3" />}
          {compare && compareLines.map((s) => s.length === 1
            ? <circle key={s[0]} cx={x(s[0])} cy={y(compare[s[0]].kwh!)} r="3" fill={COMPARE} />
            : <polyline key={s[0]} points={path(compare, s)} fill="none" stroke={COMPARE} strokeWidth="2" strokeDasharray="6 4" strokeLinejoin="round" />)}
          {lines.map((s) => (
            <polyline key={s[0]} points={path(points, s)} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {points.map((pt, i) => pt.kwh !== null && showDot(i) && (
            <circle key={i} cx={x(i)} cy={y(pt.kwh)} r={mode === "ANNEE" ? 4 : 2.2} fill={pt.validated ? color : "#fff"}
              stroke={color} strokeWidth={mode === "ANNEE" ? 2 : 1.2} />
          ))}
          {p && p.kwh !== null && (
            <circle cx={x(active!)} cy={y(p.kwh)} r="6" fill={p.validated ? color : "#fff"} stroke={p.validated ? "#fff" : color} strokeWidth="2" />
          )}
        </svg>
        {p && (
          <div className={`${styles.tip} ${x(active!) > W / 2 ? styles.tipLeft : ""}`} style={{ left: `${(x(active!) / W) * 100}%` }} role="status">
            <strong>{MONTH_LABELS[p.month - 1]} {p.year}</strong>
            <span>{p.kwh === null ? "non renseigné" : `${nf.format(p.kwh)} kWh`}</span>
            {p.kwh !== null && <small>{SOURCE_LABELS[p.source ?? ""] ?? p.source} · {p.validated ? "validé" : "non validé"}</small>}
            {compareYear !== null && <span className={styles.tipCompare}>{compareYear} : {c?.kwh == null ? "non renseigné" : `${nf.format(c.kwh)} kWh`}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

function ValuesTable({ curve }: { curve: EnergyCurve }) {
  return (
    <details className={styles.values}>
      <summary>Voir les valeurs</summary>
      <div className={styles.chartScroll}>
        <table className={styles.table}>
          <thead>
            <tr><th scope="col">Année</th>{MONTHS_SHORT.map((m) => <th key={m} scope="col">{m}</th>)}<th scope="col">Total (kWh)</th></tr>
          </thead>
          <tbody>
            {curve.years.map((yr) => (
              <tr key={yr.year}>
                <th scope="row">{yr.year}</th>
                {pointsOfYear(curve, yr.year).map((pt) => <td key={pt.month}>{pt.kwh === null ? "—" : `${nf.format(pt.kwh)}${pt.validated ? "" : " *"}`}</td>)}
                <td><strong>{nf.format(yr.totalKwh)}</strong>{yr.monthCount < 12 ? ` (${yr.monthCount}/12)` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>— : mois non renseigné · * : mois non validé</p>
    </details>
  );
}

export function EnergyCurvesView({ data }: { data: EnergyCurves }) {
  const { axisYears, curves } = data;
  const years = [...new Set(curves.flatMap((c) => c.years.map((y) => y.year)))].sort((a, b) => b - a);
  const [mode, setMode] = useState<Mode>("PERIODE");
  const [year, setYear] = useState(years[0] ?? 0);
  const [compareYear, setCompareYear] = useState<number | null>(null);
  const [sameScale, setSameScale] = useState(false);
  const compared = mode === "ANNEE" && compareYear !== year ? compareYear : null;

  const views = curves.map((curve) => {
    const points = mode === "ANNEE" ? pointsOfYear(curve, year) : curve.points;
    const compare = compared === null ? null : pointsOfYear(curve, compared);
    const all = [...points, ...(compare ?? [])];
    return { curve, points, compare, max: Math.max(0, ...all.map((pt) => pt.kwh ?? 0)), empty: all.every((pt) => pt.kwh === null) };
  });
  const globalMax = Math.max(0, ...views.map((v) => v.max));

  return (
    <div data-testid="energy-curves">
      {years.length > 0 && (
        <div className={styles.toolbar}>
          <label>Affichage
            <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              <option value="PERIODE">Toute la période</option>
              <option value="ANNEE">Une année</option>
            </select>
          </label>
          {mode === "ANNEE" && (
            <>
              <label>Année
                <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
                  {years.map((yr) => <option key={yr} value={yr}>{yr}</option>)}
                </select>
              </label>
              <label>Comparer à
                <select value={compared ?? ""} onChange={(e) => setCompareYear(e.target.value === "" ? null : Number(e.target.value))}>
                  <option value="">aucune</option>
                  {years.filter((yr) => yr !== year).map((yr) => <option key={yr} value={yr}>{yr}</option>)}
                </select>
              </label>
            </>
          )}
          <label className={styles.check}>
            <input type="checkbox" checked={sameScale} onChange={(e) => setSameScale(e.target.checked)} /> Même échelle pour toutes les énergies
          </label>
        </div>
      )}

      {views.map(({ curve, points, compare, max, empty }) => {
        const color = COLORS[curve.energyType] ?? FALLBACK;
        const shown = mode === "ANNEE" ? curve.years.find((yr) => yr.year === year) : curve.years[curve.years.length - 1];
        const { incomplete, missing } = curveGaps(curve);
        return (
          <section key={curve.energyType} className={styles.card} style={{ borderTopColor: color }} aria-labelledby={`t-${curve.energyType}`}
            data-testid={`energy-${curve.energyType}`} data-months={curve.monthCount}>
            <div className={styles.head}>
              <h2 id={`t-${curve.energyType}`}>{label(curve.energyType)} <span className={styles.unit}>kWh par mois</span></h2>
              {curve.monthCount > 0 && (
                <p className={styles.facts}>
                  {shown && <span><strong>{nf0.format(shown.totalKwh)} kWh</strong> en {shown.year}{shown.monthCount < 12 ? ` (${shown.monthCount}/12 mois)` : ""}</span>}
                  <span>{curve.monthCount} mois renseignés, {curve.validatedCount} validés</span>
                </p>
              )}
            </div>
            {curve.monthCount === 0 ? (
              <p className={styles.empty}>Aucune donnée renseignée. <Link href="/collecte/saisie">Saisir</Link> ou <Link href="/collecte/import">importer un fichier</Link>.</p>
            ) : empty ? (
              <p className={styles.empty}>Aucune donnée pour cette énergie en {compared === null ? year : `${year} ni en ${compared}`}.</p>
            ) : (
              <>
                <Chart key={`${mode}-${year}-${compared ?? ""}`} curve={curve} points={points} compare={compare} compareYear={compared} mode={mode}
                  axisYears={axisYears} yMax={niceMax(sameScale ? globalMax : max)} />
                {compared !== null && (
                  <p className={styles.legend}>
                    <span><i style={{ borderTopColor: color }} /> {year}</span>
                    <span><i style={{ borderTopColor: COMPARE, borderTopStyle: "dashed" }} /> {compared}</span>
                  </p>
                )}
              </>
            )}
            {(incomplete.length > 0 || missing.length > 0) && (
              <p className={styles.note} data-testid={`gaps-${curve.energyType}`}>
                {incomplete.length > 0 && <>Années incomplètes : {incomplete.map((yr) => `${yr.year} (${yr.monthCount}/12)`).join(", ")}. </>}
                {missing.length > 0 && <>Années sans donnée : {yearRanges(missing)}.</>}
              </p>
            )}
            {curve.monthCount > 0 && (
              <>
                {!empty && points.some((pt) => pt.kwh !== null && !pt.validated) && <p className={styles.note}>Point creux : mois non validé.</p>}
                <ValuesTable curve={curve} />
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
