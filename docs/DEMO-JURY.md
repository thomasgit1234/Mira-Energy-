# Démonstration devant le jury : jeu de données et déroulé (phase 10)

Ce guide sert à **simuler la déclaration OPERAT du site de Laon** devant le jury, avec des chiffres connus à l'avance. Chaque
chiffre de ce document est recalculé par les vraies fonctions de l'application dans
[`src/modules/conformite/jeu-demo.test.ts`](../src/modules/conformite/jeu-demo.test.ts) : si `npm test` passe, les chiffres sont justes.

## 1. Ce qui est réel, ce qui est fictif (à dire au jury)

| Élément | Statut |
|---|---|
| Degrés-jours de la station Saint-Quentin 02320001 (correction climatique) | **réel**, fourni par Mira |
| Seuils Cabs (arrêté du 1er août 2025, annexe I) : 232 kWh/m²/an (restauration SCAP1803), 107 kWh/m²/an (bureaux SCAP0401), zone H1a, < 400 m | **réel** |
| Coefficients d'énergie finale (gaz PCS × 0,9 ; électricité et propane × 1) | **réel** (arrêté du 10 avril 2020, annexe I) |
| Nom, adresse, consommations, factures, audit énergétique | **FICTIFS**, générés par `node scripts/generer-jeu-demo.mjs` |
| Parts chauffage par défaut (D21) | hypothèses Mira Énergie, à confirmer |

Les consommations sont fictives mais **cohérentes** : la part chauffage suit les degrés-jours réels de chaque année (2010, l'année
la plus froide, est la plus consommatrice), le restaurant ferme trois semaines en août, 2020 et 2021 portent les confinements, et des
travaux font baisser la consommation (LED 2016, GTB 2022, pompe à chaleur 2023, cuisine 2023-2024).

Les factures de gaz 2026 sont celles d'un **fournisseur fictif** (« Énergie Démo ») : bandeau rouge « FACTURE FICTIVE », aucune
imitation d'un fournisseur réel. Elles ont leur propre lecteur (`src/modules/collecte/demo-invoice.ts`), qui n'accepte que des
documents marqués fictifs. Les lecteurs des vraies factures (ENGIE / GDF, Butagaz, export Enedis) ont été vérifiés sur le jeu
interne de Mira, qui ne quitte pas `data/prive/` et ne doit pas être montré sans l'accord de Mira.

## 2. Fichiers (dossier `public/exemples/jeu-demo/`)

| Fichier | EFA | Contenu |
|---|---|---|
| `restaurant-2010-2025.csv` | Restauration | électricité + gaz, 2010 à 2025, mensuel (384 lignes) |
| `restaurant-2026-electricite.csv` | Restauration | électricité, janvier à novembre 2026 |
| `factures-gaz-2026/DEMO-GN-2026-01.pdf` … `-11.pdf` | Restauration | 11 factures fictives de gaz (un relevé par mois) |
| `restaurant-2026-gaz-plan-b.csv` | Restauration | **plan B** : les mêmes kWh que les 11 factures, en CSV |
| `bureaux-2010-2026.csv` | Bureaux | électricité + propane (kWh), 2010 à novembre 2026 |

Audit énergétique fictif (2024), à saisir sur **Usages** (en %) :

| EFA, énergie | Chauffage | Refroid. | Ventil./CTA | ECS | Éclairage | Cuisson | Bureautique | Autres |
|---|---|---|---|---|---|---|---|---|
| Restauration, électricité | 20 | 5 | 12 | 8 | 15 | 25 | 3 | 12 |
| Restauration, gaz naturel | 0 | 0 | 0 | 25 | 0 | 75 | 0 | 0 |
| Bureaux, électricité | 25 | 0 | 10 | 5 | 25 | 0 | 30 | 5 |
| Bureaux, propane | 90 | 0 | 0 | 10 | 0 | 0 | 0 | 0 |

## 3. Préparation (la veille, environ 20 minutes)

1. `git pull`, puis `npm run db:migrate`, `npm run db:import`, `npm run db:seed`, puis `npm run dev`.
2. **Surfaces** : vérifier les sous-catégories (restauration = **SCAP1803**, 1 200 m² ; bureaux = **SCAP0401**, 500 m²), et
   que la somme des lignes = surface de l'EFA. Une autre sous-catégorie change le Cabs, donc tous les chiffres.
