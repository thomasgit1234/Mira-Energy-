// API publique du module « dashboard ». Les autres modules n'importent QUE depuis ce fichier.
// (repository.ts lit la base : réservé au serveur, ne pas l'importer dans un composant client.)
export const MODULE = "dashboard" as const;
export {
  buildSynthesis, classifyError, sourceEmpty, EMPTY_PRIORITY, STATE_LABELS, DASHBOARD_BANNER, DATA_ORIGIN,
} from "./synthesis";
export type {
  Synthesis, DashboardInputs, Source, SourceError, SourceErrorKind, EmptyCode, EmptyState, Action, Section,
  SiteSection, VerdictSection, MethodResult, ObjectivesSection, FollowUpSection, RetainedMethod, Step, StepId, StepState,
} from "./synthesis";
export { fmtKwh, fmtKwhYear, fmtM2, fmtKwhPerM2, fmtPct, fmtGapKwh } from "./format";
export { buildTimeline, buildComparison, changePct, COMPARISON_STATE_LABELS } from "./trajectory";
export type {
  Timeline, TimelineYear, TimelineMilestone, YearRole, Comparison, ComparisonYear, ComparisonState, TrajectoryRow, TrajectoryObjectives,
} from "./trajectory";
export { loadDashboard } from "./repository";
export { buildKpis } from "./kpis";
export { DEADLINE_SOURCE, nextDeclaration } from "./deadline";
export type { NextDeclaration } from "./deadline";
export type { Kpis } from "./kpis";
// Maquette 3D du bâtiment (Building3D.tsx est un composant client : l'importer directement depuis son fichier).
export { buildBuildingModel, M2_PER_LEVEL, LEVEL_RANGE } from "./building-model";
export type { BuildingModel, BuildingSegment, BuildingEfaInput, BuildingTone } from "./building-model";
export { loadBuildingView } from "./building-view";
export type { BuildingView } from "./building-view";
