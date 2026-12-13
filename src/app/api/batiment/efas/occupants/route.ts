// Comptes locataires rattachés à une EFA (9.3, D27). Propriétaire ou administrateur seulement.
//   POST / DELETE /api/batiment/efas/occupants  { id, email }
import { NextResponse } from "next/server";
import { EfaSaveError, attachOccupant, detachOccupant } from "@/modules/batiment";

export const dynamic = "force-dynamic";

const handler = (action: (body: unknown) => Promise<void>) => async (request: Request) => {
  try {
    await action(await request.json().catch(() => null));
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof EfaSaveError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Erreur interne (la base de données est-elle démarrée ? `npm run db:up`)." }, { status: 500 });
  }
};

export const POST = handler(attachOccupant);
export const DELETE = handler(detachOccupant);
