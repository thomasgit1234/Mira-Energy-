// API des consommations : saisie manuelle (tâche 2.2) et suppression.
//   GET /api/collecte/consommations                       → données déjà collectées (contexte)
//   GET /api/collecte/consommations?year=2023&energy=GAS  → les 12 mois d'une année / énergie
//   &efa=<id> facultatif : EFA explicite ; sinon EFA du sélecteur (cookie)
//   PUT /api/collecte/consommations → { efaId, year, energyType, months: string[12], validated }
//   DELETE /api/collecte/consommations → { efaId, selections: [{ year, energyType, source }], includeValidated, confirm: "SUPPRIMER" }
import { efaParam } from "@/modules/batiment";
import { NextResponse } from "next/server";
import { CollecteError, loadCollecteContext, loadYear, removeConsumptions, saveManualEntry } from "@/modules/collecte";

export const dynamic = "force-dynamic";

function fail(e: unknown) {
  if (e instanceof CollecteError) {
    return NextResponse.json({ error: e.message, issues: e.issues }, { status: e.status });
  }
  console.error(e);
  return NextResponse.json({ error: "Erreur interne (la base de données est-elle démarrée ? `npm run db:up`)." }, { status: 500 });
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const year = params.get("year");
    const energy = params.get("energy");
    const efaId = efaParam(params.get("efa")); // sans paramètre : EFA du sélecteur (cookie)
    if (year === null && energy === null) return NextResponse.json(await loadCollecteContext(efaId));
    return NextResponse.json(await loadYear(Number(year), energy ?? "", efaId));
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    return NextResponse.json({ ok: true, report: await saveManualEntry(body) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(request: Request) {
  try {
    return NextResponse.json({ ok: true, ...(await removeConsumptions(await request.json().catch(() => null))) });
  } catch (e) {
    return fail(e);
  }
}
