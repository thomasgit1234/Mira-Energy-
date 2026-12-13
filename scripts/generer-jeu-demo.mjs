// Jeu de démonstration du jury (phase 10) : consommations et factures FICTIVES, mais cohérentes avec le climat réel.
//
//   node scripts/generer-jeu-demo.mjs            → réécrit public/exemples/jeu-demo/ (CSV + factures PDF fictives)
//
// Tout est DÉTERMINISTE (générateur pseudo-aléatoire à graine fixe) : relancer le script redonne les mêmes fichiers, et
// src/modules/conformite/jeu-demo.test.ts vérifie les chiffres annoncés dans docs/DEMO-JURY.md.
// Modèle (hypothèses de démonstration, pas des valeurs réglementaires) :
// - la part chauffage suit les degrés-jours RÉELS de la station Saint-Quentin (fichier du module climat), répartis par mois ;
// - les autres usages suivent l'activité (fermeture d'août du restaurant, confinements 2020-2021) ;
// - des travaux font baisser la consommation (LED 2016, GTB 2022, pompe à chaleur 2023, cuisine 2023-2024) ;
// - ±2 % de bruit par mois. 2026 s'arrête en novembre (année en cours, donc incomplète).
// Les factures sont celles d'un fournisseur FICTIF (« Énergie Démo ») : aucune imitation d'un fournisseur réel.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "public/exemples/jeu-demo";
const CLIMATE = "data/referentiels/climat/coefficients_saint_quentin_02320001.csv";
const HDD_NORMAL = 2800; // échelle du modèle (≈ moyenne 2001-2020 de la station) : pas une valeur réglementaire
const HDD_2026 = 2550; // 2026 absente du fichier : hypothèse de génération seulement
const LAST_MONTH_2026 = 11;

// Répartition mensuelle des degrés-jours de chauffage (profil type du nord de la France, somme = 1).
const HEAT_PROFILE = [0.17, 0.15, 0.13, 0.09, 0.045, 0.015, 0.005, 0.005, 0.025, 0.075, 0.13, 0.16];

// --- Climat réel (colonnes annee;dju_chauffage;dju_climatisation) ---
const hdd = new Map(
  readFileSync(CLIMATE, "utf8").trim().split(/\r?\n/).slice(1).map((l) => l.split(";")).map(([y, h]) => [Number(y), Number(h)]),
);
const hddOf = (y) => hdd.get(y) ?? HDD_2026;

// --- Pseudo-aléatoire à graine fixe (mulberry32) ---
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Coefficient d'une année, interpolé entre des années repères (constant hors bornes). */
function trend(points) {
  const years = Object.keys(points).map(Number).sort((a, b) => a - b);
  return (y) => {
    if (y <= years[0]) return points[years[0]];
    for (let i = 1; i < years.length; i++) {
      const [a, b] = [years[i - 1], years[i]];
      if (y <= b) return points[a] + ((points[b] - points[a]) * (y - a)) / (b - a);
    }
    return points[years[years.length - 1]];
  };
}

/** Activité du mois (1 = normale) : confinements 2020-2021, et fermeture d'août pour le restaurant. */
function activity(y, m, restaurant) {
  let a = 1;
  if (y === 2020) a = { 3: 0.45, 4: 0.3, 5: 0.35, 6: 0.75, 11: 0.45, 12: 0.5 }[m] ?? 1;
  if (y === 2021) a = { 1: 0.45, 2: 0.45, 3: 0.45, 4: 0.4, 5: 0.55, 6: 0.85 }[m] ?? 1;
  if (!restaurant && (y === 2020 || y === 2021) && a < 1) a = 0.6 + 0.4 * a; // bureaux : télétravail, pas de fermeture
  if (restaurant && m === 8) a *= 0.4; // trois semaines de congés
  return a;
}

