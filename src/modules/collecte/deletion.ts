// Suppression de consommations, au choix de l'utilisateur (année × énergie × origine). Serveur uniquement.
// La suppression elle-même est dans src/lib/consumption-writer.ts (même couche que l'écriture) ; ici : accès, contrôle, liste.
import { z } from "zod";
import { deleteConsumption, deleteConsumptionSchema, type DeleteConsumptionResult } from "@/lib/consumption-writer";
import { db } from "@/lib/db";
import { CONFIRM_WORD, backupCsv, groupForDeletion, type DeletableGroup } from "./deletion-rules";
import { CollecteError, assertEfaOwnedByCurrentUser, loadCollecteContext } from "./repository";

export { backupCsv };
export type { DeletableGroup };

export type DeletableContext = { efaId: string; buildingLabel: string; referenceYear: number | null; groups: DeletableGroup[] };

/** Tout ce qui est en base pour l'EFA choisie, y compris une énergie inconnue de l'application (elle doit pouvoir être supprimée). */
export async function loadDeletable(efaId?: string): Promise<DeletableContext> {
  const context = await loadCollecteContext(efaId);
  const [efa, records] = await Promise.all([
    db.eFA.findUniqueOrThrow({ where: { id: context.efaId }, select: { referenceYear: true } }),
    db.consumption.findMany({
      where: { efaId: context.efaId },
      select: { year: true, energyType: true, months: { select: { month: true, kwh: true, validated: true, source: true } } },
    }),
  ]);
  return { efaId: context.efaId, buildingLabel: context.buildingLabel, referenceYear: efa.referenceYear, groups: groupForDeletion(records) };
}

const requestSchema = deleteConsumptionSchema.extend({ confirm: z.literal(CONFIRM_WORD) });

/** Supprime la sélection sur une EFA de l'utilisateur. Le mot de confirmation est exigé aussi par le serveur. */
export async function removeConsumptions(rawInput: unknown): Promise<DeleteConsumptionResult> {
  const parsed = requestSchema.safeParse(rawInput);
  if (!parsed.success) throw new CollecteError(400, "Suppression refusée : sélection vide ou confirmation absente.");
  const { efaId, selections, includeValidated } = parsed.data;
  await assertEfaOwnedByCurrentUser(efaId);
  return deleteConsumption({ efaId, selections, includeValidated });
}
