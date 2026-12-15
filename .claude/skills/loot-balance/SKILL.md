---
name: loot-balance
description: Procédure obligatoire pour tout changement touchant le butin de LOOT RUSH — poids de rareté, coffres, pitié, affixes, uniques, niveaux d'objet, recyclage, forge, coûts. Vérifie que les taux affichés au joueur sont exactement ceux du code (D6), mesure les taux observés sur 100 000 tirages et l'économie qui en découle.
---

# loot-balance — des taux honnêtes, affichés, vérifiés

Règle (D6) : les taux sont **normalisés, affichés et identiques au code** ; aucune garantie cachée ; la pitié est
documentée et ne dépasse jamais Rare. Référence : `docs/GAME_DESIGN.md` (raretés, coffres, objets) ;
code : `src/config/gameConfig.ts` (`BASE_RARITY_WEIGHTS`, `CHESTS`, `PITY`, `UPGRADE`, `SALVAGE_YIELD`),
`src/loot/` (`RaritySystem`, `LootEngine`, `itemData`, `uniques`), `src/game/ChestSystem.ts`.

## Procédure

1. **État initial** — `npm run loot:report` → `artifacts/loot-report.md` ; le copier en `artifacts/loot-report-avant.md`.
2. **Proposition chiffrée** — avant d'éditer, écrire le tableau « avant → après » des poids, des pourcentages
   normalisés (poids ÷ somme des poids éligibles) et de l'effet attendu (ex. « Légendaire en coffre ordinaire :
   1 sur ~200 → 1 sur ~170 »). Toute nouvelle règle de garantie est une **décision** : l'ajouter au journal.
3. **Modifier** le code (zone `game-designer`) ; mettre à jour `docs/GAME_DESIGN.md` dans la même modification.
4. **Mesurer** :
   ```
   npm run loot:report                    # 100 000 tirages par coffre, graine fixe ; sortie 1 si écart > 4 σ ou pitié > Rare
   npm run loot:report -- 1000000 7       # confirmation : <tirages> <graine>
   npm run check                  # tests/rarity.test.ts, tests/loot.test.ts, tests/game.test.ts
   ```
5. **Vérifier l'affichage** — `npm run visual:capture -- --only panel-rates` puis **regarder** la capture :
   chaque pourcentage affiché = colonne « affiché » du rapport, à l'arrondi près.
6. **Économie** — vérifier dans le rapport et `tests/game.test.ts` que : coût de forge, rendement du recyclage et
   gains d'or restent cohérents (pas de boucle infinie recycler → forger → recycler rentable).
7. **Critique** — `critic` ou skill `game-review` (axe Respect des règles + Game feel du butin).

## Critères de qualité

| Critère | Seuil |
|---|---|
| Somme des taux affichés par coffre | 100 % (± arrondi d'affichage) |
| Taux affiché ↔ code | identiques (même fonction de normalisation, aucune copie manuelle) |
| Taux observé ↔ théorique | \|écart\| ≤ 4 σ sur 100 000 tirages, toutes raretés, tous coffres |
| Pitié | ne produit jamais mieux que Rare ; plus longue série sans Rare+ < seuil `PITY` |
| Raretés intangibles | Commun ≥ 70 % du coffre ordinaire ; Mythique ≤ 0,01 % (sauf décision au journal) |
| Objets | chaque objet tiré passe `verifyItem` (affixes dans les bornes de sa rareté) |
| Uniques | tous atteignables par au moins une source documentée |

## Conditions de validation (toutes requises)

- `npm run loot:report` : verdict **conforme** (code de sortie 0) ; rapports avant/après joints au compte rendu.
- `npm run check` vert ; un test ajouté ou ajusté pour toute règle nouvelle.
- Capture `panel-rates` regardée : affichage = code.
- `docs/GAME_DESIGN.md` et, si une règle change, `docs/PROJECT_STATUS.md` §6 (nouvelle décision) à jour.

Interdit : un taux affiché calculé autrement que le taux réel ; une garantie non affichée ; modifier les tests
pour qu'ils acceptent un écart.
