# LOOT RUSH — mémoire du studio (chargée à chaque session)

ARPG de loot **Dark Fantasy premium** dans le navigateur : coffres → objets → équipement → donjons → duels classés.
Vite 6 + TypeScript strict, Canvas 2D + compositeur WebGL2, sans moteur. Interface et documents **en français**.

## Documents de référence (source unique de vérité)

| Document | Contenu | Qui le tient à jour |
|---|---|---|
| `docs/PROJECT_STATUS.md` | phase en cours, plan, défauts connus, **journal des décisions** | tous (à chaque fin d'étape) |
| `docs/GAME_DESIGN.md` | règles du jeu, loot, combat, zones, PvP compétitif | game-designer |
| `docs/ART_DIRECTION.md` | palette, lumière, personnages, UI, critères visuels | art-director |
| `docs/TECHNICAL_ARCHITECTURE.md` | modules, flux, sauvegarde, réseau, outillage du studio | gameplay-dev, network-engineer |
| `docs/TESTING_GUIDE.md` | tests unitaires, Playwright, contrôle visuel, hooks | qa-engineer |

Règle : une décision validée est écrite **une seule fois** dans `PROJECT_STATUS.md › Journal des décisions`,
puis référencée (D1, D2…) ailleurs. En cas de contradiction entre documents, le journal fait foi ; corriger
l'autre document dans la même modification. Ne jamais effacer une décision : la marquer « remplacée par Dn ».

## Cycle obligatoire (aucune tâche n'est « finie » parce qu'elle compile)

ANALYSE → PLAN → DÉVELOPPEMENT → TESTS → INSPECTION VISUELLE → CRITIQUE → CORRECTION → VALIDATION

1. **Analyse / plan** : lire le statut et le document concerné ; énoncer critères d'acceptation mesurables.
2. **Développement** : une étape à la fois, petite, réversible.
3. **Tests** : `npm run check` (tsc + vitest) ; logique de jeu → test Vitest ajouté ou ajusté.
4. **Inspection visuelle** (tout changement de rendu, d'UI ou d'animation) : `npm run visual:capture`,
   séquences avec `npm run visual:anim`, **regarder les images** (outil Read), comparer à ART_DIRECTION.
5. **Critique** : skill `game-review` ou agent `critic` sur le résultat réel (captures), pas sur l'intention.
6. **Correction** puis **validation** : `npm run test:e2e` ; si l'image change volontairement,
   `npm run test:visual:update` puis vérifier les nouvelles références avant de les committer.
7. Mettre à jour `docs/PROJECT_STATUS.md`.

**Pendant la refonte au style de Marée Morte : cycle allégé (D13)**, pour économiser temps et tokens.
- **À chaque étape** : `npm run check` et **une seule** capture ciblée de ce qui a changé
  (`npm run visual:capture -- --only <scène> --size 1280x720 --clip x,y,l,h` ; une seule rareté ou scène). Commit et push.
- **À la fin de chaque lot** : le cycle complet ci-dessus (smoke ; visual, puis mise à jour et relecture des références ;
  perf ; ui:audit ; captures 1600×900 et 1280×720 ; 6 raretés ; critique `game-review` ; documents).
  Un lot n'est « fini » qu'après. Les seuils des skills ne changent pas : ils s'appliquent en fin de lot.
- **Pas de sous-agent** pendant la production : la critique se fait dans la session (skill `game-review`).
- **Peu d'images** : recadrer, petite taille ; planches complètes seulement à la validation du lot.

## Équipe (sous-agents `.claude/agents/`) et skills (`.claude/skills/`)

- Agents : `art-director`, `animation-vfx`, `game-designer`, `gameplay-dev`, `network-engineer`, `qa-engineer`, `critic`.
  Chacun a une zone de fichiers ; hors zone, il propose au lieu de modifier. `critic` ne modifie rien.
  Non utilisés pendant la refonte (D13) : ils repartent de zéro à chaque appel.
- Skills : `perfect-ui`, `perfect-animation`, `loot-balance`, `game-review`, `performance`, `release-check`.

## Commandes

```
npm run dev                 # serveur Vite (5173)
npm run check               # tsc --noEmit + vitest (≈ 5 s)
npm run test:smoke          # Playwright : 8 parcours d'interaction (≈ 2,5 min)
npm run test:visual         # Playwright : 12 scènes, tolérance 0 pixel (≈ 3 min)
npm run test:visual:update  # régénère les références (après validation visuelle seulement)
npm run visual:capture -- --only hall,dungeon-combat [--size 1600x900] [--clip x,y,l,h]
npm run visual:anim -- --scene chest --rarity legendary --fps 10 --duration 4   # --keys 0.3:Space pour agir
npm run visual:sheet -- --subject hero|skeleton|archer --name v2   # planche personnage : poses, variantes, silhouettes, coût de dessin
npm run ui:audit -- --only hall,panel-forge [--strict]   # contraste, cibles, débordements
npm run perf -- --scenes hall,chest,combat,boss --label avant         # coût d'image, cadence, mémoire
npm run loot:report         # taux affichés vs observés (100 000 tirages / coffre), pitié
npm run visual:stability    # une scène figée donne-t-elle toujours la même image ?
npm run build               # build de production (GitHub Pages, base relative)
```
Sorties : `artifacts/` (ignoré par git). URL de debug : `/?autostart&manual` (`manual` et `force` : dev uniquement).

## Garde-fous automatiques (hooks `.claude/settings.json`)

- Édition d'un `.ts` → `tsc` incrémental ; erreurs renvoyées à Claude (à corriger avant de continuer).
- `git commit` → tsc + vitest + recherche de secrets / identifiants de modèle / fichiers interdits ; refus si échec.
- Commandes git destructrices (push forcé, reset --hard, clean -f, checkout ., rebase…) → confirmation humaine.
- Fichiers protégés : `.env*`, `.dev.vars`, clés, `.git/`, `package-lock.json` (passer par npm),
  `e2e/__screenshots__/` (passer par `test:visual:update`) ; `.claude/settings.json` et `.claude/hooks/` → confirmation.
- Fin de tour : code modifié → tsc (+ vitest) doivent passer.
Journal d'audit des hooks : `node_modules/.cache/lr-hooks/hooks.log`.

## Règles permanentes

- **Pas de version mobile** (D10) : cible navigateur d'ordinateur, de 1280×720 à 1920×1080.
- **Pas de mode coopératif** (D1). Multijoueur = compétitif uniquement : profils, comparateur, duels 1v1, classement.
- Le client ne s'attribue **jamais** une victoire ni des points : validation serveur (D3).
- Aucun secret dans le frontend ni dans le dépôt ; GitHub n'est pas une base de données de joueurs.
- Taux de loot : normalisés, affichés, identiques au code ; aucune garantie cachée (D6). Tout changement → skill `loot-balance`.
- Pas de dépendance sans justification écrite dans TECHNICAL_ARCHITECTURE.md ; pas d'outil non fiable.
- Code graphique de Marée Morte (même auteur, D13) : **copié tel quel** en JavaScript dans `src/render/mm/`, relié au
  jeu par une couche TypeScript strict ; jamais réécrit ligne à ligne. Exception au TypeScript strict limitée à ce
  dossier. Ne jamais y reprendre le réseau coopératif de Marée Morte (D1).
- Pas d'identifiant de modèle d'IA dans le code, les commits ou les documents du dépôt.
- Ne pas écraser une configuration sans sauvegarde ; ne jamais lancer `npm audit fix --force`.
- Qualité avant vitesse ; une étape à la fois ; ne jamais déclarer « fonctionnel » ce qui n'a pas été testé.
- Branche de travail : `claude/focused-ramanujan-yesr6w`. Pas de PR sans demande explicite.
