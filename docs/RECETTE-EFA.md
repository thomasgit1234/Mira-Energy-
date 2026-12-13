# Recette — bâtiment et EFA (phase 01, D27)

Page `/batiment`, connecté en propriétaire (M. Dupont). Valeurs fictives.

| N° | Action | Résultat attendu | OK |
|---|---|---|---|
| 1 | « Ajouter une EFA », surface 100 | Refus : « il reste 0 m² sur les 1 700 m² du bâtiment » | ☐ |
| 2 | Surface du bâtiment → 2 000, enregistrer ; ajouter une EFA de 300 m² | EFA ajoutée, lien « répartir sa surface par activité » | ☐ |
| 3 | « Modifier » cette EFA : SIRET 12345678200010 | Enregistré ; proposé dans l'export OPERAT (si aucune saisie n'y est déjà gardée) | ☐ |
| 4 | Rattacher `locataire.demo@example.com` | Le locataire (page Sécurité › changer) voit cette EFA et les bureaux, rien d'autre, sans bouton de modification | ☐ |
| 5 | « Supprimer… » sur le restaurant | Refusé : il a des consommations ; lien vers la suppression choisie | ☐ |
| 6 | « Supprimer… » sur l'EFA ajoutée, confirmer | Elle disparaît, les autres ne changent pas | ☐ |
| 7 | « Ajouter un bâtiment » (13001 Marseille, 800 m², station du 13) | Zone H3 ; avertissement « correction climatique indisponible » ; le bâtiment devient celui affiché, sélecteur « Bâtiment : » | ☐ |
| 8 | Supprimer la seule EFA de ce bâtiment | Annonce « le bâtiment sera supprimé avec elle » ; retour au site de Laon | ☐ |
| 9 | `npm run db:seed` avec un bâtiment ajouté | Le bâtiment ajouté n'est pas modifié | ☐ |

Automatique : `npx vitest run src/modules/batiment`, et `node scripts/verifier-cloisonnement.mjs` (serveur lancé).
