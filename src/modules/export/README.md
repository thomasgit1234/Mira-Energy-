# Module `export` — Export OPERAT & attestation (Phase 08)

Fin du parcours : les deux fichiers CSV à importer sur OPERAT (décision D26, recette `docs/RECETTE-EXPORT.md`).

- **Page** : `src/app/export/page.tsx` (lecture seule ; les fichiers sont construits dans le navigateur)
- **Format** : `operat-format.ts` est le SEUL fichier qui connaît colonnes, ordre, encodage et noms de fichiers.

| Fichier | Rôle |
|---|---|
| `operat-format.ts` | **Pur.** 44 + 173 colonnes, 17 énergies, écriture CSV (`;`, CRLF, sans BOM, majuscules sans accent), nombres, dates, noms. |
| `project.ts` | **Pur.** Types de la saisie, valeurs de départ, relecture de la saisie gardée. |
| `identifiers.ts` | **Pur.** SIREN, SIRET, RNA, REF_ETAT, AUTRE. |
| `efa-file.ts` / `conso-file.ts` | **Pur.** Règles de gestion ADEME puis lignes de chaque fichier. |
| `quantities.ts` | **Pur.** kWh mensuels de Mira → quantités de la période, dans l'unité d'achat (propane : kWh ÷ 12,66 = kg). |
| `files.ts` | **Pur.** Les deux fichiers, leurs erreurs et alertes. |
| `repository.ts` | Serveur : données de Mira (EFA visibles par l'utilisateur seulement) ; stations ADEME lues par le module bâtiment. |
| `ExportForm.tsx`, `EfaIdentity.tsx`, `fields.tsx` | Écran. |

## Reste à faire
- [ ] Essai d'import réel sur OPERAT (confirme les trois intitulés de `HEADER_DIFFERENCES`)
- [ ] Attestation numérique
