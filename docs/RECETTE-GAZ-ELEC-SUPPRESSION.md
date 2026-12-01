# Recette — tâche 2.1 : factures de gaz, export Enedis, suppression

Pages : **/collecte/factures** (gaz et propane), **/collecte/enedis** (électricité), **/collecte/suppression**. Décision : **D24**.

**Données internes.** Les deux jeux viennent d'un client réel (anonymisé) : ils se rangent dans `data/prive/factures-gaz/` et
`data/prive/enedis/` (ignorés par Git) et n'entrent jamais dans le dépôt, qui est public.

Après le pull : rien à installer, aucune migration. Redémarrer `npm run dev`.

## Automatique
| Vérification | Commande | Attendu |
|---|---|---|
| Lecture, répartition, recouvrements, suppression | `npx vitest run src/modules/collecte` | tous passés |
| Vérité terrain du gaz (si le dossier privé est présent) | `npx vitest run src/modules/collecte/gas-invoice` | « 43 factures, 810 valeurs comparées, 0 écart(s) » |
| Export Enedis (si le fichier privé est présent) | `npx vitest run src/modules/collecte/enedis` | 1 compteur, 13 années, rien à relire |
| Projet complet | `npm run check` | tout vert |

## Gaz (avec le jeu privé)
| # | Action | Attendu | OK ? |
|---|---|---|---|
| 1 | Choisir l'EFA **restaurant**, puis les 43 PDF d'un coup | 43 factures (122 pages) : 14 relevés, 27 estimations, 1 régularisation, 1 mise en service ; aucune à relire, aucun rejet | ☐ |
| 2 | Tableau des périodes | Relevés cochés ; 26 estimations remplacées repliées ; une période « déduite des index » (mai à septembre 2016) décochée | ☐ |
| 3 | Tableau des années | 12/12 de 2010 à 2015 ; 2016 incomplète, trou signalé | ☐ |
| 4 | Cocher la période déduite des index | 2016 passe à 12/12 | ☐ |
| 5 | Afficher les estimations, en cocher une remplacée | « se recouvrent », enregistrement bloqué ; la décocher | ☐ |
| 6 | Enregistrer deux fois | Même nombre de mois, aucun doublon en base ; courbe du gaz sur /collecte/courbes | ☐ |
| 7 | Mélanger des PDF de gaz et de propane | Chaque facture va dans son bloc | ☐ |

## Électricité (avec le fichier privé)
| # | Action | Attendu | OK ? |
|---|---|---|---|
| 1 | Choisir l'EFA, puis le fichier .xlsx | 1 compteur (zéros de tête gardés), années 2011 à 2023, avertissement « fichier annuel » | ☐ |
| 2 | Enregistrer | 156 mois (13 × 12), non validés (144 sur le restaurant de démo, dont 2023 est déjà validée et donc conservée) ; /collecte indique « annuel réparti par jour » | ☐ |
| 3 | Un autre fichier (texte, autre Excel) | Refusé avec la raison | ☐ |

## Suppression
| # | Action | Attendu | OK ? |
|---|---|---|---|
| 1 | Filtrer « Gaz », « Tout » | Nombre de mois, kWh et années affichés avant de confirmer | ☐ |
| 2 | Télécharger la sauvegarde | CSV réimportable par /collecte/import | ☐ |
| 3 | Taper autre chose que SUPPRIMER | Bouton bloqué | ☐ |
| 4 | Confirmer | Seule la sélection disparaît ; les autres énergies et l'autre EFA restent | ☐ |
| 5 | Sélection avec des mois validés | Conservés, sauf si la case « Supprimer aussi les mois validés » est cochée | ☐ |
| 6 | Sélectionner l'année de référence | Avertissement : Crelat et verdict non calculables | ☐ |

## Limites (à dire au jury)
- Gaz : une seule famille de fournisseur (Gaz de France → GDF SUEZ → ENGIE). Pas de lecture d'images (scan).
- Gaz en **kWh PCS** comme sur la facture, propane en **kWh PCI** (D23) : l'application additionne les deux sans conversion, à trancher avec Mira.
- Répartition par jour : le total d'une période est exact, le profil mensuel est une estimation.
- Électricité : l'export est **annuel**. Les mois sont un forfait ; la correction climatique, mensuelle, en dépend.
- L'export Enedis est celui d'un hôtel (son README) : vérifier avec Mira qu'il correspond au site de la démonstration.
- Suppression définitive, par EFA. Effacement d'un compte et registre RGPD (9.4) : non faits.
