# Les Coffres de la Marée Morte (anciennement LOOT RUSH) — Architecture technique

> Propriétaires : `gameplay-dev` (client), `network-engineer` (réseau, Worker, D1). Décisions : `PROJECT_STATUS.md` §6.

## 1. Pile et dépendances

| Élément | Version | Rôle | Justification |
|---|---|---|---|
| TypeScript (strict, noUnusedLocals/Parameters) | ^5.9 | langage | sûreté de type |
| Vite | ^6.4 | dev server, build (base relative `./` pour GitHub Pages) | standard, rapide |
| Vitest | ^3.2 | tests unitaires (`tests/**/*.test.ts`, env node) | intégré à Vite |
| @playwright/test | **1.63.0 épinglé** | tests E2E et contrôle visuel | correspond aux navigateurs pré-installés (`/opt/pw-browsers`) |
| @types/node | ^22 | types des scripts | — |
| vite-node (transitive, via Vitest) | — | exécute les scripts TS (`scripts/loot-report.ts`) | déjà installé par Vitest : **aucune dépendance ajoutée** |

**Aucune dépendance d'exécution.** Toute nouvelle dépendance : justification ici (besoin, alternatives, taille,
licence, maintenance) et accord explicite. Interdit : `npm audit fix --force`, outils non fiables.

Assets : icônes game-icons.net (CC BY 3.0, crédités en jeu), textures de mur ambientCG (CC0, `public/textures/` ; le sol
est peint en code, `render/FloorTexture.ts`),
polices Cinzel / Spectral et **Pixelify Sans** (SIL OFL 1.1, `src/assets/fonts/`, sous-ensemble latin en WOFF2 de
12 Ko, texte de licence dans `public/licences/`, D26), audio procédural (sons d'interface au thème bois, parchemin et
doublons synthétisés, D26) et musiques de Marée Morte (D19).
Profil (lot 5) : `weekly` (défis de la semaine, D25), `codexSets` et `appearance` (`game/collection.ts`, D27),
`stats.identified` (identifications offertes, U20) ; chacun validé à la lecture, valeur invalide → valeur par défaut ;
`codexSets` rattrapé depuis le sac et l'équipement pour les sauvegardes d'avant le lot 5.

## 2. Arborescence

```
src/
  main.ts                 point d'entrée : boot, boucle, raccourcis, crochets de test (__test, dev uniquement)
  config/gameConfig.ts    TOUTES les tables d'équilibrage (raretés, coffres, monnaies, actes, forge, inventaire)
  core/                   rng (sfc32 + graines), math, easing, bus d'événements
  loot/                   RaritySystem (normalisation entière), LootEngine, itemData (bases/affixes), uniques
  game/                   Game (façade), state (profil + sérialisation), Save, Inventory, Equipment,
                          Upgrade, Progression, Chest, stats
  combat/                 CombatSim (simulation déterministe), DungeonRun (carte d'expédition), content (bestiaire)
  render/                 Renderer (Canvas 2D + boucle), Compositor (WebGL2 : lumières, bloom, ondes, normal maps),
                          HallScene, ChestRenderer/ChestAnimationController, ArenaRenderer, ActorArt (ennemis),
                          HeroArt (héros articulé), SkeletonArt (squelette anatomique + primitives d'os),
                          SkeletonArcher (archer squelette : arc, capuche, carquois, cycle de tir),
                          BruteArt (brute d'ossuaire : géant d'os liés au fer, massue-fémur),
                          NecroArt (nécromancien : robe, capuche, bâton à lanterne de côtes),
                          WardenArt (Gardien des Ossuaires : chevalier squelette en bronze, espadon),
                          CryptDecor (décor de crypte de l'arène : architecture pré-rendue, brume, lune, suie),
                          FloorTexture (dalles du sol peintes au démarrage : hauteur → normales + occlusion ;
                          en qualité basse, posées case par case en perspective par Renderer.prerenderRoom2D),
                          ParticleSystem, ItemIcons, sprites, shaders, Camera
  modes/                  DungeonMode (machine à états du donjon), dungeonUI (HUD de combat ; combat de boss : barre en
                          haut, annonces `callout` dans la barre à la place du nom), adventurePanels (panneau Donjons)
  ui/                     UI (HUD, navigation, bannières), panels, ItemCard, dom, *.css
  audio/AudioManager.ts   synthèse procédurale (Web Audio)
  net/                    (vide) — futur client réseau compétitif
tests/                    Vitest : rarity, loot (100 000 tirages), game, combat
e2e/                      Playwright : harness, smoke, visual, tools/ (capture, anim), __screenshots__/
scripts/visual.mjs        interface en ligne de commande des outils de capture
worker/                   (prévu) Cloudflare Worker + D1 — phase 5
.claude/                  studio : settings.json (hooks), hooks/, agents/, skills/
.github/workflows/        deploy.yml : vérification + build + publication GitHub Pages (D12)
docs/                     mémoire du projet (media/ : captures du README)
README.md                 présentation publique, commandes, crédits
```

