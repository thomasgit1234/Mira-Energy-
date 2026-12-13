// API de l'export Enedis (électricité, tâche 2.1).
//   POST /api/collecte/enedis  (multipart, champ « file ») → fichier lu, rien n'est enregistré
//   PUT  /api/collecte/enedis  { efaId, years: [{ year, kwh }] } → mois enregistrés, TOUJOURS non validés
import { NextResponse } from "next/server";
import { CollecteError, MAX_FILE_BYTES, extractEnedis, saveEnedis } from "@/modules/collecte";

export const dynamic = "force-dynamic";

function fail(e: unknown) {
  if (e instanceof CollecteError) return NextResponse.json({ error: e.message, issues: e.issues }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: "Erreur interne : vérifiez que la base est démarrée (`npm run db:up`), sinon redémarrez le serveur." }, { status: 500 });
}

export async function POST(request: Request) {
  try {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) throw new CollecteError(413, "Fichier trop volumineux (maximum 5 Mo).");
    const file = (await request.formData().catch(() => null))?.get("file");
    return NextResponse.json(await extractEnedis(file instanceof File ? file : null));
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(request: Request) {
  try {
    return NextResponse.json({ ok: true, ...(await saveEnedis(await request.json().catch(() => null))) });
  } catch (e) {
    return fail(e);
  }
}
