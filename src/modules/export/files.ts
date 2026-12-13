// Phase 08 — les deux fichiers OPERAT prêts à télécharger, avec leurs contrôles. PUR (serveur et navigateur).
import { checkDeclaration, declarationRows } from "./conso-file";
import { checkEfa, duplicateReferences, efaRows } from "./efa-file";
import { structureProblem } from "./identifiers";
import { CONSO_COLUMNS, EFA_COLUMNS, consoFileName, efaFileName, fileDay, toOperatCsv, unwritableCells, type OperatRow } from "./operat-format";
import type { ExportContext, ExportProject, Issue } from "./project";

export type OperatFile = {
  kind: "efa" | "conso";
  name: string;
  columns: readonly string[];
  rows: OperatRow[];
  text: string;
  issues: Issue[];
  /** Téléchargeable : au moins une ligne et aucune erreur. */
  ready: boolean;
};

export function buildOperatFiles(ctx: ExportContext, project: ExportProject, now: Date): { efa: OperatFile; conso: OperatFile } {
  const day = fileDay(now);
  const today = `${day.slice(4)}-${day.slice(2, 4)}-${day.slice(0, 2)}`;
  const included = ctx.efas.filter((e) => project.efas[e.id]?.included).map((e) => [e, project.efas[e.id]] as const);
  const structure = structureProblem(project.structure);
  const issues: Issue[] = [
    ...(structure ? [{ level: "error" as const, file: "both" as const, efaId: null, field: "structure", message: structure }] : []),
    ...included.flatMap(([e, f]) => checkEfa(e.id, f, project.structure)),
    ...duplicateReferences(included.map(([e, f]) => [e.id, f] as const)),
    ...included.flatMap(([e, f]) => checkDeclaration(e, f, project.year, ctx.stations, today)),
  ];
  const make = (kind: OperatFile["kind"], name: string, columns: readonly string[], rows: OperatRow[]): OperatFile => {
    const own = issues.filter((i) => i.file === kind || i.file === "both");
    for (const c of unwritableCells(rows)) {
      own.push({ level: "error", file: kind, efaId: null, field: c.column, message: `${c.column} : « ${c.value} » contient un caractère refusé (guillemet ou symbole).` });
    }
    return { kind, name, columns, rows, text: toOperatCsv(columns, rows), issues: own, ready: rows.length > 0 && own.every((i) => i.level !== "error") };
  };
  const id = structure ? "STRUCTURE" : project.structure.id;
  return {
    efa: make("efa", efaFileName(id, now), EFA_COLUMNS, included.flatMap(([, f]) => efaRows(f))),
    conso: make("conso", consoFileName(id, project.year, now), CONSO_COLUMNS, included.flatMap(([e, f]) => declarationRows(e, f, project.year))),
  };
}
