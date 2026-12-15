---
name: perfect-ui
description: Procédure de finition d'une interface de LOOT RUSH (HUD, panneaux, modales, donjon, mobile). À utiliser pour toute création ou modification d'UI (src/ui, src/modes/*UI*, styles.css) avant de la déclarer terminée — audit automatique (contraste, cibles, chevauchements, débordements), captures bureau + mobile, comparaison à ART_DIRECTION §6.
---

# perfect-ui — une interface lisible en une seconde, sur bureau comme sur téléphone

Référence : `docs/ART_DIRECTION.md` §1 (palette), §2 (couleurs réservées), §6 (interface). Décisions : journal
`docs/PROJECT_STATUS.md` §6. Défauts connus : U1, U2 (§3).

## Procédure

1. **Cadrer** — écrire en une phrase l'action principale de l'écran et ce que le joueur doit lire en premier.
   Lister les scènes concernées (liste complète : `node scripts/visual.mjs list`).
2. **Mesurer avant** (même si l'écran existe déjà) :
   ```
   npm run ui:audit -- --only <scènes> --label avant
   npm run ui:audit -- --only <scènes> --mobile --label avant-mobile
   npm run visual:capture -- --only <scènes> --label avant --size 1600x900
   npm run visual:capture -- --only <scènes> --label avant-mobile --mobile
   ```
   Rapports : `artifacts/ui-audit/<label>/<scène>.json` ; images : `artifacts/captures/<label>/`.
3. **Modifier** — une seule intention par étape. Jetons CSS existants (`--gold-hi`, `--ink-*`, `--ease-out-*`)
   plutôt que des valeurs en dur ; Cinzel pour les titres, Spectral pour le texte, aucune autre famille.
4. **Mesurer après** — mêmes commandes avec `--label apres` ; `npm run check`.
5. **Regarder** chaque capture avec l'outil Read (bureau ET mobile), à côté de la capture « avant ».
   Vérifier à l'œil ce que l'audit ne voit pas : hiérarchie, alignements, respiration, cohérence des cadres,
   rien sur le héros ni sur les télégraphes en combat.
6. **Critique** — skill `game-review` (ou agent `critic`) sur les captures « après ».
7. **Régression** — `npm run test:smoke` puis `npm run test:visual`. Si l'image change volontairement :
   `npm run test:visual:update`, regarder les nouvelles références, les committer avec le code.

## Critères de qualité

| Critère | Seuil | Mesuré par |
|---|---|---|
| Contraste du texte | ≥ 4,5:1 (≥ 3:1 si ≥ 24 px ou gras ≥ 18,66 px) ; « fond estimé » = vérifier sur la capture | `ui:audit` (`contraste`) |
| Cible interactive | ≥ 24 px partout (erreur) ; ≥ 44 px sur mobile | `ui:audit` (`cible-trop-petite`, `cible-tactile`) |
| Taille de texte | ≥ 12 px ; 10–12 px seulement pour un libellé secondaire, justifié ; < 10 px interdit | `ui:audit` (`texte-petit`) |
| Chevauchement d'éléments interactifs | aucun | `ui:audit` (`chevauchement`) |
| Texte hors écran / tronqué | aucun | `ui:audit` (`hors-ecran`) + Read |
| Action principale | identifiable en 1 s, unique par écran | Read + critique |
| Combat | aucun élément d'UI sur le héros, l'ennemi actif ou un télégraphe | Read (`dungeon-combat`, `dungeon-boss`) |
| Couleurs réservées | rareté et télégraphes jamais réutilisés pour autre chose | Read + ART_DIRECTION §2 |
| Animations d'UI | 120–260 ms, non bloquantes | lecture du CSS + `visual:anim` si doute |
| Langue | français correct, typographie française (espaces insécables avant « : ; ! ? ») | Read |

## Conditions de validation (toutes requises)

- `npm run ui:audit -- --only <scènes> --strict` et `… --mobile --strict` : **0 erreur** sur les écrans modifiés
  (les avertissements restants sont listés et justifiés dans le compte rendu).
- Captures « avant / après » bureau et mobile regardées ; le compte rendu cite les fichiers.
- Note `game-review` ≥ 8/10 sur l'axe UI/UX, aucun axe < 8 sur les écrans touchés.
- `npm run check`, `npm run test:smoke`, `npm run test:visual` verts (références mises à jour seulement si voulu).
- `docs/PROJECT_STATUS.md` mis à jour (défauts U* corrigés ou ajoutés).

Interdit : masquer un problème d'audit en excluant l'élément de l'audit ; baisser un seuil sans décision au journal.
