// Tâche 2.1 — lecture d'une facture de propane en citerne (Butagaz). PUR : testé dans propane-invoice.test.ts.
//
// ⚠️ C'est le SEUL fichier qui connaît la mise en page de ces factures (une facture par page ; ancien format jusqu'en 2019 et
// nouveau format depuis 2019 : mêmes libellés). Un autre fournisseur = un autre lecteur, à côté de celui-ci.
// Règles : une valeur non trouvée vaut null et est signalée, jamais devinée. Le nom, l'adresse et l'IBAN du client ne sont pas lus.

export type InvoiceKind = "LIVRAISON" | "ABONNEMENT" | "CONTROLE" | "MISE_EN_SERVICE" | "AUTRE";

export const KIND_LABELS: Record<InvoiceKind, string> = {
  LIVRAISON: "livraison de propane",
  ABONNEMENT: "abonnement de citerne",
  CONTROLE: "contrôle technique",
  MISE_EN_SERVICE: "frais de mise en service",
  AUTRE: "autre facture",
};

export type ExtractedInvoice = {
  file: string;
  page: number;
  kind: InvoiceKind;
  number: string | null;
  /** Dates au format AAAA-MM-JJ. */
  date: string | null;
  tariff: string | null;
  /** Abonnement : première période facturée. */
  period: { from: string; to: string } | null;
  orderDate: string | null;
  deliveryNumber: string | null;
  deliveryDate: string | null;
  litres: number | null;
  temperatureC: number | null;
  /** Masse volumique, kg par litre. */
  density: number | null;
  /** Quantité facturée, en tonnes (colonne « Q x M en tonne »). */
  billedTonnes: number | null;
  totalHt: number | null;
  totalVat: number | null;
  totalTtc: number | null;
  /** Points à relire, en français ; vide = tous les recoupements sont bons. */
  issues: string[];
};

export type PageResult = { ok: true; invoice: ExtractedInvoice } | { ok: false; file: string; page: number; message: string };

/** « 1 024,50 » → 1024.5 ; texte illisible → null. */
export function frNumber(text: string | undefined): number | null {
  const t = (text ?? "").replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** « 23.07.2014 » → « 2014-07-23 » ; date impossible → null. */
export function frDate(text: string | undefined): string | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text ?? "");
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

const DATE = String.raw`(\d{2}\.\d{2}\.\d{4})`;
const NUM = String.raw`(\d[\d ]*(?:,\d+)?)`;

function kindOf(designation: string[]): InvoiceKind {
  const text = designation.join("\n");
  if (/PROPANE GAZ EN CITERNE/i.test(text)) return "LIVRAISON";
  if (/^Abonnement/im.test(text)) return "ABONNEMENT";
  if (/Contr[ôo]le technique/i.test(text)) return "CONTROLE";
  if (/Frais mise en service/i.test(text)) return "MISE_EN_SERVICE";
  return "AUTRE";
}

/** Une page (lignes de haut en bas) → une facture, ou la raison pour laquelle elle n'est pas reconnue. */
export function parsePropaneInvoice(lines: string[], file: string, page: number): PageResult {
  const fail = (message: string): PageResult => ({ ok: false, file, page, message });
  if (lines.length === 0) return fail("Page sans texte (image scannée) : la lecture d'images n'est pas gérée, utilisez la saisie manuelle.");
  const start = lines.findIndex((l) => /^DESIGNATION\b/.test(l));
  const end = lines.findIndex((l) => /\bTOTAL soumis à TVA\b/i.test(l));
  if (!lines.some((l) => /BUTAGAZ/i.test(l)) || start < 0 || end < start) {
    return fail("Facture non reconnue : seules les factures Butagaz (propane en citerne) et Gaz de France / GDF SUEZ / ENGIE (gaz naturel) sont lues. Utilisez la saisie manuelle.");
  }

  const head = lines.slice(0, start);
  const body = lines.slice(start + 1, end);
  const match = (from: string[], re: RegExp) => {
    for (const l of from) {
      const m = re.exec(l);
      if (m) return m;
    }
    return null;
  };
  const total = (label: string) => frNumber(match(lines, new RegExp(String.raw`\b${label} ${NUM} EUR\b`, "i"))?.[1]);

  const kind = kindOf(body);
  const period = match(body, new RegExp(`P[ée]riode du ${DATE} au ${DATE}`, "i"));
  const from = frDate(period?.[1]), to = frDate(period?.[2]);
  const bon = match(body, new RegExp(String.raw`Bon de livraison N°\s*(\d+)?\s*du ${DATE}`, "i"));
  const tariffLines = head.slice(head.findIndex((l) => /\bBAREME\b/.test(l)) + 1);

  const invoice: ExtractedInvoice = {
    file, page, kind,
    number: match(head, /(?:^|\s)N°\s*(\d+)(?:\s|$)/)?.[1] ?? null,
    date: frDate(match(head, new RegExp(String.raw`\bDATE : ${DATE}`))?.[1]),
    tariff: match(tariffLines, /\b(V\d[A-Z]+|MADV)\b/)?.[1] ?? null,
    period: from && to ? { from, to } : null,
    orderDate: frDate(match(body, new RegExp(`Commande du ${DATE}`, "i"))?.[1]),
    deliveryNumber: bon?.[1] ?? null,
    deliveryDate: frDate(bon?.[2]),
    litres: frNumber(match(body, new RegExp(String.raw`Quantité livrée\s*:\s*Q\s*=\s*${NUM}\s*litres`, "i"))?.[1]),
    temperatureC: ((t) => (t === undefined ? null : Number(t)))(match(body, /Température du produit\s*:\s*(-?\d+)\s*°C/i)?.[1]),
    density: frNumber(match(body, new RegExp(String.raw`Masse volumique du produit\s*:\s*M\s*=\s*${NUM}\s*Kg\/litre`, "i"))?.[1]),
    billedTonnes: kind === "LIVRAISON" ? frNumber(match(body, /^PRIX NET (\d+,\d{3})\b/i)?.[1]) : null,
    totalHt: total("TOTAL soumis à TVA"),
    totalVat: total("TOTAL TVA"),
    totalTtc: total("TOTAL TTC en EUR"),
    issues: [],
  };
  invoice.issues = checkInvoice(invoice);
  return { ok: true, invoice };
}

/** Recoupements internes de la facture : ce que la lecture doit vérifier sans connaître la réponse. */
export function checkInvoice(i: Omit<ExtractedInvoice, "issues">): string[] {
  const issues: string[] = [];
  if (i.number === null) issues.push("Numéro de facture non lu.");
  if (i.date === null) issues.push("Date de facture non lue.");
  if (i.totalHt === null || i.totalVat === null || i.totalTtc === null) issues.push("Totaux non lus.");
  else if (Math.abs(i.totalHt + i.totalVat - i.totalTtc) > 0.015) issues.push("HT + TVA ne donne pas le TTC : relire la facture.");
  if (i.kind === "AUTRE") issues.push("Type de facture inconnu : aucune quantité lue.");
  if (i.kind !== "LIVRAISON") return issues;

  if (i.deliveryDate === null) issues.push("Date de livraison non lue.");
  if (i.litres === null) issues.push("Litres livrés non lus.");
  if (i.density === null) issues.push("Masse volumique non lue.");
  if (i.billedTonnes === null) issues.push("Quantité facturée (tonnes) non lue : recoupement impossible.");
  else if (i.litres !== null && i.density !== null && Math.abs((i.litres * i.density) / 1000 - i.billedTonnes) > 0.0011) {
    issues.push("Litres × masse volumique ne donne pas les tonnes facturées : relire la facture.");
  }
  return issues;
}
