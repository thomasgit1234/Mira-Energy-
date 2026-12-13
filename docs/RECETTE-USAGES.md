# Recette — Répartition par usage (D29)

Objectif : saisir la répartition d'un audit énergétique (chauffage, refroidissement, ventilation et CTA, ECS, éclairage,
cuisson, bureautique, autres) et vérifier qu'elle remplace les hypothèses D21 dans la correction climatique et préremplit
l'export OPERAT. Données du site de démonstration : **fictives**.

Préalable : `npm run db:migrate` (migration `usage_shares`), puis redémarrer `npm run dev`.

| # | Action | Résultat attendu |
|---|---|---|
| 1 | Ouvrir **Usages** (barre latérale, groupe Données), EFA restaurant. | Une carte par énergie ; celles qui ont des consommations en premier. Sans saisie : « hypothèse Mira Énergie, 25 % chauffage… » pour l'électricité. |
| 2 | Électricité → « Saisir la répartition » : Audit, 2024, chauffage 30, refroidissement 10, ventilation 15, ECS 5, éclairage 20, bureautique 15, autres 5. | Barre colorée, « Total : 100 % » en vert. |
| 3 | Changer « autres » en 0 puis Enregistrer. | Refus : « Le total fait 95 % : il doit faire 100 %. » Rien n'est enregistré. |
| 4 | Remettre 5, Enregistrer. | « Répartition enregistrée » ; étiquette « Audit énergétique 2024 ». |
| 5 | Ouvrir **Climat**. | Encadré « Parts chauffage / refroidissement : électricité d'après l'audit 2024 ». La corrigée change (30 % chauffage au lieu de 25 %, plus 10 % de refroidissement) ; la brute ne change pas. |
| 6 | Ouvrir **Conformité**. | Verdict inchangé (calculé sur la brute). |
| 7 | **Export OPERAT**, année avec 12 mois d'électricité. | « dont chauffage » = 30 % et « dont refroidissement » = 10 % de la quantité ; mention « répartition par usage (audit énergétique 2024) ». |
| 8 | Saisir à la main « dont chauffage ». | La valeur saisie l'emporte. |
| 9 | Usages → « Supprimer la répartition ». | Retour à l'hypothèse D21 sur Climat ; plus de préremplissage dans l'export. |
| 10 | Compte locataire (Sécurité → locataire), `PUT /api/climat/usages` avec l'id de l'EFA restaurant. | 404 « EFA introuvable » (cloisonnement 9.3). |

Tests automatiques : `src/modules/climat/usage-breakdown.test.ts` (contrôle, priorité saisie > hypothèse, calcul
1 000 kWh → 1 040 kWh) et `src/modules/export/conso-file.test.ts` (préremplissage, propane en kg, saisie prioritaire).