### 2 bis. Code de Marée Morte (D13, D17 ; lot 0.2, 18/12/2026)

- `src/render/mm/` et `src/audio/mm/` : fichiers de Marée Morte (commit `72807c1`) **copiés tels quels**, sous
  leurs chemins d'origine (`client/render/…`, `client/…`, `shared/rng.js`) pour que leurs `import` marchent sans
  retouche. Liste et rôle : ART_DIRECTION §0.1. Seul fichier écrit pour le jeu : `src/render/mm/shared/data/items.js`
  (table vide). Jamais copiés : `peernet`, `roomnet`, `net` (D1), serveur, scripts.
- **Typage sans `allowJs`** : chaque copie a sa déclaration `*.d.ts` à côté (TypeScript la préfère au `.js`) ;
  `tsc` ne vérifie pas le JavaScript copié, Vite et Vitest le chargent tel quel. L'exception au TypeScript strict
  reste donc limitée à ces dossiers, sans option de compilation globale.
- Dessin : `src/render/pixel/pixel.ts` réexporte ce dont le jeu se sert et pose les images en pixels de l'appareil,
  à **échelle entière**, lissage coupé (`integerScale`, `blitPixel`, `drawCharFrame`). Le compositeur WebGL lit le
  canevas de scène à sa taille exacte : pas de flou ajouté.
- Son : `src/audio/mmBridge.ts` fait jouer `Composer` (musique générative) et `Sfx` (bruitages) de Marée Morte
  dans l'AudioContext du jeu, sur ses bus musique et effets (volumes et sourdine du jeu). `Sfx.init()` n'est pas
  appelé (il créerait un second AudioContext). Les copies appellent `Math.random` : chaque appel passe par
  `withRng`, qui leur prête le générateur propre à l'audio puis rend `Math.random` (leçon T3 ; test
  `tests/mmBridge.test.ts`).
