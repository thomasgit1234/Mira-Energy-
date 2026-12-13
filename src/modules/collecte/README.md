# Module `collecte` — Collecte des données (Phase 02)

Les 5 modes de collecte des consommations (PDF, saisie, email, export, API simulée).

- **Piste conseillée** : T2 (+T3) (voir docs/REPARTITION.md)
- **Pages** : `src/app/collecte/page.tsx` (accueil + données déjà collectées), `src/app/collecte/saisie/` (2.2), `src/app/collecte/import/` (2.1), `src/app/collecte/factures/` et `src/app/collecte/enedis/` (2.1), `src/app/collecte/suppression/`, `src/app/collecte/historique/` (2.3)
- **API** : `src/app/api/collecte/consommations/route.ts` (GET / PUT / DELETE), `src/app/api/collecte/import/route.ts` (POST), `factures/route.ts` et `enedis/route.ts` (POST lecture, PUT enregistrement)
- **Contrat de données** : TOUT passe par saveConsumption (src/lib/consumption-writer.ts)

## Fichiers
- `manual.ts` (+ `manual.test.ts`) : règles pures de la saisie, partagées par l'écran et le serveur
- `csv-import.ts` (+ `csv-import.test.ts`) : lecture et contrôle du CSV, regroupement par année × énergie
- `history-request.ts` (+ `history-request.test.ts`) : e-mail de demande d'historique (2.3), contrôle PRM / PCE, lien mailto:
- `HistoryRequestForm.tsx` : formulaire 2.3 (aucune écriture en base, aucun envoi par l'application)
- `repository.ts` : lecture de l'existant, contrôle propriétaire, appel à `saveConsumption` (serveur uniquement)
- `ManualEntryForm.tsx`, `ImportForm.tsx`, `Collecte.module.css` : interface
- Fichiers d'exemple fictifs : `public/exemples/*.csv`

## À faire dans ce module
- [x] Import de fichier CSV avec relecture (2.1) — voir `docs/RECETTE-2.1.md` (PDF : prévu)
- [x] Saisie manuelle (2.2) — voir `docs/RECETTE-2.2.md`
- [x] Modèle d'email de demande d'historique (2.3), au gestionnaire de réseau — page /collecte/historique, voir `docs/RECETTE-2.3.md`
- [x] Modèle d'email de demande d'historique (2.3), au fournisseur — page /collecte/email : formulaire, génération du message, copie et ouverture dans la messagerie
- [ ] Import export espace client Enedis/GRDF (2.4)
- [ ] API ACD simulée (2.5)

## Courbes par énergie (page /collecte/courbes)
- `curves.ts` (**pur**) : un axe des temps commun, une courbe par énergie de `domain.ts` (une énergie ajoutée plus tard apparaît
  seule), mois absent = trou (jamais 0, jamais relié), années incomplètes ou sans donnée. Aucune correction, aucune interpolation.
- `curves-repository.ts` : lecture seule ; accès et EFA choisie = ceux de `loadCollecteContext`.
- `EnergyCurvesView.tsx` : toute la période ou une année (avec année de comparaison), même échelle en option, survol et clavier,
  point creux = mois non validé, tableau des valeurs. Recette : `docs/RECETTE-COURBES.md`.
## Énergies
Électricité, gaz naturel et propane (`ENERGY_TYPES`, `src/lib/domain.ts`), en **kWh de la facture** (gaz PCS) ; coefficients d'énergie finale appliqués à l'addition (D25) : pour le propane,
en saisie manuelle et en CSV on donne directement des kWh ; seule la page des factures convertit les kg (D23). Import CSV : colonne énergie
« électricité », « gaz », « propane » ou « GPL ».

## Factures PDF de propane (tâche 2.1, page /collecte/factures)
| Fichier | Rôle |
|---|---|
| `invoice-pdf.ts` | PDF → lignes de texte par page (position des mots). Ne connaît aucune mise en page. Le PDF n'est ni conservé ni envoyé ailleurs. |
| `propane-invoice.ts` | **Pur. Seul fichier qui connaît la mise en page Butagaz** : date, numéro, bon, litres, masse volumique, totaux, type de facture ; recoupements (litres × masse volumique = tonnes, HT + TVA = TTC). Valeur non lue = null + signalée. |
| `propane-consumption.ts` | **Pur.** Contrôle d'une livraison, doublons, répartition par jour entre deux livraisons (D23), kWh. |
| `invoice-repository.ts` | Extraction (aucune écriture) ; enregistrement : tout est recontrôlé et recalculé, puis `importRows` (non validé). |

Preuve : test « vérité terrain » (91 factures, 15 colonnes), exécuté si `data/prive/factures-propane/` existe, ignoré sinon.
**Ces factures sont internes : jamais dans le dépôt.** Ajouter un fournisseur = un nouveau lecteur à côté de `propane-invoice.ts`.

## Factures de gaz naturel, export Enedis, suppression (D24)
| Fichier | Rôle |
|---|---|
| `gas-invoice.ts` | **Pur. Seul fichier qui connaît la mise en page Gaz de France / GDF SUEZ / ENGIE** : lignes principales, totaux, recoupements. Sous-lignes et TICGN non comptées. |
| `gas-consumption.ts` | **Pur.** Périodes retenues (relevés), recouvrements refusés, répartition par jour, mois complets. |
| `GasReview.tsx` | Relecture du gaz, affichée par `InvoiceForm.tsx` (même page que le propane, reconnu par le contenu). |
| `xlsx-reader.ts` | Première feuille d'un .xlsx → texte (serveur, sans dépendance). Ne connaît aucun format métier. |
| `enedis-source.ts` | **Pur. Seul fichier qui connaît l'export Enedis** : colonnes `AAAA_kWh` détectées, somme des PRM, année → 12 mois (forfait par jour). |
| `enedis-repository.ts`, `EnedisForm.tsx` | Lecture, enregistrement (source ENEDIS_EXPORT, non validé), écran. PRM et titulaire non enregistrés. |
| `deletion-rules.ts`, `deletion.ts`, `DeletionForm.tsx` | Sélection, aperçu, sauvegarde CSV ; accès et confirmation. La suppression est `deleteConsumption` (src/lib/consumption-writer.ts), tout ou rien. |

Recette : `docs/RECETTE-GAZ-ELEC-SUPPRESSION.md`. Jeux internes : `data/prive/factures-gaz/`, `data/prive/enedis/`, jamais dans le dépôt.

## Règles
- Le code métier vit dans `src/modules/collecte/` ; ne modifiez pas les autres modules sans PR dédiée.
- Pour changer le schéma de base : PR séparée, label `schema` (voir docs/CONVENTIONS.md).
- Fonctions de calcul = fonctions pures + tests `*.test.ts` à côté.

## Compteur commun : clé de répartition (D33)

La part de chaque EFA dans le compteur commun se saisit avec l'EFA, sur la page Bâtiment (« Part du compteur commun », ex. `75`, `70,59` ou `3/4` ; vide = pas de compteur commun). Sur `/collecte/import` (CSV) et `/collecte/enedis` (export Excel), l'encadré « Compteur commun » montre cette clé et propose de répartir le fichier : il est importé une seule fois, chaque mois est réparti, puis écrit sur chaque EFA par `saveConsumption`, non validé. Le serveur relit la clé en base (`resolveSharingKey`, `repository.ts`). Règles pures : `src/lib/sharing-key.ts` ; preuves : `src/lib/sharing-key.test.ts`, `sharing-key-import.test.ts`.
