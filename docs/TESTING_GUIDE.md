# LOOT RUSH — Guide de test

> Propriétaire : agent `qa-engineer`. Une fonctionnalité n'est « terminée » qu'après les niveaux 1 à 4 applicables.

## 1. Niveaux de contrôle

| Niveau | Commande | Durée | Quand |
|---|---|---|---|
| 1. Types | `npm run typecheck` (ou automatique : hook après chaque édition `.ts`) | ~2 s | toujours |
| 2. Unitaires | `npm test` — `npm run check` = 1 + 2 | ~3 s | toute logique (loot, combat, progression, sauvegarde) |
| 3. Interaction | `npm run test:smoke` | ~2,5 min | UI, modes, flux de jeu |
| 4. Régression visuelle | `npm run test:visual` | ~3 min | rendu, UI, animations, CSS |
| 5. Inspection humaine assistée | `npm run visual:capture`, `npm run visual:anim` + lecture des images | variable | tout changement visible |
| 6. Mesures outillées | `npm run ui:audit`, `npm run perf`, `npm run loot:report` (§7) | 0,5–2 min | UI, rendu, butin (skills) |
| Livraison | skill `release-check` (`npm run check:all` + build + revue) | ~8 min | avant chaque livraison |

Pendant la refonte au style de Marée Morte (D13) : à chaque étape, niveaux 1–2 et **une** capture ciblée
(`--size 1280x720 --clip x,y,l,h`) ; niveaux 3, 4, 5 complet et 6, plus la critique, **en fin de lot**.

## 2. Tests unitaires (Vitest, `tests/`)

- `rarity.test.ts` : normalisation exacte, taux affichés = tables ; 100 000 tirages (χ² + intervalles à 5 σ) ;
  Protection du Destin plafonnée au Rare sans fausser la distribution conditionnelle.
- `loot.test.ts` : affixes dans les bornes de leur rareté (`verifyItem`), uniques atteignables, sources, icônes.
- `game.test.ts` : profil, inventaire, équipement, forge, sauvegarde (corruption, copies de secours, versions).
- `combat.test.ts` : déterminisme de `CombatSim`, équilibrage par acte, mécaniques de boss.
Règle : un bug corrigé = un test qui l'aurait détecté.

## 3. Playwright (`e2e/`, config `playwright.config.ts`)

- Chromium pré-installé (`/opt/pw-browsers`), `@playwright/test` épinglé à 1.63.0 : **ne pas** lancer `playwright install`.
- WebGL logiciel (SwiftShader) : lent mais fidèle. Fenêtre 1280×720, 1 worker, serveur Vite lancé automatiquement
  (port `E2E_PORT` ou 4173, réutilisé hors CI).
- Projets : `smoke` (8 parcours), `visual` (12 scènes), `tools` (capture / séquences, pas des tests).

