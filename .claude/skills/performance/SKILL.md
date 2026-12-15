---
name: performance
description: Procédure de mesure et d'optimisation des performances de LOOT RUSH — coût d'image, cadence, particules, mémoire, DOM, taille du build. À utiliser avant/après tout changement de rendu, de particules, de post-traitement, de boucle de jeu ou de dépendance, et avant une publication.
---

# performance — mesurer, comparer, ne jamais deviner

Budget (`docs/TECHNICAL_ARCHITECTURE.md` §6) : 60 i/s sur ordinateur portable à GPU intégré ; ≤ 16,6 ms par image dont ≤ 4 ms
de logique ; particules plafonnées ; aucune allocation par image dans les boucles chaudes ; textures ≤ 2048 px.

Attention : dans la session, Chromium rend WebGL **en logiciel** (SwiftShader). Les valeurs absolues y sont
pessimistes : on compare **avant / après sur la même machine**, jamais à un budget absolu mesuré ici.

## Procédure

1. **Référence** — avant toute modification :
   ```
   npm run perf -- --scenes hall,chest,combat,boss --frames 240 --label avant
   npm run build      # noter la taille des fichiers de dist/assets
   ```
   Rapport : `artifacts/perf/avant/report.md` (+ `report.json`), après 30 images de chauffe : coût d'image médian /
   p95 / max, part des images > 16,7 ms, image complète CPU+GPU (`gl.finish()`), cadence rAF réelle, particules max,
   tas JS, nombre de nœuds DOM. Référence de la session : label `studio` (TESTING_GUIDE §7).
2. **Hypothèse** — désigner le poste coûteux (profil Chrome DevTools si besoin : `npm run dev`, onglet Performance)
   avant d'optimiser. Une optimisation sans mesure préalable est refusée.
3. **Modifier** — une optimisation à la fois ; aucun changement visuel (sinon : skills `perfect-animation` /
   `perfect-ui` et références visuelles).
4. **Mesurer après** — mêmes commandes, `--label apres`, même taille de fenêtre, machine au repos (ne pas lancer
   en parallèle d'une autre suite Playwright).
5. **Comparer** les deux `report.md` ; relancer une fois si l'écart est < 5 % (bruit).
6. **Non-régression** — `npm run check` et `npm run test:visual` : une optimisation ne change aucun pixel, sauf
   décision explicite.

## Critères de qualité

| Critère | Seuil |
|---|---|
| Image complète CPU+GPU p95 (scène touchée) | non dégradée de plus de 10 % ; amélioration attendue si c'est l'objet |
| Part d'images > 16,7 ms | non augmentée |
| Particules | plafond respecté (`ParticleSystem`), aucune fuite (compte revient au repos) |
| Tas JS | stable après 3 s de boucle (pas de croissance continue) |
| Nœuds DOM | stable entre deux ouvertures du même panneau |
| Build | bundle JS initial non augmenté de plus de 5 % sans justification écrite |
| Dépendances | aucune nouvelle dépendance d'exécution sans justification dans TECHNICAL_ARCHITECTURE |

## Conditions de validation (toutes requises)

- Rapports `avant` et `apres` produits sur la même machine, chiffres cités dans le compte rendu.
- Critères ci-dessus respectés ; tout écart justifié et accepté par une décision au journal.
- `npm run check` et `npm run test:visual` verts.
- `docs/PROJECT_STATUS.md` mis à jour (mesures notables, défauts de performance ouverts).
