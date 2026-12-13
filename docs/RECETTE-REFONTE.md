# Recette — refonte visuelle et page Réglementation (D28)

Serveur lancé (`npm run dev`), compte propriétaire de démonstration. Valeurs fictives.

| N° | Action | Résultat attendu | OK |
|---|---|---|---|
| 1 | Ouvrir l'accueil `/` | Barre latérale à gauche ; maquette 3D du site de Laon (restaurant en rouge, bureaux en orange) ; 4 chiffres clés ; parcours en 7 étapes | ☐ |
| 2 | Glisser la maquette à la souris | Elle tourne ; survoler un étage ou la légende estompe les autres EFA | ☐ |
| 3 | Cliquer « Restauration … 500 m² » dans la légende | Tableau de bord des bureaux | ☐ |
| 4 | Menu « Réglementation » | Chiffres clés, décret tertiaire et décret BACS côte à côte, schéma BACS, frise 2019 → 2050, sources dans « Sources » | ☐ |
| 5 | `/batiment` | Maquette 3D à côté de la fiche (surface, EFA, zone, station, ID-RNB, altitude) | ☐ |
| 6 | `/collecte` | Six tuiles de collecte avec icône ; tableau des données collectées | ☐ |
| 7 | `/conformite`, `/climat`, `/comparateur` | Explications repliées (« Règle de conformité », « Méthode », « Règles ») ; un clic les ouvre | ☐ |
| 8 | Fenêtre de 390 px de large | Barre de navigation horizontale en haut, aucune barre de défilement horizontale | ☐ |
| 9 | Préférence système « réduire les animations » | La maquette ne bouge plus d'elle-même | ☐ |

Automatique : `npx vitest run src/modules/dashboard/building-model.test.ts` (6 tests : site de Laon 4 + 1 niveaux, surface non attribuée, petite EFA, trop d'EFA, surface invalide, EFA plus grandes que le bâtiment).
