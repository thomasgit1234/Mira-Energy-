// Extraction des valeurs absolues 2030 (Cabs) de l'annexe I consolidée de l'arrêté du 1er août 2025 (« valeurs absolues VI »).
//
//   node scripts/extraire-cabs.mjs <annexe-I.pdf> [sortie.json]
//
// Le PDF (4 Mo) n'est pas versionné ; il se télécharge au Bulletin officiel du ministère :
//   https://www.bulletin-officiel.developpement-durable.gouv.fr/notice?id=Bulletinofficiel-0034142  (« ATDL2430864A_Annexe I.pdf »)
//
// Méthode (sans IA, reproductible) : lecture du texte du PDF avec sa POSITION (unpdf). Dans chaque tableau, l'en-tête
// « H1a … Mayotte » donne la position des colonnes ; chaque nombre est rattaché à la colonne la plus proche et à la
// dernière ligne « Altitude » lue. Une case vide du tableau reste absente (jamais 0). Les codes OPERAT viennent du
// référentiel d'activités v9.0 (libellé de la sous-catégorie, dans la catégorie de la section de l'arrêté).
// Contrôle : les 13 sous-catégories de la restauration doivent redonner exactement cabs_CAP18_restauration.json
// (fichier saisi et vérifié par l'équipe en novembre 2026). Tout ce qui n'est pas reconnu est listé, jamais deviné.
import { readFileSync, writeFileSync } from "node:fs";
import { getDocumentProxy } from "unpdf";

const [, , input, output = "data/referentiels/operat/cabs_valeurs_absolues_2030.json"] = process.argv;
if (!input) {
  console.error("Usage : node scripts/extraire-cabs.mjs <annexe-I.pdf> [sortie.json]");
  process.exit(1);
}

const ZONES = ["H1a", "H1b", "H1c", "H2a", "H2b", "H2c", "H2d", "H3", "Guadeloupe", "Martinique", "Guyane", "Réunion", "Mayotte"];
const REFERENTIEL = "data/referentiels/operat/referentiel_activites_OPERAT_v9.0.csv";
const CONTROLE = "data/referentiels/operat/cabs_CAP18_restauration.json";

const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/[^a-z0-9+°-]+/g, " ").trim();
const num = (s) => Number(s.replace(/\s/g, "").replace(",", "."));
const NUMBER = /^\d+(?:,\d+)?$/;

function band(text) {
  if (/1600 m ≤|≥ ?1600/.test(text)) return ">=1600";
  if (/1200 m ≤/.test(text)) return "1200-1600";
  if (/800 m ≤/.test(text)) return "800-1200";
  if (/400 m ≤/.test(text)) return "400-800";
  if (/< ?400/.test(text)) return "<400";
  return null;
}

