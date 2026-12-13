// Tâche 2.1 — première feuille d'un classeur Excel (.xlsx) → lignes de texte. Serveur uniquement, aucune dépendance.
// Un .xlsx est une archive ZIP de fichiers XML. Tout est lu comme du TEXTE (les zéros de tête d'un PRM sont gardés).
// Ce fichier ne connaît AUCUN format métier : voir enedis-source.ts.
import { inflateRawSync } from "node:zlib";

export class XlsxReadError extends Error {}

const MAX_ENTRY_BYTES = 30 * 1024 * 1024; // taille maximale d'un fichier une fois décompressé
const MAX_CELLS = 200_000;
const MAX_COLUMNS = 500;

/** Lecture du répertoire central du ZIP ; seuls « stored » (0) et « deflate » (8) existent dans un .xlsx. */
function unzip(buf: Buffer, wanted: (name: string) => boolean): Map<string, string> {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65_535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new XlsxReadError("Ce fichier n'est pas un classeur Excel (.xlsx).");
  const files = new Map<string, string>();
  let p = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new XlsxReadError("Classeur Excel abîmé.");
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLength = buf.readUInt16LE(p + 28), local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLength);
    if (wanted(name)) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const raw = buf.subarray(start, start + size);
      if (method !== 0 && method !== 8) throw new XlsxReadError("Classeur Excel compressé d'une façon inconnue.");
      files.set(name, (method === 8 ? inflateRawSync(raw, { maxOutputLength: MAX_ENTRY_BYTES }) : raw).toString("utf8"));
    }
    p += 46 + nameLength + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return files;
}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const decode = (t: string) =>
  t.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
    const code = hex ? parseInt(hex, 16) : dec ? Number(dec) : null;
    if (code === null) return ENTITIES[name] ?? all;
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

/** Texte d'un bloc <si> ou <is> : tous ses <t>, sans les indications phonétiques. */
const textOf = (xml: string) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join("");

const columnOf = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Lignes (cellules en texte, vides comprises) de la première feuille. XlsxReadError (message en français) sinon. */
export function readXlsxRows(bytes: Uint8Array): string[][] {
  let files: Map<string, string>;
  try {
    files = unzip(Buffer.from(bytes), (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  } catch (e) {
    if (e instanceof XlsxReadError) throw e;
    throw new XlsxReadError("Classeur Excel abîmé ou trop volumineux.");
  }
  // Première feuille du classeur : son fichier est donné par la relation (l'ordre des fichiers n'est pas garanti).
  const rid = /<sheet\b[^>]*?\br:id="([^"]+)"/.exec(files.get("xl/workbook.xml") ?? "")?.[1];
  const relations = [...(files.get("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]);
  const relation = rid === undefined ? undefined : relations.find((r) => r.includes(`Id="${rid}"`));
  const target = /\bTarget="([^"]+)"/.exec(relation ?? "")?.[1].replace(/^\/?(xl\/)?/, "");
  const sheet = target === undefined ? undefined : files.get(`xl/${target}`);
  if (sheet === undefined) throw new XlsxReadError("Aucune feuille lisible dans ce classeur Excel.");
  const shared = [...(files.get("xl/sharedStrings.xml") ?? "").matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));

  const rows: string[][] = [];
  let cells = 0;
  for (const row of sheet.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const line: string[] = [];
    for (const c of (row[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      if (++cells > MAX_CELLS) throw new XlsxReadError("Feuille Excel trop grande.");
      const letters = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1];
      const col = letters === undefined ? line.length : columnOf(letters);
      if (col >= MAX_COLUMNS) throw new XlsxReadError("Feuille Excel trop large.");
      const type = /\bt="(\w+)"/.exec(c[1])?.[1];
      const value = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1];
      while (line.length < col) line.push("");
      line[col] = type === "inlineStr" ? textOf(c[2] ?? "") : type === "s" ? shared[Number(value)] ?? "" : decode(value ?? "");
    }
    rows.push(line);
  }
  return rows;
}
