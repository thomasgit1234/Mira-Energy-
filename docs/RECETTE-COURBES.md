# Recette — courbes par énergie

Page : **/collecte/courbes** (lien « Voir les courbes, énergie par énergie » sur /collecte). Lecture seule : elle montre les
consommations telles que renseignées (kWh bruts, par mois), sans correction du climat ni interpolation.

Pré-requis : site de démo + CSV `public/exemples/consommations-demo-2010-2018.csv` importé (données **fictives**).

## Automatique
| Vérification | Commande | Attendu |
|---|---|---|
| Axe commun, trous, validés / non validés, années incomplètes, échelle | `npx vitest run src/modules/collecte/curves.test.ts` | 9 passés |
| Projet complet | `npm run check` | tout vert |

## Manuel
| # | Action | Attendu | OK ? |
|---|---|---|---|
| 1 | Ouvrir la page | Un graphique par énergie (électricité, gaz ; propane si la PR #19 est fusionnée), même axe des années | ☐ |
| 2 | Électricité | « 40 500 kWh en 2025 », 128 mois renseignés, 24 validés ; courbe coupée en 2011 et de 2020 à 2024 ; note « 2011 (8/12) … 2020-2024 » | ☐ |
| 3 | Survoler une courbe, ou y aller avec Tab puis les flèches | Mois, valeur, origine, « validé » ou « non validé » ; sur un trou : « non renseigné » | ☐ |
| 4 | Affichage « Une année », 2025, comparer à 2019 | 12 mois ; 2025 en couleur, 2019 en pointillés gris ; l'en-tête donne le total de 2025 | ☐ |
| 5 | Cocher « Même échelle » | Tous les graphiques ont le même maximum | ☐ |
| 6 | « Voir les valeurs » | Tableau années × mois ; « — » = non renseigné, « * » = non validé | ☐ |
| 7 | Sélecteur : bureaux | « Aucune donnée renseignée » pour chaque énergie, avec les liens de saisie et d'import | ☐ |
| 8 | `/collecte/courbes?efa=inconnue` | « EFA introuvable. » | ☐ |
| 9 | Mobile (390 px) | Pas de défilement horizontal de la page ; chaque graphique défile seul, ouvert sur les années récentes | ☐ |
