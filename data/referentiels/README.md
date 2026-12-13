# Référentiels

Les dossiers `climat/` et `operat/` contiennent des données **réelles et sourcées** (voir plus bas). Toute valeur
réglementaire (données climatiques, Cabs, catégorie OPERAT) doit être sourcée ; à défaut, elle est marquée fictive ou
« non calculable ».

- Les anciens fichiers fictifs categories.csv et zones-climatiques.csv ont été supprimés (branche site-laon) ; le test
  `scripts/no-demo-codes.test.ts` vérifie qu'aucun code DEMO_* ne revient.

Import : `npm run db:import` (idempotent).

## `operat/referentiel_activites_OPERAT_v9.0.csv` — référentiel d'activités RÉEL
- **Source** : ADEME, « Description Import CSV CONSOMMATIONS » V9.0 du 08/04/2026, onglet 5 (pack Mira du 09/10/2026).
- **Contenu** : 64 catégories (`CAPxx` / `CAPxxxx`), 491 sous-catégories (`SCAPxxxx` / `SCAPxxxxxx`), ajustement
  climatique par usage, indicateurs d'intensité d'usage et valeurs étalon. Une ligne par indicateur.
- **Format** connu uniquement de `src/modules/batiment/operat-activites.ts`.
- `npm run db:import` l'écrit dans `ReferenceData` (types `CATEGORY` et `SUBCATEGORY`) et supprime les lignes qui n'y
  figurent plus, sauf celles encore utilisées par une ligne de surface (avertissement).
- **Mise à jour** : un seul fichier `referentiel_activites_OPERAT_v<X>.csv` dans le dossier ; pour passer en v9.1,
  remplacer le fichier puis relancer `npm run db:import`.

## `operat/departement_zone_climatique.csv` — zone climatique par département RÉELLE
- **Source** : pack Mira du 09/10/2026, table dérivée des stations météo du référentiel OPERAT V9.0 (ADEME, onglet 6).
- **Format** : `departement;zone_climatique;remarque`, connu uniquement de `src/modules/batiment/zone-climatique.ts`.
- Zone unique par département, sauf l'Hérault (34 : `H2c/H3`, choisir via la station). Corse en 2A / 2B. Pour les DOM
  (971 à 976), la colonne donne le nom du territoire : la zone est traitée comme « non définie ».
- Pas importée en base : lue à la demande ; `npm run db:import` se contente de la vérifier.

## `operat/stations_meteo_OPERAT_v9.0.csv` et `operat/spec/` — export OPERAT
- **Source** : ADEME, pack Mira du 09/10/2026. 169 stations météo (onglet 6 du document V9.0) ; description des colonnes des CSV
  d'import EFA V6.0 (44) et CONSOMMATIONS V9.0 (173).
- Stations lues à la demande par `src/modules/batiment/stations-source.ts`. Les `spec/` servent aux tests : nos en-têtes leur sont comparés.

## `operat/cabs_valeurs_absolues_2030.json` — valeurs absolues Cabs RÉELLES, toutes catégories (D30)
- **Source** : arrêté du 1er août 2025 « valeurs absolues VI », annexe I consolidée (valeurs absolues 2030), Bulletin
  officiel du ministère : https://www.bulletin-officiel.developpement-durable.gouv.fr/notice?id=Bulletinofficiel-0034142
  (fichier « ATDL2430864A_Annexe I.pdf », 217 pages, non versionné).
- **Produit par** `node scripts/extraire-cabs.mjs <annexe-I.pdf>` (lecture du texte et de sa position, sans IA) :
  430 sous-catégories de 59 catégories. Le script affiche ce qu'il n'a pas su lire ; rien n'est deviné.
- **Contrôles** : la restauration redonne exactement `cabs_CAP18_restauration.json` (saisi par l'équipe) ; toutes les
  lignes « < 400 m » et USE étalon relues dans le texte brut du PDF sont identiques (aucun écart).
- **Non repris** (cas particuliers de l'arrêté, « non calculable ») : centres de données (table de PUE), piscines et
  espaces aqualudiques (plusieurs tableaux CVC), zones de froid alimentaire des GSA, halles, tribunaux, gares maritimes…
- Lu uniquement par `src/modules/conformite/cabs-source.ts`.

## `operat/cabs_CAP18_restauration.json` — fichier de contrôle
Saisie de la catégorie CAP18 vérifiée par l'équipe (novembre 2026). Sert de contrôle à `scripts/extraire-cabs.mjs`, qui en
reprend aussi SCAP1800 et SCAP1811 (tableaux que l'extracteur ne lit pas). L'application ne le lit plus.

## `climat/coefficients_saint_quentin_02320001.csv` — données climatiques RÉELLES (correction climatique, D10)
- **Source** : fourni par Mira (méthode OPERAT), station **Saint-Quentin 02320001**, station du référentiel OPERAT pour
  l'Aisne ; degrés-jours « professionnels de l'énergie », seuil 18 °C, chauffage et climatisation, 2001 à 2025.
- **Format** : `annee;dju_chauffage;dju_climatisation`, séparateur « ; », point décimal, une ligne par année.
- Sert **uniquement** au calcul de la correction climatique (référence = moyenne 2001-2020, coefficients bornés entre
  0,5 et 2) ; ces valeurs ne sont **pas affichées** (consigne de Mira du 17 octobre 2026).
- Pas importé en base : lu à la demande par le module climat ; `npm run db:import` se contente de le vérifier.
- Le format n'est connu que de `parseClimateCsv` / `readClimateFile` (`src/modules/climat/coefficients-source.ts`).
- Les anciens DJU mensuels Météo-France (dossier `dju/`, stations Aulnois-sous-Laon et Saint-Quentin) ont été retirés le
  18 octobre 2026 ; la table `DjYear` n'est plus alimentée.
