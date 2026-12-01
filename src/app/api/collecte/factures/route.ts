// API des factures PDF, propane et gaz naturel (tâche 2.1).
//   POST /api/collecte/factures  (multipart, champ « files ») → factures lues, rien n'est enregistré
//   PUT  /api/collecte/factures  { efaId, deliveries: [{ date, litres, density }] } → propane : mois enregistrés, TOUJOURS non validés
//   PUT  /api/collecte/factures  { efaId, periods: [{ from, to, kwh }] }              → gaz naturel : idem
import { NextResponse } from "next/server";
import { CollecteError, MAX_TOTAL_BYTES, extractInvoices, saveDeliveries, saveGasPeriods } from "@/modules/collecte";

export const dynamic = "force-dynamic";

function fail(e: unknown) {
  if (e instanceof CollecteError) return NextResponse.json({ error: e.message, issues: e.issues }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: "Erreur interne : vérifiez que la base est démarrée (`npm run db:up`), sinon redémarrez le serveur." }, { status: 500 });
}

export async function POST(request: Request) {
  try {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_TOTAL_BYTES * 1.05) {
      throw new CollecteError(413, "Envoi trop volumineux (maximum 40 Mo au total).");
    }
    const form = await request.formData().catch(() => null);
    const files = (form?.getAll("files") ?? []).filter((f): f is File => f instanceof File);
    return NextResponse.json(await extractInvoices(files));
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => null);
    const isGas = typeof body === "object" && body !== null && "periods" in body;
    return NextResponse.json({ ok: true, ...(await (isGas ? saveGasPeriods(body) : saveDeliveries(body))) });
  } catch (e) {
    return fail(e);
  }
}
