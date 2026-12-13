// API des EFA d'un bâtiment (D27). Propriétaire ou administrateur seulement (403), EFA hors périmètre = 404.
//   POST   /api/batiment/efas  { efaId, entityType, role, siret, surface }  → ajoute une EFA au bâtiment de efaId
//   PUT    /api/batiment/efas  { id, entityType, role, siret, surface }     → modifie l'EFA
//   DELETE /api/batiment/efas  { id }                                       → supprime l'EFA (409 si elle a des consommations)
import { NextResponse } from "next/server";
import { EfaSaveError, createEfa, deleteEfa, updateEfa } from "@/modules/batiment";

export const dynamic = "force-dynamic";

const handler = (action: (body: unknown) => Promise<object>) => async (request: Request) => {
  try {
    return NextResponse.json({ ok: true, ...(await action(await request.json().catch(() => null))) });
  } catch (e) {
    if (e instanceof EfaSaveError) return NextResponse.json({ error: e.message, issues: e.issues }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Erreur interne (la base de données est-elle démarrée ? `npm run db:up`)." }, { status: 500 });
  }
};

export const POST = handler(createEfa);
export const PUT = handler(updateEfa);
export const DELETE = handler(deleteEfa);