3. **Consommations → Supprimer**, pour **chaque** EFA : tout sélectionner, cocher « inclure les mois validés », taper `SUPPRIMER`.
   (Le seed écrit des mois validés en 2019 et 2025 ; un mois validé n'est jamais écrasé par un import, c'est voulu.)
4. **Consommations → Import CSV**, EFA restauration : `restaurant-2010-2025.csv`, puis `restaurant-2026-electricite.csv`.
5. **Consommations → Import CSV**, EFA bureaux : `bureaux-2010-2026.csv`.
6. Ne PAS importer les factures de gaz 2026 ni saisir l'audit : ce sont les gestes faits en direct.
7. EFA bureaux : **Année de référence** → choisir 2010 ; **Conformité** doit afficher NON CONFORME (chiffres du §5). Pour
   l'EFA restauration, laisser l'année de référence à choisir en direct.
8. Enregistrer la vidéo de secours (§6) une fois la préparation faite.

## 4. Déroulé en direct (10 minutes)

| Min. | Page | Geste | Ce qu'on montre / ce qu'on dit |
|---|---|---|---|
| 0-1 | Accueil, **Bâtiment** | — | Site de Laon (02000), zone H1a déduite du code postal, deux EFA, maquette 3D |
| 1-2 | **Surfaces** | — | Restauration 1 200 m² SCAP1803 : référentiel OPERAT v9.0 réel |
| 2-4 | **Consommations → Factures** (EFA restauration) | sélectionner les 11 PDF de `factures-gaz-2026/` | Lecture sans IA ni service extérieur ; relevés, index, m³ × coefficient recoupés ; mention « Facture FICTIVE » ; enregistrer → 11 mois de gaz 2026 (94 298 kWh d'énergie finale, 104 775 kWh PCS) |
| 4-5 | **Consommations → Courbes** | — | 2010-2026 : saisonnalité, creux d'août, confinements 2020-2021, baisse après travaux |
| 5-6 | **Usages** | saisir l'audit restauration (§2) | Total 100 % contrôlé ; ces parts remplacent les hypothèses par défaut dans la correction climatique |
| 6-7 | **Climat** | — | Brute / corrigée / kWh corrigés/m² ; 2026 incomplète et non corrigeable (pas encore dans le fichier climatique) |
| 7-8 | **Année de référence** | choisir **2010** | Suggérée : la plus consommatrice (brute) ; 2020-2021 exclues ; la corrigée montre que 2010 était surtout froide |
| 8-9 | **Conformité** | — | Restauration CONFORME par le Cabs seul ; encadré « Autres EFA » : bureaux NON CONFORMES |
| 9-10 | **Tableau de bord**, **Export OPERAT** | télécharger les CSV | Frise jusqu'en 2050, comparatif N-2/N-1/N, fichiers OPERAT contrôlés |

Si le temps manque : sauter Courbes et Usages (les chiffres de conformité ne changent pas, la conformité se juge sur la brute).

## 5. Chiffres attendus

### Restauration (1 200 m², SCAP1803, électricité + gaz)

| Année | Électricité (kWh) | Gaz (kWh PCS) | Brute, énergie finale | Corrigée (hyp. D21) | Corrigée (audit saisi) | kWh corr./m² (audit) |
|---|---|---|---|---|---|---|
| **2010** (réf.) | 251 526 | 166 688 | **401 545** | 391 933 | 395 570 | 329,64 |
| 2013 | 241 550 | 163 660 | 388 844 | 383 045 | 384 879 | 320,73 |
| 2019 | 212 758 | 157 703 | 354 691 | 356 869 | 354 880 | 295,73 |
| 2020 (exclue) | 157 646 | 109 912 | 256 567 | 261 710 | 258 178 | 215,15 |
| 2021 (exclue) | 161 525 | 110 157 | 260 666 | 259 805 | 261 417 | 217,85 |
| 2022 | 185 320 | 141 910 | 313 039 | 318 668 | 314 459 | 262,05 |
| 2023 | 165 584 | 129 164 | 281 832 | 287 708 | 284 543 | 237,12 |
| 2024 | 154 901 | 121 280 | 264 053 | 269 080 | 267 537 | 222,95 |
| **2025** (suivie) | 149 077 | 116 517 | **253 942** | 258 180 | 255 268 | 212,72 |
| 2026 (11 mois) | 130 140 | 104 775 | 224 438 | non corrigeable | non corrigeable | — |

- Créf (2010) = **401 545 kWh** → objectifs Crelat : 2030 = **240 927**, 2040 = 200 773, 2050 = 160 618 kWh.
- Cabs = (99 CVC + 133 USE) × 1 200 = **278 400 kWh/an** (même seuil pour les trois jalons, hypothèse documentée).
- Suivi 2025 = 253 942 kWh : au-dessus de Crelat 2030 (+13 015 kWh) mais sous le Cabs (−24 458 kWh)
  → **CONFORME par l'objectif en valeur absolue (Cabs)**, aussi en 2040 et 2050 pour information.
- Message à faire passer : sans la méthode Cabs, le restaurant serait non conforme ; l'outil retient la plus favorable.

### Bureaux (500 m², SCAP0401, électricité + propane)

| Année | Électricité | Propane (kWh PCI) | Brute | Corrigée (hyp. D21) | Corrigée (audit) |
|---|---|---|---|---|---|
| **2010** (réf.) | 51 894 | 53 298 | **105 192** | 95 061 | 95 876 |
| 2019 | 44 750 | 41 035 | 85 785 | 87 923 | 87 755 |
| **2025** (suivie) | 39 988 | 31 601 | **71 589** | 76 319 | 75 960 |
| 2026 (11 mois) | 35 532 | 26 486 | 62 018 | non corrigeable | non corrigeable |

- Créf = **105 192 kWh** → Crelat 2030 = **63 115 kWh** ; Cabs = 107 × 500 = **53 500 kWh/an**.
- Suivi 2025 = 71 589 kWh → **NON CONFORME** : +8 474 kWh au-dessus de Crelat 2030, +18 089 kWh au-dessus du Cabs.
- Piste à citer : le propane (chauffage) pèse 44 % de la consommation 2025 ; c'est le premier poste à traiter (par exemple une
  pompe à chaleur) pour repasser sous l'objectif Crelat 2030.