/** Une EFA : postes annuels (kWh, année de climat normale) et leurs évolutions. */
const EFAS = {
  restaurant: {
    restaurant: true,
    seed: 1803,
    energies: {
      electricite: {
        base: 190_000, baseTrend: trend({ 2010: 1, 2015: 0.97, 2016: 0.9, 2019: 0.88, 2022: 0.8, 2023: 0.74, 2024: 0.69, 2025: 0.66, 2026: 0.64 }),
        heat: 60_000, heatTrend: trend({ 2010: 1, 2019: 0.95, 2022: 0.75, 2023: 0.62, 2024: 0.58, 2025: 0.55, 2026: 0.54 }),
      },
      gaz: { base: 175_000, baseTrend: trend({ 2010: 1, 2019: 0.95, 2022: 0.85, 2023: 0.78, 2024: 0.73, 2025: 0.7, 2026: 0.69 }), heat: 0 },
    },
  },
  bureaux: {
    restaurant: false,
    seed: 401,
    energies: {
      electricite: {
        base: 38_000, baseTrend: trend({ 2010: 1, 2016: 0.93, 2019: 0.9, 2023: 0.85, 2025: 0.82, 2026: 0.81 }),
        heat: 12_000, heatTrend: trend({ 2010: 1, 2019: 0.95, 2023: 0.85, 2025: 0.8, 2026: 0.79 }),
      },
      propane: { base: 0, heat: 45_000, heatTrend: trend({ 2010: 1, 2019: 0.95, 2023: 0.84, 2025: 0.78, 2026: 0.77 }) },
    },
  },
};

/** Lignes { year, month, energy, kwh } d'une EFA, de 2010 à novembre 2026. */
function generate(efa) {
  const rand = rng(efa.seed);
  const rows = [];
  for (let y = 2010; y <= 2026; y++) {
    for (let m = 1; m <= (y === 2026 ? LAST_MONTH_2026 : 12); m++) {
      for (const [energy, e] of Object.entries(efa.energies)) {
        const base = (e.base * (e.baseTrend?.(y) ?? 1) * activity(y, m, efa.restaurant)) / 12;
        const heat = e.heat * (e.heatTrend?.(y) ?? 1) * (hddOf(y) / HDD_NORMAL) * HEAT_PROFILE[m - 1];
        const noise = 1 + (rand() - 0.5) * 0.04;
        rows.push({ year: y, month: m, energy, kwh: Math.round((base + heat) * noise) });
      }
    }
  }
  return rows;
}

const csv = (rows) => ["annee;mois;energie;kwh", ...rows.map((r) => `${r.year};${r.month};${r.energy};${r.kwh}`)].join("\n") + "\n";

// --- PDF minimal (police standard Helvetica, encodage WinAnsi) : une page par facture ---
const pdfText = (s) => Buffer.from(s.replace(/[\\()]/g, (c) => `\\${c}`), "latin1").toString("latin1");

function pdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  const catalog = add(""), pagesObj = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const bold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids = pages.map((ops) => {
    const stream = ops.join("\n");
    const content = add(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    return add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Contents ${content} 0 R /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >> >>`);
  });
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = Buffer.byteLength(out, "latin1");
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const fr = (n, d = 0) => n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/[  ]/g, " ");
const day = (y, m, d) => `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

const COEFFICIENT = 11.2; // kWh PCS par m³ : coefficient FICTIF de la démonstration
const PRICE_HT = 0.095; // €/kWh HT : prix FICTIF

/** Facture fictive de gaz naturel d'un mois civil (relevé). Renvoie les opérations de dessin de la page. */
function gasInvoicePage({ year, month, kwhTarget, oldIndex }) {
  const m3 = Math.round(kwhTarget / COEFFICIENT);
  const kwh = Math.round(m3 * COEFFICIENT);
  const newIndex = oldIndex + m3;
  const ht = Math.round(kwh * PRICE_HT * 100) / 100;
  const vat = Math.round(ht * 0.2 * 100) / 100;
  const nextMonth = month === 12 ? [year + 1, 1] : [year, month + 1];
  const number = `DEMO-GN-${year}-${String(month).padStart(2, "0")}`;
  const text = (x, y, size, s, f = "F1") => `BT /${f} ${size} Tf ${x} ${y} Td (${pdfText(s)}) Tj ET`;
  const ops = [
    "0.85 0.1 0.1 rg 40 770 515 40 re f", // bandeau rouge
    "1 1 1 rg",
    text(52, 785, 15, "FACTURE FICTIVE - DÉMONSTRATION", "F2"),
    "0 0 0 rg",
    text(52, 740, 10, "Document fictif généré pour la démonstration du projet Mira Énergie (PFE ECE). Aucune valeur commerciale."),
    text(52, 715, 12, "Fournisseur fictif : Énergie Démo", "F2"),
    text(52, 690, 11, `Facture fictive n° ${number} du ${day(nextMonth[0], nextMonth[1], 5)}`),
    text(52, 672, 11, "Client fictif : Restaurant de démonstration, Laon (02000)"),
    text(52, 654, 11, "Énergie : gaz naturel"),
    text(52, 636, 11, "Point de comptage fictif : DEMO-GAZ-001"),
    "0.6 0.6 0.6 RG 40 615 m 555 615 l S",
    text(52, 595, 11, `Relevé du ${day(year, month, 1)} au ${day(year, month, lastDay(year, month))}`, "F2"),
    text(52, 575, 11, `Index début : ${oldIndex} m3`),
    text(52, 557, 11, `Index fin : ${newIndex} m3`),
    text(52, 539, 11, `Volume : ${m3} m3`),
    text(52, 521, 11, `Coefficient de conversion : ${fr(COEFFICIENT, 2)} kWh/m3`),
    text(52, 503, 11, `Consommation : ${kwh} kWh PCS`, "F2"),
    "0.6 0.6 0.6 RG 40 485 m 555 485 l S",
    text(52, 465, 11, `Montant HT : ${fr(ht, 2)} EUR`),
    text(52, 447, 11, `TVA 20 % : ${fr(vat, 2)} EUR`),
    text(52, 429, 11, `Montant TTC : ${fr(ht + vat, 2)} EUR`, "F2"),
    text(52, 80, 9, "FICTIF - prix, index et coefficient inventés pour la démonstration. Ne pas utiliser comme justificatif."),
  ];
  return { ops, kwh, newIndex, number };
}

// --- Écriture ---
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "factures-gaz-2026"), { recursive: true });

const resto = generate(EFAS.restaurant);
const bureaux = generate(EFAS.bureaux);

// Restaurant : historique 2010-2025 (électricité + gaz), électricité 2026, gaz 2026 en factures PDF fictives.
writeFileSync(join(OUT, "restaurant-2010-2025.csv"), csv(resto.filter((r) => r.year <= 2025)));
writeFileSync(join(OUT, "restaurant-2026-electricite.csv"), csv(resto.filter((r) => r.year === 2026 && r.energy === "electricite")));

let index = 48_200;
const gas2026 = [];
for (const r of resto.filter((x) => x.year === 2026 && x.energy === "gaz")) {
  const page = gasInvoicePage({ year: 2026, month: r.month, kwhTarget: r.kwh, oldIndex: index });
  index = page.newIndex;
  gas2026.push({ ...r, kwh: page.kwh });
  writeFileSync(join(OUT, "factures-gaz-2026", `${page.number}.pdf`), pdf([page.ops]));
}
// Plan B : les mêmes kWh que les factures, en CSV.
writeFileSync(join(OUT, "restaurant-2026-gaz-plan-b.csv"), csv(gas2026));

// Bureaux : tout en CSV (électricité + propane en kWh), jusqu'à novembre 2026.
writeFileSync(join(OUT, "bureaux-2010-2026.csv"), csv(bureaux));

// Résumé annuel (énergie facturée), pour relire rapidement.
const sum = (rows) => {
  const t = new Map();
  for (const r of rows) t.set(`${r.year}|${r.energy}`, (t.get(`${r.year}|${r.energy}`) ?? 0) + r.kwh);
  return t;
};
for (const [name, rows] of [["restaurant", [...resto.filter((r) => !(r.year === 2026 && r.energy === "gaz")), ...gas2026]], ["bureaux", bureaux]]) {
  console.log(`\n${name}`);
  const t = sum(rows);
  for (let y = 2010; y <= 2026; y++) {
    const parts = [...t].filter(([k]) => k.startsWith(`${y}|`)).map(([k, v]) => `${k.split("|")[1]} ${v}`);
    console.log(`  ${y} (DJU ${hdd.get(y) ?? "?"}) : ${parts.join(" · ")}`);
  }
}
console.log(`\nFichiers écrits dans ${OUT}/`);
