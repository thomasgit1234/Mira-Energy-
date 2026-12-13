# Recette — export CSV OPERAT (phase 08)

Page `/export` (« Export OPERAT », dernière étape du tableau de bord). Valeurs d'essai fictives : SIREN `123456782`, SIRET `12345678200010`.

| N° | Action | Résultat attendu | OK |
|---|---|---|---|
| 1 | Ouvrir `/export` sans rien saisir | Les deux boutons sont grisés, chaque point à corriger est listé et le champ concerné est en rouge | ☐ |
| 2 | Remplir structure, cas, occupant, propriétaire, bâtiment, chauffé / refroidi | « Aucune erreur détectée » sur les deux fichiers | ☐ |
| 3 | Télécharger le fichier 1 | `123456782_EFA_JJMMAAAA.csv`, 44 colonnes, majuscules sans accent | ☐ |
| 4 | Télécharger le fichier 2 | `123456782_CONSOMMATIONS_AAAA_JJMMAAAA.csv`, 173 colonnes, une ligne par activité | ☐ |
| 5 | Choisir « Année de référence » | Nom en `_REFERENCE_`, colonne 2 = REFERENCE, colonne 3 = 01/01 de l'année choisie | ☐ |
| 6 | Choisir une année incomplète | Erreur « n mois sur 12 » ; levée si la collecte est complétée ou la quantité saisie (alerte) | ☐ |
| 7 | EFA avec du propane | Quantité en kg = kWh ÷ 12,66 ; le gaz et l'électricité restent en kWh facturés | ☐ |
| 8 | Cocher « existe déjà dans OPERAT » | Le fichier EFA n'a plus cette EFA ; le fichier 2 porte la référence saisie | ☐ |
| 9 | Recharger la page | La saisie est gardée (dans ce navigateur) ; « Effacer ma saisie » la vide | ☐ |
| 10 | `/export?efa=inconnue` | « EFA introuvable. » | ☐ |

Preuve automatique : `npm test`. `operat-format.test.ts` compare nos en-têtes aux spécifications ADEME (`data/referentiels/operat/spec/`).
Contrôle ponctuel du 1er décembre 2026 : sortie identique octet par octet à celle du générateur HTML fourni par Mira, sur 600 projets aléatoires.

**Non vérifié : un vrai import sur OPERAT** (il faut un compte). À faire avec Mira avant la soutenance.