## 6. Plan B

| Problème | Parade |
|---|---|
| Lecture des PDF impossible | importer `restaurant-2026-gaz-plan-b.csv` (mêmes kWh, vérifié par `demo-invoice.test.ts`) |
| Base inaccessible (« Impossible de joindre la base ») | Docker Desktop lancé → `npm run db:up`, recharger ; sinon couper `npm run dev`, `npx prisma generate`, relancer |
| Ordinateur ou réseau en panne | vidéo de secours enregistrée la veille + captures des pages Conformité et Tableau de bord |
| Question « vos chiffres sont-ils justes ? » | `npx vitest run src/modules/conformite/jeu-demo.test.ts` : tous les chiffres de ce guide recalculés en 1 seconde |

L'application marche hors ligne : seule la recherche d'ID-RNB (page Bâtiment) appelle un service extérieur ; ne pas la montrer
sans réseau.

## 7. Questions probables du jury

- **« Ce sont de vraies factures ? »** Non : factures et consommations sont fictives, et l'écran le dit. Le climat et les seuils
  réglementaires sont réels. Les lecteurs de vraies factures existent et sont testés sur le jeu interne de Mira (non publiable).
- **« Pourquoi 2010 comme référence ? »** Le décret permet de choisir une année entre 2010 et 2019 ; la plus consommatrice
  (en brut) donne l'objectif le moins exigeant. La consommation corrigée montre que 2010 était surtout une année froide.
- **« Pourquoi la conformité sur la brute et non sur la corrigée ? »** Consigne de Mira (D10) : la correction climatique est
  faite en arrière-plan et affichée pour information.
- **« Et 2026 ? »** Année en cours, 11 mois sur 12 : affichée, jamais utilisée pour le verdict tant qu'elle est incomplète.
- **« Que se passe-t-il si on réimporte une facture ? »** Les doublons sont signalés ; un mois validé n'est jamais écrasé.

## 8. Remettre la base à zéro après la démo

Consommations → Supprimer (tout, « inclure les mois validés »), ou `npm run db:reset` puis `npm run db:seed`
(⚠️ efface toute la base locale).

## 9. Régénérer le jeu

`node scripts/generer-jeu-demo.mjs` réécrit `public/exemples/jeu-demo/` à l'identique (graine fixe). Si le modèle change,
mettre à jour ce guide avec les valeurs que `jeu-demo.test.ts` signale.