### Déterminisme (D4) — pourquoi les images sont identiques au pixel près
1. `Math.random` et `crypto.getRandomValues` remplacés par un générateur à graine (`DEFAULT_SEED = 1337`).
   Ce générateur est **partagé** (particules, tirages d'objets des préréglages…) : rien de ce qui dépend d'une horloge
   réelle ne doit y puiser. L'audio a donc son propre générateur (`AudioManager`, `sndRng`) : son limiteur de
   répétition suit `AudioContext.currentTime`, que l'horloge de Playwright ne contrôle pas ; quand l'audio puisait
   dans `Math.random`, une machine chargée jouait ou sautait un son, ce qui décalait les particules (T3, corrigé à la
   mise en ligne : 12/12 identiques sous charge des 4 cœurs).
2. URL `/?autostart&manual` : la boucle temps réel est coupée ; le temps n'avance que par `advance()`.
3. Horloge Playwright installée puis mise en pause : `setTimeout`, `Date`, `performance.now` suivent le temps de jeu.
4. Animations DOM (WAAPI/CSS) mises en pause dès leur apparition puis avancées du même pas que le jeu ; une
   animation arrivée à 1 ms de sa fin est terminée (`finish()`) : sinon, au pas de 1/15 s, le navigateur l'arrondissait
   à sa fin sans la terminer, et ce qui attendait sa fin (retrait d'un titre, annonce suivante) n'arrivait jamais (P3.10).
5. Capture : `animations: 'disabled'`, curseur masqué, toasts et bannières masqués (`e2e/screenshot.css`).
6. Rastérisation stable : Chromium lancé avec `--disable-partial-raster`. Sans cette option, une page **figée**
   alterne entre 2-3 rendus (anticrénelage des bords d'éléments pivotés ou courbes — anneau de niveau, losanges du
   menu, nœuds de carte, coins de cartes — selon la portion de tuile re-rastérisée) : écarts de 1 à 21 niveaux sur
   4 à 184 pixels. Mesure : `npm run visual:stability` (§7).
Conséquence : comparaison **exacte** (`maxDiffPixels: 0`, `threshold: 0`) ; une différence est un vrai changement.
Ne jamais attendre avec `waitForFunction` en horloge figée : utiliser `advanceUntil(page, prédicat)`.
Ne pas lancer de travail lourd (build, rapport de loot, autre Playwright) pendant `test:visual` : ce n'est plus une
cause d'écart connue (T3), mais un écart observé dans ces conditions doit être rejoué au calme avant d'être jugé.

### Contre-tests du contrôle visuel (preuve qu'il détecte, et qu'il ne crie pas au loup)
Mesuré le 15/12/2026 (`maxDiffPixels: 0`, `threshold: 0`, `--disable-partial-raster`) :

| Essai | Modification | Attendu | Résultat |
|---|---|---|---|
| C1, C2 | aucune (2 passes complètes consécutives) | 12/12 | **12 passed**, 12 passed |
| A | teinte du squelette `#d8d0bc` → `#c8c0ac` (`combat/content.ts`) | `dungeon-combat` échoue | **échoue : 28 445 px** |
| B | `--gold-hi` `#f6dc98` → `#f2d890` (CSS) | `panel-forge` échoue | **échoue : 894 px** |
| B2 | `--gold-hi` `#f6dc98` → `#f6dc97` (1 niveau, 1 canal) | `panel-forge` échoue | **échoue : 408 px** |
| Stabilité | 10 captures d'une scène figée (`hall`, `reveal-mythic`, `reveal-legendary`, `dungeon-boss`) | 1 variante | **1 variante** chacune (2-3 sans l'option) |

Historique : au seuil 0,1 (défaut Playwright), A et B **passaient** (contre-test raté) ; au seuil 0,01 sans
`--disable-partial-raster`, les passes propres échouaient sur 4 à 184 px de bruit de rastérisation.

### Scènes nommées (`e2e/harness.ts › SCENES`)
`hall`, `hall-fresh`, `reveal-common|uncommon|rare|epic|legendary|mythic`, `panel-inventory|character|forge|codex|rates|dungeon`,
`dungeon-map`, `dungeon-combat`, `dungeon-boss` ; outil hors régression : `dungeon-act1` (les quatre ennemis de l'acte 1 dans la
même image — nécromancien, brute et guerrier au premier rang, archer derrière le guerrier (deux ennemis dans un même
couloir : étiquettes empilées) ; `ACT1_ROSTER`, composé par `stageFight`, qui remplace les ennemis du combat en cours). Profils : `fresh`, `midgame` (30 coffres, niveau ~24), `veteran` (4 actes).
Ajouter une scène : une entrée dans `SCENES` ; l'ajouter à `REGRESSION_SCENES` (`visual.spec.ts`) si elle doit être surveillée.

**Piège : ne rien modifier sous `src/` pendant une exécution Playwright.** Les tests tournent contre le serveur Vite
de développement ; une modification recharge la page à chaud et le test en cours échoue sur « Execution context
was destroyed … navigation » (vécu le 15/12 : `chaque rareté se révèle sans erreur`, puis 8/8 en relançant sans édition).

## 4. Mettre à jour les références visuelles (procédure stricte)

1. Le changement visuel est **voulu** et a été inspecté (`npm run visual:capture -- --only <scènes>`, images lues).
2. `npm run test:visual` échoue : ouvrir `test-results/**/<scène>-diff.png` et vérifier que la zone rouge correspond
   exactement au changement voulu (pas de régression ailleurs).
3. `npm run test:visual:update`, puis relancer `npm run test:visual` (doit passer).
4. Committer les nouvelles références **avec** le code qui les justifie ; mentionner les scènes dans le message.
Le hook de protection refuse toute écriture directe dans `e2e/__screenshots__/`.

## 5. Inspection des animations

`npm run visual:anim -- --scene <chest|idle|combat|boss|act1> [--rarity mythic] [--act 2] [--fps 15] [--duration 5] [--size 1600x900] [--keys 0.3:KeyE,1.2:Space] [--tips] [--boss-hp 0.61]`
(`--keys` : touches pressées à l'instant donné, en secondes de temps de jeu — frappe `KeyE`, parade `Space`, déplacement `KeyA`/`KeyD` ;
`--tips` : conseils du tutoriel réactivés, pour vérifier la place de leur carte ; `--boss-hp` : scène `boss`, vie du
gardien ramenée à cette fraction — juste au-dessus d'un seuil de phase (0,6 ; 0,25), le coup suivant du héros déclenche
le changement de phase, l'invocation et l'annonce. Limite connue : `--scene boss --act 2` bloque dans sa mise en place, A11.)

Planche de personnage : `npm run visual:sheet [-- --subject hero|skeleton|archer|brute|necro|warden --scale 240 --name hero-v2]` → `artifacts/sheet/<nom>.png`.
`hero` — ligne 1 : une tenue dans toutes les poses (repos, armé 50/100 %, impact, retour de frappe, parade, coup reçu,
pas, à terre 35/100 %) ; ligne 2 : 8 tenues au repos (l'équipement doit changer la silhouette). `skeleton` — ligne 1 : repos, armé 50/100 %, frappe,
retour, coup reçu, étourdi ; ligne 2 : variantes (goule, noyé) et autres ennemis. `archer` — ligne 1 : cycle de tir
(repos, carquois, encoche, traction, pleine traction, lâcher, salve, coup reçu) ; ligne 2 : retour, étourdi,
orientation à droite, demi-tour, variantes de teinte, guerrier pour comparaison. `brute` (taille 1, cellules plus larges) —
ligne 1 : repos, armé 50/100 %, frappe (avec traînée), retour, coup reçu, étourdi ; ligne 2 : variantes des actes 2 à 4,
squelette à l'échelle relative du bestiaire, armé 75 %, frappe 0,8, contre-jour. `necro` (taille 1,05) — ligne 1 : repos,
armé 50/100 %, lâcher, canalisation, coup reçu, étourdi ; ligne 2 : variantes des actes 2 à 4, squelette et archer à
l'échelle, canalisation +0,5 s, contre-jour. `warden` (Gardien des Ossuaires, taille 1, cellules larges) — ligne 1 :
repos, armé puis frappe de chaque attaque (taille, couperet, fracas), étourdi ; ligne 2 : repos +0,8 s, couperet 50 %,
retour de taille, coup reçu, phase 2, fracas 50 %, squelette à l'échelle (1/1,56), contre-jour ; ligne 3 : la ligne 1 en
aplat (chaque armé doit se lire sans couleur). Ligne 3 des autres sujets : la ligne 2 en aplat noir,
seuil d'opacité à 50 % (halos et ombre douce exclus) — test de silhouette d'ART_DIRECTION §4. Ligne 4 (ennemis) : la mort image par image (0 → 1,35 s, durée réelle `deathDuration`). À regarder avant toute
capture d'arène. L'outil affiche aussi le **coût CPU d'un dessin** du personnage à l'échelle du jeu (page en temps
réel, médiane de 10 lots de 30 ; ennemis : contre-jour de lune compris, comme en jeu) : à comparer avant / après une
retouche, sur la même machine.
→ `artifacts/anim/<nom>/frame_###.png`, `sheet.png` (planche 6 colonnes), `anim.mp4` et `anim.gif` (ffmpeg).
Lire la planche, puis les images clés (anticipation, impact, retour) ; vérifier arcs, timing, lisibilité des télégraphes,
absence de saut d'une image à l'autre. Captures fixes : `npm run visual:capture -- --only hall --label avant`, puis
`--label apres`, et comparer les deux dossiers ; `--size 1280x720` pour la plus petite fenêtre visée. (`--mobile`, 390×844,
existe encore mais n'est plus exigé : pas de version mobile, D10.)

## 6. Hooks automatiques (`.claude/settings.json`, scripts `.claude/hooks/`)

| Événement | Script | Effet |
|---|---|---|
| Avant Edit/Write | `protect-files.mjs` | refuse secrets, `.git/`, lockfile, références visuelles, `dist/` ; confirmation pour `.claude/settings.json` et `.claude/hooks/` |
| Après Edit/Write `.ts` | `typecheck.mjs` | tsc incrémental ; erreurs renvoyées à Claude ; rappels loot-balance / inspection visuelle |
| Avant Bash | `bash-guard.mjs` | confirmation pour git destructeur, push sur main, `rm -r` d'un dossier source ; **porte pré-commit** (tsc, vitest, secrets, identifiants de modèle, fichiers interdits) |
| Fin de tour | `stop-gate.mjs` | si code modifié : tsc (+ vitest) doivent passer, sinon reprise ; une seule relance |
Journal : `node_modules/.cache/lr-hooks/hooks.log`. Les hooks ne lancent pas Playwright (trop lent) : niveaux 3-4 à la main.
Tester un hook : `echo '<json>' | CLAUDE_PROJECT_DIR=$PWD node .claude/hooks/<script>.mjs`.

## 7. Outils de mesure (projet Playwright `tools` + scripts)

| Commande | Mesure | Sortie | Skill |
|---|---|---|---|
| `npm run ui:audit -- --only a,b [--strict] [--label x]` | contraste WCAG (fond composé des ancêtres, sinon estimé ; texte en dégradé : pire arrêt ; opacité animée : mesurée à son pic), cibles < 24 px, texte < 12 px, éléments hors écran (sauf dans un conteneur qui défile, lui-même à l'écran), chevauchements ; sous-arbres `inert` (interface derrière une fenêtre) ignorés, audités dans leur propre scène (P3.9) ; visibilité = opacité effective, ancêtres compris (P3.10) | `artifacts/ui-audit/<label>/<scène>.json` + résumé ; `--strict` échoue s'il reste une erreur | `perfect-ui` |
| `npm run perf -- --scenes hall,chest,combat,boss[,act1,volcano,ys] [--frames 240] [--label x]` | après 30 images de chauffe : coût d'une image (médiane, p95, max, % > 16,7 ms) et image complète avec `gl.finish()` (GPU compris), cadence rAF réelle 3 s, `volcano` et `ys` : premier combat des zones 4 et 5 (coût de leur météo), particules max, tas JS, nœuds DOM — en temps réel (horloge non simulée) | `artifacts/perf/<label>/report.md` + `.json` | `performance` |
| `npm run loot:report [-- <tirages> <graine>]` | par coffre : poids, % affiché (normalisé), % observé, écart en σ ; pitié (promotions, plus longue série) ; sortie 1 si \|z\| > 4 ou pitié > Rare | `artifacts/loot-report.md` | `loot-balance` |
| `npm run visual:stability -- --only a,b [--shots 10] [--args "--flag"]` | nombre de rendus distincts d'une scène figée (doit être 1) ; `--args` essaie des options Chromium | console ; échec si > 1 variante | diagnostic D4 |

`perf` mesure dans le Chromium de la session (WebGL logiciel) : comparer avant/après sur la même machine, machine au
repos (pas en parallèle d'une autre suite), jamais à un budget absolu. Référence du 15/12/2026 (label `studio`) :
image complète 127-147 ms en médiane, cadence rAF 0,5-0,6 i/s — le GPU logiciel domine tout ; l'envoi des calques 2D
vers WebGL synchronise CPU et GPU, d'où « CPU » ≈ « CPU+GPU ». Sans `gl.finish()`, les blocages GPU tombaient sur
quelques images au hasard (max ~7 s) et la médiane (12 ms) masquait le coût réel. `loot:report` utilise `vite-node` (fourni par
Vitest, aucune dépendance ajoutée).
