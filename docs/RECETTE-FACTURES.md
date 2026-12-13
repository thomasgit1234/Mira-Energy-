# Recette — tâche 2.1 : factures PDF de propane

Page : **/collecte/factures** (bouton « Factures PDF (2.1) » sur /collecte). Décision : **D23**.

**Données internes.** Le jeu de factures de Mira vient d'un client réel (anonymisé) : il se range dans
`data/prive/factures-propane/` (ignoré par Git) et n'entre jamais dans le dépôt, qui est public.

Après le pull : `npm install` (nouvelle dépendance `unpdf`, version figée).

## Automatique
| Vérification | Commande | Attendu |
|---|---|---|
| Lecture, recoupements, répartition, doublons | `npx vitest run src/modules/collecte/propane` | tous passés |
| Vérité terrain (si le dossier privé est présent) | même commande | « 91 pages, 1365 valeurs comparées, 0 écart(s) » |
| Projet complet | `npm run check` | tout vert |

## Manuel (avec le jeu privé)
| # | Action | Attendu | OK ? |
|---|---|---|---|
| 1 | Choisir l'EFA **bureaux**, puis les 6 PDF | 91 pages lues, 79 livraisons, 9 abonnements, 2 contrôles, 1 mise en service, 1 à relire, aucune page rejetée | ☐ |
| 2 | Ligne signalée en rouge | Deux factures, même date et même quantité : la seconde est décochée, « Doublon probable » | ☐ |
| 3 | Vider une case « Litres » | Case rouge, bouton d'enregistrement bloqué | ☐ |
| 4 | Tableau des années | Livré et consommé diffèrent ; 12/12 mois de 2015 à 2023 ; 2014 et 2024 partielles (5 et 11 mois) | ☐ |
| 5 | Enregistrer | « 124 mois de propane enregistrés (non validés) » | ☐ |
| 6 | Enregistrer à nouveau | Même résultat, aucun doublon en base | ☐ |
| 7 | /collecte/courbes, EFA bureaux | Courbe du propane d'août 2014 à novembre 2024 | ☐ |
| 8 | Un fichier qui n'est pas un PDF, ou la facture d'un autre fournisseur | Refusé avec la raison ; les autres fichiers sont lus | ☐ |

## Limites (à dire au jury)
- Un seul fournisseur et une seule famille de mises en page (Butagaz, ancien et nouveau format). Pas de lecture d'images (scan).
- La consommation mensuelle est une **estimation** : répartition égale par jour entre deux livraisons (hypothèse, à confirmer avec Mira).
- Coefficient de l'arrêté (12,66 kWh PCI/kg) ; l'exemple de la gérante utilise environ 12,8 : à trancher avec Mira.
- OPERAT attend des kg ou des m³ de propane : les kg sont affichés par année, mais l'export reste à faire (phase 08).