// 1. Texte positionné, page par page, regroupé en lignes (même ordonnée à 1,5 point près).
const pdf = await getDocumentProxy(new Uint8Array(readFileSync(input)));
const lines = [];
for (let p = 1; p <= pdf.numPages; p++) {
  const items = (await (await pdf.getPage(p)).getTextContent()).items
    .filter((it) => it.str.trim() !== "")
    .map((it) => ({ str: it.str.trim(), x: it.transform[4], y: it.transform[5], w: it.width }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  for (const it of items) {
    const last = lines.at(-1);
    if (last && last.page === p && Math.abs(last.y - it.y) <= 1.5) last.items.push(it);
    else lines.push({ page: p, y: it.y, items: [it] });
  }
}
for (const l of lines) {
  l.items.sort((a, b) => a.x - b.x);
  l.text = l.items.map((i) => i.str).join(" ").replace(/\s+/g, " ");
}

// 2. Lecture des sections, titres de sous-catégories et tableaux.
const tables = [];
let section = null;
let title = null; // titre en cours de lecture (peut tenir sur plusieurs lignes)
let current = null; // sous-catégorie en cours
let table = null; // { kind: "CVC" | "USE", columns, band }
/** Colonnes d'un en-tête de zones, même coupé sur deux lignes (« H1 » / « b ») : chaque zone = premier fragment qui la commence. */
function headerColumns(index) {
  const l = lines[index];
  const tokens = lines
    .filter((o) => o.page === l.page && Math.abs(o.y - l.y) <= 10)
    .flatMap((o) => o.items)
    // « Guadeloupe Martinique » peut tenir dans un seul fragment : on le découpe, position au prorata des caractères.
    .flatMap((i) => {
      if (!i.str.includes(" ")) return [i];
      let offset = 0;
      return i.str.split(" ").map((word) => {
        const part = { str: word, x: i.x + (i.w * offset) / i.str.length, w: (i.w * word.length) / i.str.length };
        offset += word.length + 1;
        return part;
      });
    })
    .filter((i) => i.x > 150 && i.str.length >= 2 && ZONES.some((z) => z.startsWith(i.str)))
    .sort((a, b) => a.x - b.x);
  const columns = [];
  let k = 0;
  for (const tok of tokens) {
    while (k < ZONES.length && !ZONES[k].startsWith(tok.str)) k++;
    if (k === ZONES.length) break;
    columns.push({ zone: ZONES[k], center: tok.x + (tok.w * ZONES[k].length) / tok.str.length / 2 });
    k++;
  }
  return columns;
}

/**
 * Fin d'un tableau : chaque ligne de valeurs est rattachée à l'étiquette « Altitude » la plus proche verticalement sur la
 * même page (une étiquette sur deux lignes, « Référence 1400 » / « m », ne décale pas les valeurs), chaque valeur à la
 * colonne de zone la plus proche.
 */
function flush() {
  if (!table?.columns) return void (table = null);
  const target = table.kind === "CVC" ? (current.cvc ??= {}) : (current.useByZone ??= {});
  for (const row of table.rows) {
    const labels = table.labels.filter((b) => b.page === row.page);
    if (labels.length === 0) { current.problem = `valeurs sans tranche d'altitude (page ${row.page})`; continue; }
    const { band: b } = labels.reduce((best, x) => (Math.abs(x.y - row.y) < Math.abs(best.y - row.y) ? x : best));
    for (const v of row.values) {
      const c = v.x + v.w / 2;
      const col = table.columns.reduce((best, k) => (Math.abs(k.center - c) < Math.abs(best.center - c) ? k : best));
      if (Math.abs(col.center - c) > 14) { current.problem = `valeur ${v.str} hors colonne (page ${row.page})`; continue; }
      const cells = (target[b] ??= {});
      if (cells[col.zone] !== undefined) current.problem = `deux valeurs pour ${b} ${col.zone} (page ${row.page})`;
      cells[col.zone] = num(v.str);
    }
  }
  table = null;
}

for (const [index, l] of lines.entries()) {
  const t = l.text;
  const heading = /^(\d+)\) (.+)$/.exec(t);
  if (heading && l.items[0].x < 120 && !table) section = { number: Number(heading[1]), label: heading[2].trim() };
  if (title !== null || /Sous-catégorie/.test(t)) {
    if (title === null) flush();
    title = (title === null ? t.slice(t.indexOf("Sous-catégorie")) : `${title} ${t}`);
    // Fin du titre : guillemet puis « » ». L'arrêté ferme parfois par “ au lieu de ” (section Sport).
    if (/[”"]|“[^“]*“\s*»/.test(title) || title.length > 400) {
      const m = /Sous-catégorie\s*:?\s*[“"]\s*(.+?)\s*(?:[”"]|“\s*»)/.exec(title);
      if (m) {
        current = { section, label: m[1].trim(), page: l.page, cvc: null, useByZone: null, use: null, useText: null, noCvc: false };
        tables.push(current);
      }
      title = null;
    }
    continue;
  }
  if (!current) continue;
  // La mention suit le tableau de la sous-catégorie (après le « Nota »), parfois coupée sur deux lignes.
  if (/Absence de valeur CVC|pas de composante CVC|n’y a pas de composante CVC/.test(t)) current.noCvc = true;
  if (/^Composante CVC en kWh/.test(t)) { flush(); table = { kind: "CVC", columns: null, labels: [], rows: [] }; continue; }
  if (/^Composante USE en kWh/.test(t)) { flush(); table = { kind: "USE", columns: null, labels: [], rows: [] }; continue; }
  if (table && !table.columns && l.items.some((i) => i.str === "H1a")) {
    table.columns = headerColumns(index);
    if (table.columns.length !== ZONES.length) {
      current.problem = `en-tête de zones incomplet (page ${l.page} : ${table.columns.map((c) => c.zone).join(", ")})`;
      table = null;
    }
    continue;
  }
  if (table?.columns) {
    if (/^Composante USE/.test(t) || /USE étalon/.test(t)) {
      flush();
    } else {
      const b = band(t);
      if (b) table.labels.push({ band: b, page: l.page, y: l.y });
      const values = l.items.filter((i) => NUMBER.test(i.str) && i.x > 150);
      if (values.length > 0) table.rows.push({ page: l.page, y: l.y, values });
      continue;
    }
  }
  const use = /USE étalon\s*=\s*(.+)$/.exec(t);
  if (use && current.useText === null) {
    current.useText = use[1];
    const m = /^(\d{1,3}(?: \d{3})*(?:,\d+)?)\s*kWh/.exec(use[1]);
    if (m) current.use = num(m[1]);
  }
}

// 3. Codes OPERAT : libellé de la sous-catégorie, cherché dans le référentiel d'activités v9.0.
const ref = new Map();
for (const row of readFileSync(REFERENTIEL, "utf8").replace(/^﻿/, "").split(/\r?\n/).slice(1)) {
  const [cat, catLabel, code, label] = row.split(";");
  if (code && !ref.has(code)) ref.set(code, { cat, catLabel, code, label });
}
const subs = [...ref.values()];
// « sans » / « avec » et les chiffres (« 2 étoiles ») distinguent des sous-catégories : ils sont gardés.
const STOP = new Set(["de", "des", "du", "la", "le", "les", "et", "ou", "en", "au", "aux", "un", "une", "pour", "par", "dont"]);
const tokens = (s) => new Set(norm(s).split(" ").filter((w) => (w.length > 1 || /\d/.test(w)) && !STOP.has(w)).map((w) => w.replace(/(s|x)$/, "")));
/** Coefficient de Dice sur les mots (pluriels et mots vides ignorés). */
const dice = (a, b) => {
  const A = tokens(a), B = tokens(b);
  const common = [...A].filter((w) => B.has(w)).length;
  return (2 * common) / Math.max(1, A.size + B.size);
};
/** « Activité - Zone » : l'activité et la zone sont comparées séparément (sinon « sans protection … avec contrôle » se confond). */
const split = (s) => {
  const t = s.replace(/[–—]/g, "-");
  const i = t.indexOf(" - ");
  return i < 0 ? [t, ""] : [t.slice(0, i), t.slice(i + 3)];
};
const similarity = (a, b) => {
  const [pa, ra] = split(a), [pb, rb] = split(b);
  return ra && rb ? (dice(pa, pb) + dice(ra, rb)) / 2 : dice(a, b);
};

const report = { tables: tables.length, retenues: 0, problemes: [] };
const out = [];
const used = new Map();
for (const t of tables) {
  const where = `p. ${t.page}, section ${t.section?.number ?? "?"} « ${t.section?.label ?? "?"} », « ${t.label} »`;
  if (t.problem) { report.problemes.push(`${where} : ${t.problem}`); continue; }
  // Libellé complet de l'arrêté (préfixe de catégorie compris) comparé à TOUTES les sous-catégories du référentiel.
  const candidates = subs.map((s) => ({ s, score: similarity(t.label, s.label) })).sort((a, b) => b.score - a.score);
  const [first, second] = candidates;
  const cat = first ? { cat: first.s.cat } : null;
  if (!first || first.score < 0.8 || (second && second.score > first.score - 0.05)) {
    report.problemes.push(`${where} : sous-catégorie OPERAT ambiguë ou introuvable (${candidates.slice(0, 2).map((c) => `${c.s.code} ${c.score.toFixed(2)}`).join(", ")})`);
    continue;
  }
  if (used.has(first.s.code)) { report.problemes.push(`${where} : ${first.s.code} déjà pris par « ${used.get(first.s.code)} »`); continue; }
  const useOnly = t.cvc === null && t.useByZone !== null;
  // « Absence de valeur CVC » avec une USE étalon unique : seuil = USE, quelles que soient la zone et l'altitude.
  const constantUse = t.cvc === null && t.useByZone === null && t.noCvc && t.use !== null;
  if (constantUse) {
    used.set(first.s.code, t.label);
    out.push({
      code_categorie: cat.cat, code_sous_categorie: first.s.code, libelle_referentiel: first.s.label, libelle_arrete: t.label, page_pdf: t.page,
      use_etalon_kWh_m2_an: t.use, cvc_kWh_m2_an: {}, sans_cvc: true,
    });
    continue;
  }
  if (!useOnly && (t.cvc === null || t.use === null)) { report.problemes.push(`${where} : tableau CVC ou USE étalon illisible (USE : ${t.useText ?? "absent"})`); continue; }
  used.set(first.s.code, t.label);
  if (first.score < 0.95) (report.rapprochements_a_relire ??= []).push(`${first.s.code} « ${first.s.label} » ← « ${t.label} » (${first.score.toFixed(2)})`);
  out.push({
    code_categorie: cat.cat,
    code_sous_categorie: first.s.code,
    libelle_referentiel: first.s.label,
    libelle_arrete: t.label,
    page_pdf: t.page,
    ...(useOnly
      ? { use_etalon_kWh_m2_an: null, use_par_zone_kWh_m2_an: t.useByZone, cvc_kWh_m2_an: {}, sans_cvc: true }
      : { use_etalon_kWh_m2_an: t.use, cvc_kWh_m2_an: t.cvc }),
  });
}
report.retenues = out.length;

// 4. Contrôle sur la restauration (CAP18) déjà vérifiée par l'équipe.
const controle = JSON.parse(readFileSync(CONTROLE, "utf8").replace(/^﻿/, ""));
const ecarts = [];
for (const s of controle.sous_categories) {
  const got = out.find((o) => o.code_sous_categorie === s.code_sous_categorie);
  if (!got) { ecarts.push(`${s.code_sous_categorie} : absente de l'extraction`); continue; }
  const expected = JSON.stringify({ use: s.use_etalon_kWh_m2_an, cvc: s.cvc_kWh_m2_an });
  const found = JSON.stringify({ use: got.use_etalon_kWh_m2_an ?? s.use_etalon_kWh_m2_an, cvc: got.cvc_kWh_m2_an });
  if (expected !== found) ecarts.push(`${s.code_sous_categorie} : attendu ${expected}, lu ${found}`);
}
const absentes = ecarts.filter((e) => e.endsWith("absente de l'extraction"));
report.controle_CAP18 = ecarts.length === absentes.length
  ? `OK : ${controle.sous_categories.length - absentes.length} sous-catégories identiques, ${absentes.length} reprises du fichier de contrôle`
  : ecarts;
// Les sous-catégories de la restauration que l'extracteur ne lit pas (tableau particulier) sont reprises du fichier vérifié.
for (const s of controle.sous_categories) {
  if (out.some((o) => o.code_sous_categorie === s.code_sous_categorie)) continue;
  out.push({ code_categorie: "CAP18", ...s, origine: "cabs_CAP18_restauration.json (saisie vérifiée par l'équipe)" });
}
report.retenues = out.length;

out.sort((a, b) => a.code_sous_categorie.localeCompare(b.code_sous_categorie));
writeFileSync(output, `${JSON.stringify({
  source: "Arrêté du 1er août 2025 dit « arrêté valeurs absolues VI », annexe I consolidée (valeurs absolues 2030), Bulletin officiel du ministère, ATDL2430864A_Annexe I.pdf",
  url: "https://www.bulletin-officiel.developpement-durable.gouv.fr/notice?id=Bulletinofficiel-0034142",
  unite: "kWh/m²/an (énergie finale)",
  tranches_altitude: controle.tranches_altitude,
  note: "Extrait par scripts/extraire-cabs.mjs. Case absente = pas de valeur définie pour cette zone et cette altitude. "
    + "sans_cvc = « Absence de valeur CVC - toute la consommation est considérée sur la valeur USE » : seuil = USE étalon, "
    + "ou USE de la zone géographique (use_par_zone_kWh_m2_an) quand l'arrêté la donne par zone et altitude.",
  sous_categories: out,
}, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
