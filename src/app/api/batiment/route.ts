// API de la fiche bâtiment (tâches 1.1 et 1.2).
//   GET /api/batiment[?efa=<id>]  → fiche du bâtiment de l'EFA choisie (adresse, ID-RNB, surface, zone déduite, EFA)
//   PUT /api/batiment             → { efaId?, address, postcode, city, rnbId, surfaceTotal, stationCode? } ; 422 avec `issues` si refusé
//   POST /api/batiment            → { building, efa } : nouveau bâtiment et sa première EFA (D27) ; renvoie { efaId }
//   DELETE /api/batiment          → { buildingId, confirm: "SUPPRIMER" } : supprime le bâtiment ENTIER (D34), propriétaire seulement
import { NextResponse } from "next/server";
import { BatimentError, BuildingSaveError, EFA_COOKIE, EfaSaveError, createBuilding, deleteBuilding, efaParam, loadBuildingSheet, saveBuilding } from "@/modules/batiment";

export const dynamic = "force-dynamic";

function fail(e: unknown) {
  if (e instanceof EfaSaveError) return NextResponse.json({ error: e.message, issues: e.issues, buildingIssues: e.buildingIssues }, { status: e.status });
  if (e instanceof BuildingSaveError) return NextResponse.json({ error: e.message, issues: e.issues }, { status: e.status });
  if (e instanceof BatimentError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: "Erreur interne (la base de données est-elle démarrée ? `npm run db:up`)." }, { status: 500 });
}

export async function GET(request: Request) {
  try {
    return NextResponse.json(await loadBuildingSheet(efaParam(new URL(request.url).searchParams.get("efa"))));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: Request) {
  try {
    const { efaId } = await createBuilding(await request.json().catch(() => null));
    const response = NextResponse.json({ ok: true, efaId });
    response.cookies.set(EFA_COOKIE, efaId, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 30 }); // comme /api/efa
    return response;
  } catch (e) {
    // Seul cas de BuildingSaveError ici : ID-RNB déjà pris.
    if (e instanceof BuildingSaveError) return NextResponse.json({ error: e.message, issues: [], buildingIssues: e.issues }, { status: e.status });
    return fail(e);
  }
}

export async function PUT(request: Request) {
  try {
    return NextResponse.json({ ok: true, sheet: await saveBuilding(await request.json().catch(() => null)) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(request: Request) {
  try {
    const result = await deleteBuilding(await request.json().catch(() => null));
    const response = NextResponse.json({ ok: true, ...result });
    response.cookies.delete(EFA_COOKIE); // l'EFA mémorisée appartenait peut-être au bâtiment supprimé
    return response;
  } catch (e) {
    return fail(e);
  }
}
