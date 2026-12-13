// API de la répartition par usage (D29).
//   GET    /api/climat/usages?efa=<id>  → répartitions saisies et hypothèses de l'EFA
//   PUT    /api/climat/usages           → { efaId, energyType, source, auditYear, percents: { HEATING: 30, … } }
//   DELETE /api/climat/usages           → { efaId, energyType }
import { NextResponse } from "next/server";
import { efaParam } from "@/modules/batiment";
import { UsageError, deleteUsageBreakdown, loadUsageContext, saveUsageBreakdown } from "@/modules/climat";

export const dynamic = "force-dynamic";

function fail(e: unknown) {
  if (e instanceof UsageError) return NextResponse.json({ error: e.message, issues: e.issues }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: "Erreur interne (la base de données est-elle démarrée ? `npm run db:up`)." }, { status: 500 });
}

export async function GET(request: Request) {
  try {
    return NextResponse.json(await loadUsageContext(efaParam(new URL(request.url).searchParams.get("efa"))));
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(request: Request) {
  try {
    return NextResponse.json({ ok: true, breakdown: await saveUsageBreakdown(await request.json().catch(() => null)) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(request: Request) {
  try {
    await deleteUsageBreakdown(await request.json().catch(() => null));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