- Scènes en pixels (lot 1) : `src/render/pixel/` — `PixelStage` (toile d'art 320×180 posée à échelle entière),
  `TitleScene` (écran titre vivant, sa propre boucle rAF, arrêtée à l'entrée), `CellarScene` (cave du hall : décor
  cuit une fois en trois variantes sombre / normale / éclairée, révélées par un masque de lumière à chaque image),
  `PixelChest` (coffre dessiné pixel par pixel dans un `Uint32Array` ; couvercle = profil tourné autour de la
  charnière puis projeté), `PixelPedestal` (socle de pierre, version assombrie mise en cache), `ChestCarousel`
  (trois socles, rotation en arc, coffres et socles mis en cache par pas d'échelle de 0,05). Unité commune : `vpp`
  (unités virtuelles par pixel d'art, ≈ 5 de 1280 à 1920 px de large) ; positions calées sur la grille d'art.
  Hasard : `mulberry32` / `hash2` uniquement (jamais `Math.random`, T3). Curseur : `src/ui/cursor.ts` (variables
  CSS `--cur`, `--cur-hand`, repli `auto` / `pointer` ; aucun test ne dépend du curseur).
- Sons enregistrés (D19) : `src/audio/SampleBank.ts`, fichiers servis depuis `public/audio/` ; rien n'est chargé
  au démarrage, un son pas encore prêt ou absent joue sa version synthétisée (`AudioManager.sample(fichier, opts,
  repli)`).

## 3. Correspondance avec les modules demandés (D8)

| Module demandé | Implémentation actuelle / prévue |
|---|---|
| GameManager | `game/Game.ts` (façade) + `main.ts` (boucle) |
| LootSystem / RaritySystem | `loot/LootEngine.ts`, `loot/RaritySystem.ts` |
| InventorySystem / EquipmentSystem / UpgradeSystem | `game/InventorySystem.ts`, `game/EquipmentSystem.ts`, `game/UpgradeSystem.ts` |
| ProgressionSystem / SaveSystem | `game/ProgressionSystem.ts`, `game/SaveSystem.ts` |
| CombatSystem | `combat/CombatSim.ts` |
| EnemySystem | `combat/content.ts` (définitions) + `render/ActorArt.ts` (apparence ; squelette : `render/SkeletonArt.ts` ; archer : `render/SkeletonArcher.ts` ; brute : `render/BruteArt.ts` ; nécromancien : `render/NecroArt.ts` ; Gardien des Ossuaires, boss de l'acte 1 : `render/WardenArt.ts` — tous réutilisent les primitives d'os de `SkeletonArt`). Attaque d'un boss au corps à corps : `ActorPose.move` (0 taille parable, 1 coup lourd, 2 zone — déduit du cast par `ArenaRenderer` : couloirs > 1 → zone, parable → taille, sinon coup lourd ; lu par le Gardien seul) choisit la pose d'armé et de frappe. Profondeur d'un boss : `BOSS_Z_LOOK` (Gardien à Z 5,25, défaut `BOSS_Z` 6,1) ; taille ≈ 1,56, tête sous la barre (D11). Cadre de composition de `paintFigure` : `BOX_LOOK` par look (Gardien ±96 × 154 unités, deux fois moins de pixels que `BOX_BOSS`). Pose d'un tir (`ActorPose`) : `draw` (traction jusqu'au lâcher), `loose` (vol du projectile, qui part `ENEMY_FLIGHT` = 0,28 s avant l'impact), `shots` (flèches de la salve), `face` (orientation vers la cible, lissée dans `ArenaRenderer`) ; les flèches partent de la pointe (`archerMuzzle`), les traits du nécromancien de sa paume levée (`necroPalm`). Noms d'attaque et consignes de canalisation : dessinés **après** les acteurs (`drawCastLabels`) ; un ennemi du second rang derrière un autre (même couloir) a ses étiquettes empilées au-dessus (`labelAnchor`, P3.3). Lumière (P2.5) : `ActorPose.rim` (contre-jour de lune, intensité et provenance latérale) → `paintFigure` compose la figure dans un tampon (bande = silhouette moins elle-même décalée à l'opposé de la lumière, ajoutée en `lighter` ; éclair de coup reçu dans le même tampon) ; coupé en qualité basse. Intégration à la lumière de la salle (P3.7), dans le même tampon et sous la même condition : dégradé sombre des pieds à `GROUND_H` (52 unités, mi-cuisse) et `ActorPose.warm` (`{ l, r }`, teinte des torches sur chaque flanc à l'écran, calculée par `ArenaRenderer.torchWarm` depuis `casters` : `TORCH_WARM_MAX`·i / (1 + d²/`TORCH_WARM_R`²)), appliqués en `source-atop` (pixels de la figure seulement). Ombres portées : `ArenaRenderer.casters` (`ShadowCaster`, torches renseignées par `HallScene`) → sprite d'ombre floue projeté au sol. Mort (P2.6) : `deathDuration(look)` (1,6 s pour les looks `skeleton`, `archer`, `brute` (P3.2), `caster` (P3.3) et `warden` (P3.4), 0,9 s sinon) ; `SkeletonArt.fallOf/fallTrunk/fallLimb/fallSkull` transforment le gréement en effondrement d'os (archer : `fallArcher`) ; `ArenaRenderer` émet la poussière d'atterrissage à 0,66 s |
| CharacterSystem | `game/stats.ts` + `render/HeroArt.ts` (héros articulé, apparence selon l'équipement). Animation (P2.6) : `CombatSim` expose dans la vue du héros `atkIn` (temps avant la prochaine attaque automatique ; vue seule, aucune règle changée) → `HeroPose.windup` (armé sur les 0,24 s qui précèdent) ; `swing` suit `swingPose` (tenue + retour) ; `down` → à genoux puis affaissé (`rigFor`) |
| DungeonSystem | `combat/DungeonRun.ts` + `modes/DungeonMode.ts` ; décor par zone : `HallScene.setDecor('crypt')` à l'acte 1 → `render/CryptDecor.ts`. Architecture en espace mur (Z = D) pré-rendue dans un canevas mis en cache (clé : taille, échelle, dpr ; densité ≤ 2), puis à chaque image : lueur des torches (additive), suie, rai de lune, brume en 3 couches (dérive déterministe), assombrissement de la salle. Les torches de l'arène suivent `CRYPT_TORCH` (pilastres X ± 2,82) |
| AnimationSystem / VFXSystem | `render/ChestAnimationController.ts`, `render/ParticleSystem.ts`, `render/Compositor.ts`. Impacts (P3.8) : `Renderer.hitStop(s)` (dt de simulation × 0,04 pendant s, sans raccourcir un ralenti plus long ; comme `slowMotion`, il ralentit **aussi la simulation** : réservé au PvE — en duel, un seul client ne doit pas ralentir la simulation, il faudra un arrêt purement visuel en phase 5) ; `Renderer.hurtVignette(a)` → uniforme `uHurt` du post-traitement (bords de l'écran seulement ; dégradé radial dans le repli 2D) ; `ArenaRenderer` : `HITSTOP` 0,06 s / `HITSTOP_BIG` 0,09 s (coups du héros local), `BONY` (looks qui projettent des éclats d'os `PKind.Shard` arrêtés au sol par `floor`), `TEXT_STACK_AGE` (pile des textes flottants au même endroit) ; éclair d'un ennemi touché : `FLASH_MAX` × min(1, hurt/`HURT_FULL`)³ dans `ActorArt` |
| AudioManager | `audio/AudioManager.ts` |
| UIManager | `ui/UI.ts`, `ui/panels.ts` |
| NetworkManager, MultiplayerManager, PvPManager, MatchmakingManager, LeaderboardManager, PlayerProfileManager | **à créer** dans `src/net/` (client) et `worker/` (serveur), phase 5 |

## 4. Flux principaux

- **Boucle** : `Renderer` (rAF, pas fixe 1/60 s) → `onUpdate(dt)` (main) → modes / scènes → Canvas 2D → `Compositor`
  WebGL2 (éclairage, bloom). Mode test `?manual` : pas de boucle temps réel, le temps avance par `renderer.advance(s)`.
- **Coffre** : `Game.open(chestId)` tire et applique immédiatement au profil (sauvegarde sûre même si l'onglet se ferme)
  → animation en 10 temps → `commitOpen()` émet `opened` → révélation / UI.
- **Combat** : `CombatSim.step()` à 1/30 s, entrées horodatées, aucune dépendance au rendu ; `ArenaRenderer` lit une vue.
- **Sauvegarde** : enveloppe `{v, t, sum, data}` (version + somme de contrôle) dans localStorage
  (`lootrush.save` + 2 copies de secours tournantes `.bak1/.bak2`) ; une principale endommagée est conservée
  en `.corrupt` et la copie de secours restaurée ; refus d'une sauvegarde d'une version future.

## 5. Réseau compétitif (cible phase 5 — D1, D3)

```
Client A ──WebRTC DataChannel (entrées de duel, 30 Hz)── Client B
   │  HTTPS (fetch)                                   │
   └──────────► Cloudflare Worker (API + signalisation) ◄──┘
                   │ D1 : players, profiles, matches, ratings, seasons
```
- Signalisation (offre/réponse/ICE) via le Worker ; STUN public, TURN facultatif (coût — décision à prendre).
- Identité : jeton de session émis par le Worker (signé côté serveur) ; **aucun secret dans le frontend**.
- Résultat : chaque client envoie son journal d'entrées signé par le jeton ; le Worker rejoue `CombatSim`
  (code partagé, graine fixée par le serveur) ; désaccord → match annulé ; seul le Worker écrit MMR et rangs.
- Limitation de débit, validation de schéma de toutes les entrées, requêtes D1 paramétrées.
- GitHub n'héberge que le client statique (Pages) ; aucune donnée de joueur dans le dépôt.
- Client statique (D12) : `.github/workflows/deploy.yml` — à chaque push sur la branche de travail (branche par
  défaut du dépôt) ou à la demande : `npm ci`, `npm run check`, `npm run build`, puis publication de `dist/` sur
  GitHub Pages (`actions/upload-pages-artifact`, `actions/deploy-pages`). Le workflow n'utilise aucun secret : seul le
  jeton éphémère de GitHub, limité à `contents: read`, `pages: write`, `id-token: write`. Échec des tests = rien
  n'est publié. Les tests Playwright restent locaux (release-check), pas dans le workflow (durée, GPU logiciel).
- Déploiement : `wrangler` sur la machine du propriétaire (compte Cloudflare, secrets via `wrangler secret`) —
  intervention manuelle, le réseau de la session n'atteint pas l'API Cloudflare.

## 6. Performance (détail : skill `performance`)

Budget : 60 i/s sur ordinateur portable à GPU intégré (cible ordinateur uniquement, D10), ≤ 16,6 ms par image dont ≤ 4 ms de logique ; particules plafonnées ;
pas d'allocation par image dans les boucles chaudes ; textures ≤ 2048 px ; bundle initial surveillé (`vite build`).

## 7. Outillage du studio

- `.claude/settings.json` : hooks (voir TESTING_GUIDE §6). Scripts Node sans dépendance dans `.claude/hooks/`.
- `.claude/agents/*.md` : 7 sous-agents ; `.claude/skills/*/SKILL.md` : 6 procédures.
- `e2e/harness.ts` : démarrage déterministe, scènes nommées, avance du temps synchronisée (moteur + animations DOM).
- `e2e/tools/` : capture, anim, perf, ui-audit, stability — lancés par `scripts/visual.mjs` (Node, sans dépendance).
- Interface (P3.9) : `UI.openPanel` rend `inert` tous les enfants de `#ui` sauf la fenêtre, `closePanel` les rend ; `UI.setMode('dungeon')` efface les bannières du hall encore affichées ; centre du losange de navigation `NAV_GEM_CX` (cible d'absorption du butin, pulsation du Sac), lié à `.nav-btn::before` dans `styles.css`.
- `scripts/loot-report.ts` : rapport de taux (vite-node). Sorties de tous les outils : `artifacts/` (ignoré par git).
- Les crochets `__test`, `?manual` et `?force=` ne sont actifs qu'en développement (`import.meta.env.DEV`) ;
  `?autostart` est actif partout : il équivaut à cliquer « Commencer / Continuer » sur l'écran titre.
