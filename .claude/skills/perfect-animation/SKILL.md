---
name: perfect-animation
description: Procédure de finition d'une animation ou d'un effet visuel de LOOT RUSH (coffre, personnages, ennemis, coups, VFX, transitions). À utiliser pour toute création ou modification de mouvement (ChestAnimationController, ActorArt, ArenaRenderer, ParticleSystem, Compositor, ANIM de gameConfig) — décomposition image par image, vérification des 12 principes, du timing et de la lisibilité.
---

# perfect-animation — chaque mouvement a un poids, une intention et une fin

Référence : `docs/ART_DIRECTION.md` §4 (personnages), §7 (animation et VFX), §2 (couleurs réservées).
Le jeu est déterministe : une séquence se rejoue à l'identique (`advance()` fait avancer le moteur ET les
animations DOM ensemble, voir `docs/TESTING_GUIDE.md`).

## Procédure

1. **Intention** — écrire : ce que l'animation doit faire ressentir, sa durée cible, ses temps forts
   (anticipation → action → impact → retour), la couleur de sa source (rareté, élément, télégraphe).
2. **Décomposer l'existant** :
   ```
   npm run visual:anim -- --scene chest --rarity legendary --fps 15 --duration 5 --name avant
   npm run visual:anim -- --scene combat --fps 20 --duration 4 --name combat-avant
   ```
   Scènes : `chest` (`--rarity common…mythic`), `idle`, `combat`, `boss`. Sortie dans `artifacts/anim/<nom>/` :
   `sheet.png` (planche annotée en temps de jeu), `frame_###.png`, `anim.mp4` / `anim.gif` (ffmpeg présent).
3. **Regarder** `sheet.png` puis les images clés (Read). Noter les défauts avec leur instant (ex. « t = 1,20 s :
   le couvercle traverse la serrure »).
4. **Modifier** — une seule intention par étape ; durées et courbes dans le bloc `ANIM` de `src/config/gameConfig.ts`
   ou les constantes du module, jamais de nombres magiques dispersés. Aucune allocation par image dans les boucles chaudes.
5. **Redécomposer** avec `--name apres` aux mêmes réglages ; comparer les planches côte à côte.
6. **Rareté** — pour le coffre, produire les 6 planches (`--rarity common … mythic`) : chaque palier doit être
   plus intense que le précédent et reconnaissable sans lire de texte.
7. **Critique** — skill `game-review` (axes Animation et Game feel) ; **performance** si particules ou passes
   ajoutées (`npm run perf -- --scenes chest,combat --label apres`).
8. **Régression** — `npm run test:visual` ; mise à jour des références seulement si le changement est voulu.

## Critères de qualité

| Critère | Seuil |
|---|---|
| Anticipation d'un coup ennemi | ≥ 0,25 s lisible (pose + télégraphe de la bonne couleur) |
| Impact | hit-stop 40–80 ms, flash bref, recul ; pas plus de 3 effets simultanés sur la cible |
| Arcs | trajectoires courbes (pas de glissement linéaire) pour membres, armes, objets lancés |
| Follow-through | capes, chaînes, cheveux, particules finissent après le corps |
| Timing coffre | chaque étape visible sur la planche ; aucune image « vide » > 0,3 s ; total cohérent avec `ANIM` |
| Lisibilité | silhouette reconnaissable à chaque image clé ; télégraphe jamais masqué par un VFX |
| Couleur | VFX à la couleur de leur source ; couleurs réservées (ART_DIRECTION §2) jamais détournées |
| Fin propre | retour à une pose de repos stable ; aucun saut d'une image à la suivante (comparer les images voisines) |
| Coût | pas de baisse de cadence mesurable (`perf` avant/après, même machine) |

## Conditions de validation (toutes requises)

- Planches « avant / après » produites, regardées, citées (chemin + instant) dans le compte rendu.
- Aucun défaut noté à l'étape 3 restant sans justification.
- Note `game-review` ≥ 8/10 sur Animation et Game feel.
- `npm run check` et `npm run test:visual` verts ; références mises à jour et revues si l'image change.
- `perf` : p95 de l'image complète CPU+GPU non dégradé de plus de 10 % sur les scènes touchées.
- `docs/PROJECT_STATUS.md` mis à jour.
