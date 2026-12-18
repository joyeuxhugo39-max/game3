# Les Coffres de la Marée Morte (anciennement LOOT RUSH) — état du projet

> Mis à jour à chaque fin d'étape. La section **Journal des décisions** fait foi en cas de contradiction.
> Dernière mise à jour : 16/12/2026 — phase 2 validée (étapes 1 à 7) ; phase 3 en cours : héros (P3.1), Brute d’ossuaire (P3.2), Nécromancien (P3.3), Gardien des Ossuaires (P3.4) validés — bestiaire de l'acte 1 complet ; boucle du carquois (P3.5) ; dalles usées du sol (P3.6) ; personnages dans la lumière de la salle (P3.7) ; FX de combat (P3.8) ; interface (P3.9) ; FX de loot (P3.10) ; D10 (pas de version mobile) ; **première mise en ligne** (GitHub Pages, D12 ; release-check §« Mise en ligne ») ; D13 : méthode allégée de la refonte au style de Marée Morte (à partir du 18/12).

## 1. Où en est-on ?

| Phase (MASTER DEVELOPMENT PROMPT) | État |
|---|---|
| 0. Studio : agents, skills, hooks, contrôle visuel, mémoire | **validé** (rapport §7) |
| 1. Audit complet + plan | **fait** (ce document, §2 à §4) |
| 2. Scène de référence parfaite (héros, 2 ennemis, 1er donjon, lumière, UI, animations) | **étapes 1 à 7 validées** (héros, squelette guerrier, archer, crypte, lumière, animations, UI de combat) ; critère « 60 i/s » en attente d'une mesure sur GPU réel (P1) |
| 3. Polissage dans l'ordre : héros → animations héros → 1er ennemi → ses animations → environnement → lumière → FX de combat → UI → FX de loot → cohérence | **en cours** : P3.1 héros, P3.2 Brute d’ossuaire, P3.3 Nécromancien, P3.4 Gardien des Ossuaires validés, P3.5 boucle du carquois (A7) corrigée, P3.6 dalles du sol (A8), P3.7 lumière des personnages, P3.8 FX de combat, P3.9 interface, P3.10 FX de loot validées ; suite : cohérence |
| 4. Gameplay (5 zones, ≥ 15 types d'ennemis, équilibrage) | à faire |
| 5. Multijoueur compétitif (profils, comparateur, duels 1v1, classement, saisons) | à faire |
| 6. Validation finale (release-check) | à faire ; **release-check passé pour la première mise en ligne publique** (16/12/2026, D12) — à refaire en fin de projet |

Répartition d'effort visée : 35 % art · 25 % animations/VFX · 15 % gameplay/loot · 10 % UI · 10 % multijoueur · 5 % optimisation.

## 2. Audit du jeu existant (commit 5942d97)

**Ce qui fonctionne (testé)**
- Boucle coffre : 6 coffres, ouverture en 10 temps, révélation par rareté (6 raretés), sac, équipement, puissance.
- Loot : `LootEngine` (bases, affixes, 25 uniques, 12 catégories), taux normalisés en arithmétique entière,
  Protection du Destin (Rare après 40 coffres éligibles sans Rare+, jamais Légendaire/Mythique) — tests 100 000 tirages.
- Forge (amélioration, recyclage, purification), progression (niveau 60, ilvl 75), codex, exploits, sauvegarde
  versionnée avec somme de contrôle (localStorage).
- Combat : `CombatSim` déterministe (sfc32, pas 1/30 s), 3 couloirs, télégraphes, élites (4 modificateurs),
  4 actes × 5 étages, 4 boss à phases ; arène rendue, HUD de combat, carte d'expédition.
- Audio 100 % procédural (aucun fichier téléchargé).
- 58 tests Vitest ; 8 parcours Playwright ; 12 scènes de régression visuelle.

**Défauts connus (à traiter dans l'ordre des phases — ne pas corriger hors phase)**

| # | Défaut | Phase | Source |
|---|---|---|---|
| A1 | ~~Squelettes « en bâtons » : pas de crâne détaillé, cage thoracique, vertèbres, bassin, articulations~~ **corrigé en P2.2** (`SkeletonArt.ts`) | 2 | captures donjon |
| A6 | Goule et Noyé réutilisent le squelette guerrier (teinte seule) : griffes, chairs, algues et coquillages à ajouter (cf. A3/G2). ~~Mort = enfoncement dans le sol~~ **corrigé en P2.6** : effondrement des os pour tous les looks `skeleton` et `archer` | 3-4 | `npm run visual:sheet -- --subject skeleton` |
| A2 | ~~Héros = grande silhouette sombre encapuchonnée, peu lisible ; arme petite~~ **corrigé en P2.1** (`HeroArt.ts`) ; reste A5 | 2-3 | captures donjon |
| A5 | ~~Héros, finitions : jambes tubulaires, mains en boules, casque/capuche sombre peu détaillé, contre-jour discret~~ **corrigé en P3.1** (cuisses et mollets galbés, poings vus de dos, casques rivetés avec camail et reflets, capuchon plissé avec pèlerine ; contre-jour jugé suffisant, inchangé). Reste mineur : manches encore tubulaires | 3 | `artifacts/sheet/p3-avant.png` → `p3-a.png` |
| N1 | ~~Frappe du héros sans anticipation~~ **corrigé en P2.6** : armé sur 0,24 s piloté par `atkIn` (vue du combat), retour en douceur. Reste : la mort du héros est une pose à genoux, sans chute au sol (suffisant pour la phase 2 ; à revoir avec les duels, phase 5) | 5 | `npm run visual:anim -- --scene combat --fps 30` |
| U6 | ~~La barre de vie du héros passe sur ses bottes ; la surbrillance du couloir actif est trop lumineuse~~ **corrigé en P2.7** (barre à gauche des boutons ; couloir menacé à 0,08-0,25 d'opacité) | 2 | `dungeon-combat` |
| U7 | ~~Étiquette d'attaque collée au nom de l'ennemi ; bannière « COMBAT / ÉTAGE » sur l'ennemi central~~ **corrigé en P2.7** (étiquette 31 px au-dessus de la tête ; bannière dans la bande du haut) | 2 | `npm run visual:anim -- --scene combat` |
| A3 | 16 ennemis partagent 5 silhouettes (`skeleton`, `archer`, `brute`, `caster`, `shade`) : l'acte change surtout la teinte. L'archer squelette a sa silhouette propre depuis P2.3, mais Épineux, Arbalétrier noyé et Œil errant réutilisent encore le look `archer` (teinte seule) | 3-4 | `combat/content.ts` |
| A7 | ~~Capuche de l'archer anthracite sur mur sombre~~ **corrigé en P2.5** (contre-jour de lune). ~~Reste : boucle de la sangle du carquois, petit carré brun sur le sternum~~ **corrigé en P3.5** (`drawStrap` : boucle de fer orientée le long de la sangle, cadre plus large qu'elle, ardillon, sangle repliée, trous — aussi sur les sangles du guerrier et de la brute) | 3 | `artifacts/captures/revue-archer/` |
| A9 | ~~Boss de l'acte 1 (Gardien des Ossuaires, look `warden`) : formes géométriques (cape en trapèze, côtes en arcs, tête en écu) très en dessous du squelette P2.2 ; trop grand : la tête sort du cadre et passe sous la barre du gardien~~ **corrigé en P3.4** (`WardenArt.ts` : chevalier squelette en bronze patiné, primitives de `SkeletonArt` ; taille 2,1 → 1,56 ≈ 1,75 m, rapproché à Z 5,25 ; barre du boss remontée dans la bande du haut — couronne sous le nom d'attaque en 1280×720) | 3 | `dungeon-boss` |
| A10 | Ennemis de l'acte 1 hors squelette et archer : ~~Brute d’ossuaire (look `brute` : masse en goutte, bras en traits, massue en ellipse)~~ **corrigée en P3.2** (`BruteArt.ts` ; les brutes des actes 2-4 en héritent, teinte seule — cf. A3) ; ~~Nécromancien (`caster` : cône)~~ **corrigé en P3.3** (`NecroArt.ts` ; druidesse, prêtre et Voix du Néant en héritent, teinte seule — cf. A3) ; bestiaire de l'acte 1 complet (reste son boss, A9). Le Rejeton (`shade` : ombre floue) figurait ici par erreur : c'est un ennemi de l'**acte 4** (et l'invocation du Rappel des morts en acte 4) — reporté en phase 4 avec A3 | 3 | `artifacts/sheet/p3-ennemis.png` |
| A11 | Boss des actes 2-4 (Mère-Ronce, Roi Noyé, Vel’Zhar) : formes anciennes, taille 2,2 à Z 6,1 — le réglage de l'ancien Gardien, dont la tête sortait du cadre : même défaut **probable, non vérifié** (la séquence `--scene boss --act 2` a bloqué dans sa mise en place, avant la première image ; outil à corriger). À refaire comme le Gardien (taille ≈ 1,6, Z propre `BOSS_Z_LOOK`) | 4 | à capturer |
| A4 | ~~Arène : sol et murs génériques ; pas encore de crypte gothique (colonnes, arches, tombeaux)~~ **corrigé en P2.4** pour l'acte 1 (`CryptDecor.ts`) ; les actes 2 à 4 gardent le mur générique (G1, phase 4) | 2 | captures |
| A8 | ~~Sol de l'arène : pavés moussus génériques (texture ambientCG), pas les « dalles usées » d'ART_DIRECTION §5 ; la mousse verte sort de la palette. Aucune dalle CC0 convenable trouvée (PavingStones131 : même pavé moussu) — dalles à peindre ou texture à retoucher~~ **corrigé en P3.6** (`FloorTexture.ts` : dalles peintes en code au démarrage, carte de hauteur → normales et occlusion ; textures de sol ambientCG retirées) | 3 | `artifacts/captures/a8-avant/` → `a8-v2/` |
| U1 | ~~Carte de conseil du tutoriel masque le héros~~ **corrigé en P2.7** (colonne de droite, sous les ressources ; notifications en haut à gauche pendant un combat) | 2 | `npm run visual:anim -- --scene combat --tips` |
| U2 | ~~Pastille « PAREZ » sur l'ennemi central~~ **corrigé en P2.7** (à côté du héros, dans son couloir, contour sombre) | 2 | `dungeon-combat` |
| U3 | ~~Contraste insuffisant (texte en `--ink-faint`, 3,48:1) : `.faint`, `.pity-line`, `.nl`, `.cur-float`~~ **corrigé en P3.9** : `--ink-faint` = #8a8072 (≥ 4,5:1 sur tous les fonds de panneau) ; `.cur-float` est un fondu de 1,3 s que l'audit mesurait en plein fondu : mesuré à son pic, il passe | 3 (UI) | `npm run ui:audit` |
| U4 | ~~Texte trop petit : libellés de la navigation du hall 8 px ; HUD et objectifs 10-11 px~~ **corrigé en P3.9** : navigation 12 px (libellés hors des losanges), étiquettes 9 → 11 px, en-têtes 10 → 11 px, petits boutons 11 → 12 px ; restent en 11 px des libellés secondaires (compteurs, en-têtes de tableau, XP), avertissements justifiés (ART_DIRECTION §6) | 3 (UI) | `npm run ui:audit` (hall) |
| U5 | ~~Cibles : lien « Probabilités » 64×19 px ; bouton « Réclamer » recouvre la croix de fermeture~~ **corrigé en P3.9** : lien à 24 px de haut ; l'interface derrière une fenêtre est désormais `inert` (le clavier y entrait), le « Réclamer » recouvert n'est plus atteignable | 3 (UI) | `npm run ui:audit` (panel-forge) |
| U8 | ~~Hall : la plaque du joueur recouvre la pointe du losange « Sac »~~ **corrigé en P3.9** (rail compact : 7 × 56 px, commence à 146 px en 1280×720) | 3 (UI) | `hall` |
| U9 | ~~Deux ennemis dans un même couloir (rangs 1 et 2) : noms, barres et noms d'attaque superposés~~ **corrigé en P3.3** (`labelAnchor` : les étiquettes de l'ennemi de derrière s'empilent au-dessus de celles de l'ennemi de devant) | 3 (UI) | `dungeon-act1` |
| U10 | ~~Nom d'attaque dessiné avant les acteurs : la lanterne du nécromancien (et la massue levée de la brute) le masquaient~~ **corrigé en P3.3** (`drawCastLabels`, après les acteurs et les barres) | 3 (UI) | `dungeon-act1` |
| U11 | ~~Barre du boss en 1280×720 : nom et titre sur deux lignes chacun, nom d'attaque poussé sur la couronne du boss~~ **corrigé en P3.4** (une ligne ; titre masqué sous 1440 px de large, l'intro du boss l'annonce déjà) | 3 (UI) | `dungeon-boss` (1280) |
| U12 | ~~Annonces de phase du boss (« Le Gardien appelle ses serviteurs ! ») écrites en travers du boss (pile d'annonces à 170 px)~~ **corrigé en P3.4** (pendant un combat de boss, l'annonce prend la place du nom dans la barre, le temps de sa lecture) | 3 (UI) | `artifacts/anim/p34-phase-b/` |
| U13 | ~~« PARFAIT » (parade parfaite) naît au point de choc, qui tombe en perspective sur l'ennemi d'en face : le mot couvre sa tête et la ligne de narration (« Vos forces grandissent. »)~~ **corrigé en P3.9** (à droite du casque du héros, `PERFECT_TEXT_DX`) | 3 (UI) | `artifacts/floor/p38-parry-apres.png` |
| U14 | ~~Révélation en 1280×720 : carte d'objet plus haute que l'espace (500 px), « Équiper / Vendre » sous le pli d'une carte qui défile ; titre de rareté coupé par la carte ; annonces « Niveau » / « Nouveau » posées sur l'objet révélé~~ **corrigé en P3.10** (corps qui défile + pied fixe, hauteur réelle ; intertitres dans la bande du haut) | 3 (UI) | `artifacts/floor/p310-cards2.png`, `p310-banners2.png` |
| U15 | Boutons d'action désactivés des cartes d'objet (« Équiper » quand le niveau requis manque) : seulement la classe `disabled` (grisé, clic ignoré), ni attribut `disabled` ni `aria-disabled` — un lecteur d'écran les annonce actifs. Ajouter `aria-disabled="true"` dans `ui/ItemCard.ts` | 3 (UI) | parcours de mise en ligne, `artifacts/release-preview/` |
| U16 | Libellé anglais « Endgame » dans le panneau Donjons (palier de l'acte 4 : « Acte 4 · Endgame ») → « Ultime » ou « Fin de partie » | 3 (UI) | `artifacts/ui-audit/release/panel-dungeon.json` |
| U17 | HUD et panneaux encore au style sombre doré, en décalage avec la cave en pixels (prévu : bois et parchemin, lot 5) | 3 (UI) | `artifacts/captures/lot1-1600/hall.png` |
| U19 | ~~Textes hérités du thème précédent sur certaines armes à feu (ex. Espingole du Crépuscule infini : « Vos flèches rebondissent »)~~ corrigé au lot 3.3 (textes des pouvoirs réécrits, « ricochent ») | 3 (texte) | `e2e/__screenshots__/linux/panel-inventory.png` |
| U20 | Début de partie : un premier objet Épique+ peut rester scellé faute de doublons (65–100) ; à revoir avec l'économie du lot 5 | 3 (équilibre) | `artifacts/captures/lot2-1280/r6.png` |
| U21 | Combat : la notation des coups multiples « 38 (×2) » au-dessus des ennemis se lit mal ; préférer « 2 × 19 » | 2 (texte) | `artifacts/captures/lot3-1600/dungeon-combat.png` |
| U22 | Combat : avec Pas du vent, le bouton Garde est grisé à 0 PA alors qu'elle serait gratuite (le tour se termine seul à 0 PA) | 2 (cas rare) | `src/modes/dungeonUI.ts` (calcul `can`) |
| U23 | Combat en pixel art : avec deux ennemis voisins, le nom de l'un touche la pastille d'intention de l'autre (lisible, mais serré) ; le héros fait 112 px de haut en 1280×720 | 4 (combat) | `e2e/__screenshots__/linux/dungeon-combat.png` |
| U24 | Marais : décor sombre et plat derrière les combattants ; la Mimique (coffre) est petite à côté des autres ennemis | 4 (combat) | `artifacts/captures/lot4-1600/planche.png` |
| U18 | Coffres verrouillés absents du carrousel (socle nu) : un aperçu grisé « à débloquer » motiverait davantage | 3 (UI) | `artifacts/anim/carousel/sheet.png` |
| N2 | L'arrêt sur image (`hitStop`, P3.8) et le ralenti de la parade parfaite (`slowMotion`) ralentissent la **simulation** : juste en solo, impossible en duel (un client ne ralentit pas une simulation partagée) → arrêt purement visuel à prévoir | 5 | TECHNICAL_ARCHITECTURE (VFX) |
| G1 | 4 actes aux noms différents des 5 zones demandées | 4 | voir D2 |
| G2 | 16 types d'ennemis + 4 boss, mais silhouettes insuffisamment distinctes (cf. A3) ; cible ≥ 15 types **visuellement** distincts | 4 | spec |
| M1 | Restes du mode coopératif : ~~onglet « Co-op » (`ui/UI.ts`), panneau « Coopération » (`modes/adventurePanels.ts`), déblocage, objectif `coop1` et exploit « Fraternité d’armes » (`game/ProgressionSystem.ts`), lien d'invitation `#room=` (`main.ts`), méta-description de `index.html`~~ **retirés de l'interface le 16/12/2026** (mise en ligne) ; restes internes, invisibles du joueur : `ItemSource 'coop'`, `stats.coopRuns`, paramètre `coop` de `Game.endRun`/`bossDefeated`, relève en coopération (`combat/CombatSim.ts`), commentaires de `dungeonUI` | 5 | D1 |
| P1 | Performance sur GPU réel **non mesurée** : la session n'a qu'un GPU logiciel (image complète ~130 ms, référence `npm run perf --label studio`). À mesurer sur la machine du propriétaire avant publication. Coût CPU d'un dessin (GPU logiciel, `visual:sheet`) : héros 2,08 ms (composition en tampons : contour + contre-jour), squelette 0,39 ms, archer 0,47 ms sans contre-jour ; **3,3 ms et 4,3 ms avec le contre-jour de lune (P2.5)**, composé en tampons comme le héros (image complète de combat inchangée dans le bruit : 131,6 ms). Héros et contre-jour des ennemis sont les premiers candidats à optimiser si le GPU réel le demande ; le contre-jour est déjà coupé en qualité basse | 6 | `npm run perf`, `npm run visual:sheet` |
| T2 | ~~Test unitaire instable : 1 échec isolé (1/58) le 15/12 à 12:57, non reproduit ; nom perdu~~ **corrigé en P3.3** : reproduit le 15/12 à 22:42 — `Sauvegarde › détecte la corruption…` remplaçait la **première** occurrence de « 456 » dans la sauvegarde ; quand l'horodatage de l'enveloppe (hors somme de contrôle) en contenait une, la corruption manquait l'or et la sauvegarde principale restait valide. Le test corrompt désormais l'or dans les données et vérifie que la corruption a eu lieu. Le code de sauvegarde n'est pas en cause | 2 | vitest |
| T3 | ~~`test:visual` : `reveal-mythic` différent (41 386 px, étincelles et balancement de l'objet) pendant un build et un rapport de loot lancés en parallèle ; identique au calme~~ **corrigé à la mise en ligne** : l'audio puisait dans `Math.random` (générateur à graine partagé avec les particules en test) alors que son limiteur de répétition suit l'horloge réelle de l'AudioContext ; il a son propre générateur (`sndRng`). Preuve : 12/12 identiques sous charge des 4 cœurs | 6 | TESTING_GUIDE §D4 |
| R1 | ~~Publication en attente (GitHub Pages non activé)~~ **Résolu le 17/12/2026** : le propriétaire a activé Pages (source GitHub Actions) ; run 49773616807 (commit `1936c10`) : build ✓, deploy ✓. Vérifié depuis la session : https://joyeuxhugo39-max.github.io/game3/ répond 200, ressources `./assets/*.js` et `*.css` 200, `?autostart` mène à la salle des coffres, 0 erreur console / page / requête (Chromium, 1280×720). |
| T4 | Workflow : avertissement GitHub « Node.js 20 is deprecated » pour `actions/checkout@v4`, `actions/setup-node@v4`, `actions/configure-pages@v5` (exécutées de force sous Node 24, sans échec). Passer aux versions majeures suivantes une fois leur existence vérifiée | 6 | annotations du run 49755670453 |
| T1 | `npm audit` signale des avis sur des dépendances de dev ; ne pas forcer de mise à jour majeure (à revoir en phase 6) | 6 | audit |

## 3. Plan détaillé de la prochaine phase (Phase 2 — scène de référence)

Objectif : **une** scène de combat (Catacombes, 1er étage) au niveau de qualité final, qui servira d'étalon.
1. ~~Héros : silhouette lisible, matériaux (cuir, métal bronze, tissu), arme à l'échelle, contour de lecture.~~
   **Validé le 15/12/2026** (revue ci-dessous) : `src/render/HeroArt.ts`, planche `npm run visual:sheet`.
2. ~~Squelette guerrier : anatomie complète (cf. ART_DIRECTION §4), os avec volume et ombrage, patine.~~
   **Validé le 15/12/2026** (revue ci-dessous) : `src/render/SkeletonArt.ts`, planche `npm run visual:sheet -- --subject skeleton`.
3. ~~Second ennemi : archer squelette **ou** nécromancien, silhouette différente du premier.~~
   **Validé le 15/12/2026** (revue ci-dessous) : `src/render/SkeletonArcher.ts`, planche `npm run visual:sheet -- --subject archer`.
4. ~~Décor : crypte gothique — colonnes, arches, tombeaux, dalles usées, brume au sol, torches.~~
   **Validé le 15/12/2026** (revue ci-dessous) : `src/render/CryptDecor.ts` ; dalles reportées (A8).
5. ~~Lumière : torches chaudes + clair de lune froid, ombres de contact, halo des télégraphes.~~
   **Validé le 15/12/2026** (revue ci-dessous) : contre-jour (`ActorArt.paintFigure`), ombres (`ArenaRenderer.drawCastShadows`).
6. ~~Animations principales : attente, marche latérale, attaque, parade, esquive, touché, mort (héros + 2 ennemis).~~
   **Validé le 15/12/2026** (revue ci-dessous) : armé du héros (`HeroPose.windup`), effondrement des squelettes (`SkeletonArt.fallOf`).
7. ~~UI de combat retouchée (U1, U2).~~
   **Validé le 15/12/2026** (revue ci-dessous) : U1, U2, U6, U7 et le HUD de combat de U3/U4 corrigés.
Critères de sortie : captures 1600×900 et 1280×720 validées par `art-director` et `critic` (pas de mobile, D10), séquences d'animation
inspectées image par image, 60 i/s tenus (skill `performance`), tests verts, références visuelles mises à jour.

### Revue P2.1 — héros — 15/12/2026 (skill `game-review`)

Preuves produites pendant la revue : `npm run check` 58/58 ; `npm run test:smoke` 8/8 ; `npm run test:visual` 12/12 à
0 pixel (références `dungeon-combat`, `dungeon-boss`, `dungeon-map` régénérées après inspection : écarts limités à la
zone du héros) ; planches `artifacts/sheet/hero-v1…v5.png` ; captures `artifacts/captures/revue/` (1600×900) et
`revue-1280/` (1280×720) ; séquences `artifacts/anim/revue/` et `revue2/` (30 i/s, parade) ; `npm run perf --label p2-heros`
contre `studio` : p95 combat 176,5 ms (+5 %), boss 163,0 ms (+1 %), médianes en baisse (GPU logiciel, cf. P1).

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | silhouettes distinctes pour les 8 tenues (ligne 3 de la planche) ; parade lisible (bouclier dégagé à gauche de la tête) ; contour sombre + contre-jour chaud ; barre de vie sur les bottes (U6) |
| Direction artistique | 8 | bronze, acier, cuir, laine, robe violette ; rareté limitée aux incrustations et halos ; métaux d'uniques patinés ; avant : capuche sombre et icônes collées (`captures/p2-avant/`) |
| Animation (périmètre partiel) | 7 | traînée continue sur l'arc réel de la lame, qui s'éteint au retour ; parade levée en ~0,1 s ; cape et respiration ; pas d'anticipation (N1, étape 6) |
| Robustesse technique | 9 | tests verts, rendu déterministe (2 passes à 0 pixel), coût dans la tolérance de 10 % |
| Cohérence documentaire | 8 | ART_DIRECTION §4, TESTING_GUIDE (planche, `--keys`), ce document |
| Règles du projet | 10 | aucun changement de règle ; aucun secret ; aucun asset tiers |

Verdict : **VALIDÉ** pour le périmètre de l'étape 1 (apparence du héros). Reportés : A5 (phase 3), N1 (étape 6), U6 (étape 7).

### Revue P2.2 — squelette guerrier — 15/12/2026 (skill `game-review`)

Preuves : `npm run check` 58/58 ; `npm run test:smoke` 8/8 ; `npm run test:visual` 12/12 à 0 pixel (référence
`dungeon-combat` régénérée : écarts limités aux deux squelettes, x 372-482 et 580-699) ; planches
`artifacts/sheet/skel-avant.png` → `skel-v1…v4.png` ; capture `artifacts/captures/p2-squelette/` ; séquence
`artifacts/anim/skel-combat/` (armé → frappe → retour, images 48-58) ; `npm run perf --label p2-squelette` : p95 combat
183,9 ms contre 176,5 (+4 %), médiane 126,7 contre 132,9 ms ; coût d'un dessin 0,39 ms.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | silhouette propre même en aplat (jours de la cage, bassin, os doubles) ; l'armé se lit sur la pose avant le halo ; crâne ≈ 22 px en 1600×900, orbites et yeux lisibles ; étiquette « COUP » sous le halo (U7) |
| Direction artistique | 8 | ivoire patiné, ombres brun-gris, jambes plus sombres ; fer rouillé, pagne, lame ébréchée ; fissure, dent perdue, côte cassée ; liste d'ART_DIRECTION §4 couverte |
| Animation (périmètre partiel) | 7 | armé en enroulement (buste, épaule, mâchoire), frappe en diagonale, tics de mort-vivant ; mort encore en enfoncement (A6, étape 6) |
| Robustesse technique | 9 | tests verts, rendu déterministe, coût dans la tolérance |
| Cohérence documentaire | 8 | ART_DIRECTION §4, TESTING_GUIDE, TECHNICAL_ARCHITECTURE §3, ce document |
| Règles du projet | 10 | aucun asset tiers, aucune règle de jeu modifiée |

Verdict : **VALIDÉ** pour le périmètre de l'étape 2. Reportés : A6 (phases 3-4 et étape 6), U7 (étape 7).

### Revue P2.3 — archer squelette — 15/12/2026 (skill `game-review`)

Preuves : `npm run check` 58/58 ; `npm run test:smoke` 8/8 ; `npm run test:visual` 11/12 puis référence
`dungeon-combat` régénérée (écart limité à l'archer : x 785-856, y 173-342 en 1280×720), 12/12 ; planches
`artifacts/sheet/archer-v1.png`, `archer-v1-big.png`, `archer-v2.png` ; captures `artifacts/captures/revue-archer/`
(1600×900) et `revue-archer-1280/` ; séquences `artifacts/anim/archer-tir/`, `archer-tir2/` puis `archer-tir3/` (12 i/s, tir
complet images 33-49 ; descente de l'arc en 3 images après l'impact) ; `npm run perf --label p2-archer` puis `p2-archer-b` : combat médiane 133,7 à 144,1 ms contre 126,7, p95
166,9 à 168,5 contre 183,9 (bruit du GPU logiciel, cf. P1) ; boss 126,1 ms contre 130,0 ; coût d'un dessin 0,47 ms.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | en aplat, l'archer ne se confond pas avec le guerrier (arc, capuche pointue, empennages au-dessus de l'épaule) ; la traction se lit sur la pose, puis la pointe s'allume ; la flèche part de la pointe de l'arc, synchronisée avec le projectile ; capuche sombre sur mur sombre (A7) |
| Direction artistique | 8 | anthracite, bronze, rouge sombre, ivoire, accent bleu froid ; bois, os, cuir, fer distincts ; anatomie du guerrier conservée (pèlerine ouverte en V, cage et bassin visibles) ; boucle de sangle peu élégante (A7) |
| Animation (périmètre partiel) | 8 | carquois → encoche (2 images) → traction (3) → tenue (4, menace maximale) → lâcher, corde qui vibre, suite du geste, arc qui redescend ; demi-tour en écrasement de 0,2 s ; jambes raides au repos (étape 6) |
| Robustesse technique | 9 | tests verts, rendu déterministe, coût dans le bruit ; champs de pose optionnels (aucun autre ennemi touché) |
| Cohérence documentaire | 8 | ART_DIRECTION §4, TESTING_GUIDE, TECHNICAL_ARCHITECTURE §3, CLAUDE.md, ce document |
| Règles du projet | 10 | aucun asset tiers, aucune règle de jeu modifiée (timing des projectiles inchangé : 0,28 s) |

Verdict : **VALIDÉ** pour le périmètre de l'étape 3. Reportés : A7 (étape 5), A3 (phases 3-4), U7 (étape 7).

### Revue P2.4 — décor de crypte — 15/12/2026 (skill `game-review`)

Preuves : `npm run check` 58/58 ; `npm run test:smoke` 8/8 ; `npm run test:visual` 9/12 (seules `dungeon-map`,
`dungeon-combat`, `dungeon-boss` changent, scènes du hall identiques au pixel) puis références régénérées et
revérifiées 3/3 (rendu déterministe : brume et lune suivent l'horloge figée) ; captures `artifacts/captures/p2-crypte-a/`
(v1, rejetée), `p2-crypte-b/`, `p2-crypte-c/` à `p2-crypte-e/` (1600×900, suie), `p2-crypte-1280/` ;
`npm run perf --label p2-crypte` : combat médiane 133,0 ms (p95 181,8) contre 133,7 (166,9), boss 121,8 contre
126,1 — dans le bruit du GPU logiciel (P1) : l'architecture est pré-rendue une fois par taille d'écran.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | chaque ennemi se détache sur une baie noire ; couloir central dégagé (escalier dans l'ombre) ; torches visibles en 1280×720 ; capuche de l'archer encore sombre sur sombre (A7, étape 5) |
| Direction artistique | 8 | arcade ogivale (claveaux, clé, intrados), piliers fasciculés, pilastres à suie, enfeus à sarcophage et gisant, ossuaires atténués, toiles ; brume et rai de lune froid contre torches chaudes ; sol encore générique (A8) |
| Robustesse technique | 9 | tests verts, rendu déterministe, coût stable ; cache invalidé au redimensionnement |
| Cohérence documentaire | 8 | ART_DIRECTION §5, TECHNICAL_ARCHITECTURE §2-3, ce document |
| Règles du projet | 10 | aucun asset ajouté (une texture CC0 évaluée puis écartée), aucune règle de jeu modifiée |

Version 1 rejetée sur capture (`p2-crypte-a`) : pilier derrière le squelette de gauche, colonnes de premier plan en
dalles noires, « tête de mort et os croisés », ossuaires trop clairs, brume invisible, torche gauche sous la carte du HUD.

Verdict : **VALIDÉ** pour le périmètre de l'étape 4. Reportés : A8 (phase 3), A7 (étape 5).

### Revue P2.5 — lumière de l'arène — 15/12/2026 (skill `game-review`)

Preuves : `npm run check` 58/58 ; `npm run test:smoke` 8/8 ; `npm run test:visual` 9/12 (`dungeon-map` : écart limité
aux ombres du héros sous la carte, x 463-811 / y 541-720 ; `dungeon-combat`, `dungeon-boss`) puis références
régénérées et revérifiées 3/3 ; captures `artifacts/captures/p2-lumiere-a/` (contre-jour trop saturé, ombres
mangées par le halo de télégraphe), `p2-lumiere-b/`, `p2-lumiere-c/` ; séquence `artifacts/anim/lumiere/` (coup reçu +
contre-jour, salve de l'archer : aucun artefact) ; `npm run perf --label p2-lumiere` puis `p2-lumiere-b` : combat
médiane 131,6 ms (p95 168,8) contre 133,0 (181,8), boss 126,4 contre 121,8 — bruit ; planche : squelette 3,3 ms et
archer 4,3 ms par dessin avec contre-jour (contre 0,4-0,5 ms) en rendu logiciel (P1).

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | bord froid sur la capuche et l'épaule de l'archer : la silhouette se lit sur la baie noire (A7) ; ombres de contact au pied ; halo doré sous les attaquants ; le disque noir « palet » a disparu |
| Direction artistique | 8 | deux sources lisibles (torches chaudes au mur, lune froide sur les combattants) ; ombres floues, aucune ligne dure ; boss de l'acte 1 en formes géométriques (A9, phase 3) |
| Robustesse technique | 8 | tests verts, rendu déterministe ; coût du contre-jour élevé en rendu logiciel (+2,8 ms par ennemi à la planche), invisible dans l'image complète, coupé en qualité basse ; à mesurer sur GPU réel (P1) |
| Cohérence documentaire | 8 | ART_DIRECTION §3, TECHNICAL_ARCHITECTURE §3, TESTING_GUIDE, ce document |
| Règles du projet | 10 | aucun asset, aucune règle de jeu modifiée ; couleur de télégraphe réservée au télégraphe |

Verdict : **VALIDÉ** pour le périmètre de l'étape 5. Reportés : A9 et reste d'A7 (phase 3), P1 (phase 6).

### Revue P2.6 — animations principales — 15/12/2026 (skills `perfect-animation`, `game-review`)

Preuves : `npm run check` 58/58 ; `npm run test:smoke` 8/8 ; `npm run test:visual` 11/12 (`dungeon-combat` : seul le héros
change, armé partiel dans l'instant figé) puis référence régénérée et revérifiée (`dungeon-*` 3/3) ; planches
`artifacts/sheet/mort2.png` (squelette), `mort2a.png` (archer), `arme4.png` (héros : armé 50/100 %, à terre 35/100 %) ;
séquences `artifacts/anim/arme-jeu2/` (30 i/s), `mort-jeu/`, `revue-p26/` (12 i/s, 8 s) ; `npm run perf --label p2-anim`
puis `p2-anim-b` : combat médiane 132,4 ms (p95 169,9) contre 131,6 (168,8), boss 123,6 (p95 154,3) contre 126,4 — bruit.
Avant : `artifacts/anim/arme-jeu/` (retour du coup en 2 images), mort par enfoncement (revues P2.2-P2.3).

| Axe | Note | Constats |
|---|---|---|
| Animation | 8 | armé de 0,24 s (7 images à 30 i/s) : buste qui tourne, coude levé, lame couchée → impact sur l'arc complet → tenue avec dépassement → retour en 3 images, sans saut ; effondrement : bassin qui tombe, buste qui plie, crâne qui roule, tremblement amorti du tas, poussière à 0,66 s ; héros à genoux, tête basse, arme pointe au sol |
| Game feel | 8 | le coup s'annonce et frappe avec poids ; la mort d'un squelette récompense (tas d'os qui reste 1,6 s) ; télégraphes inchangés et lisibles (couloirs rouges « ESQUIVEZ ») |
| Lisibilité | 8 | armé lisible à l'échelle du jeu ; pastilles « PAREZ / ESQUIVEZ » sur la tête de l'ennemi central (U2, étape 7) |
| Robustesse technique | 8 | tests verts, rendu déterministe ; `atkIn` ajouté à la vue seulement (aucune règle de combat modifiée) ; coût stable |
| Cohérence documentaire | 8 | ART_DIRECTION §7, TECHNICAL_ARCHITECTURE §3, TESTING_GUIDE, ce document |
| Règles du projet | 10 | aucun asset, aucune règle de jeu modifiée |

Version 1 rejetée : le tas d'os glissait hors du cadre et le crâne roulait trop loin ; le retour de frappe sautait en 2
images ; la mort du héros basculait la figure entière hors de son couloir.

Verdict : **VALIDÉ** pour le périmètre de l'étape 6. Reportés : U2 (étape 7), fin de N1 (phase 5).

### Revue P2.7 — UI de combat — 15/12/2026 (skills `perfect-ui`, `game-review`)

Preuves : `npm run ui:audit -- --only dungeon-combat,dungeon-boss` : **7 erreurs → 0** (avertissements restants :
`.xp-txt` et « ×3 » à 11 px, libellés secondaires) ; `dungeon-map` : 13 → 10 erreurs, toutes de contraste antérieures
(U3) ; `hall` : 14 erreurs antérieures (U3, U4, U5), aucune nouvelle. Captures avant / après :
`artifacts/captures/avant-p27/`, `avant-p27-1280/`, `apres-p27/`, `apres-p27-1280/` (combat et gardien) ; séquences
`artifacts/anim/tuto-p27/` (conseil du tutoriel et bannière, option `--tips` ajoutée à l'outil), `revue-p27/` puis
`revue-p27b/` (pastilles PAREZ / ESQUIVEZ, couloirs rouges, salve) ; `npm run check` 58/58 ; `npm run test:smoke` 8/8 ;
`npm run test:visual` : 10 références régénérées après inspection (`hall`, `reveal-*`, `panel-*` : seul le texte d'XP de
la plaque change ; `dungeon-map` : texte d'XP + écarts d'un niveau de couleur, invisibles ; `dungeon-combat`,
`dungeon-boss` : nouvelle disposition) puis 12/12.

| Axe | Note | Constats |
|---|---|---|
| UI/UX | 8 | bannière de combat dans la bande du haut ; conseil du tutoriel à droite, sous les ressources ; notifications en haut à gauche pendant un combat ; barre de vie à gauche des boutons (le genre l'y attend, elle ne touche plus les bottes) ; libellés et touches à 12 px ; HUD hors combat masqué (plus de boutons fantômes sous le bord ni de focus clavier) |
| Lisibilité | 8 | pastille de consigne à côté du héros, dans son couloir, lisible sur le sol teinté grâce au contour ; pastilles atténuées dans les autres couloirs menacés ; nom de l'attaque séparé du nom de l'ennemi ; couloir menacé moins éblouissant, bord et balayage intacts |
| Direction artistique | 8 | palette et couleurs réservées inchangées ; plus aucun cadre sur un ennemi ou le héros. Gardien : tête sous la barre (A9) |
| Robustesse technique | 8 | tests verts, rendu déterministe ; règles CSS ciblées (`:has`) sans changement de logique |
| Cohérence documentaire | 8 | ART_DIRECTION §6, TESTING_GUIDE (`--tips`), ce document |
| Règles du projet | 10 | aucun asset, aucune règle de jeu ; ordinateur seulement (D10) |

Verdict : **VALIDÉ** pour le périmètre de l'étape 7. Reportés : U3, U4 (hall), U5, U8 (phase 3, UI), A9 (phase 3).

**Bilan de la phase 2** : les 7 étapes sont validées ; la scène de combat de l'acte 1 sert d'étalon. Reste au critère
de sortie la mesure « 60 i/s » sur GPU réel (P1), impossible dans la session (GPU logiciel) : à faire sur la machine du
propriétaire avant la publication. La phase 3 (polissage) commence.

## 3 bis. Phase 3 — polissage (ordre du MASTER PROMPT)

1. ~~Héros (A5)~~ **validé le 15/12/2026** (revue P3.1 ci-dessous).
2. Animations du héros : déjà reprises en P2.6 ; reste la chute au sol (N1, phase 5).
3. Premier ennemi et ses animations, puis le reste du bestiaire de l'acte 1 (A10) : ~~Brute d’ossuaire~~ **validée le
   15/12/2026** (revue P3.2 ci-dessous) ; ~~Nécromancien~~ **validé le 15/12/2026** (revue P3.3) ; ~~boss de l'acte 1,
   le Gardien des Ossuaires (A9)~~ **validé le 15/12/2026** (revue P3.4) ; Rejeton (acte 4) reporté en phase 4 ; silhouettes propres pour Goule et Noyé (A6) ; ~~boucle du
   carquois de l'archer (A7)~~ **corrigée le 15/12/2026** (P3.5 ci-dessous).
4. ~~Environnement : dalles usées du sol (A8).~~ **Validé le 16/12/2026** (revue P3.6 ci-dessous).
5. ~~Lumière~~ **validée le 16/12/2026** (revue P3.7 ci-dessous) ; ~~FX de combat~~ **validés le 16/12/2026** (revue P3.8) ;
   ~~UI (U3, U4, U5, U8, U13)~~ **validée le 16/12/2026** (revue P3.9) ; ~~FX de loot~~ **validés le 16/12/2026**
   (revue P3.10) ; cohérence.

### Revue P3.1 — finitions du héros — 15/12/2026 (skill `game-review`)

Preuves : planches `artifacts/sheet/p3-avant.png` → `p3-a.png` (échelle 360) ; captures en jeu
`artifacts/captures/apres-p27/` → `p3-heros/` → `p3-heros-b/` (le héros du préréglage porte un **capuchon** : la
première passe sur les casques de métal ne se voyait pas en jeu, d'où la reprise du capuchon) ; `npm run check` 58/58 ;
`npm run test:smoke` 8/8 ; `npm run test:visual` 9/12 (écarts limités au héros, x 572-723 / y 341-643) puis références
`dungeon-*` régénérées et revérifiées 3/3 ; `npm run perf --label p3-heros` : combat p95 161,7 ms (contre 169,9), boss
p95 164,1 (contre 154,3, +6 %, sous le seuil de 10 %).

| Axe | Note | Constats |
|---|---|---|
| Direction artistique | 8 | casques : bandeau riveté, camail de mailles, reflet froid de la lune et reflets chauds des torches — le métal se lit ; capuchon : plis vers la pointe, couture, pèlerine sur les épaules ; jambes : cuisse et mollet galbés, creux du mollet |
| Lisibilité | 8 | la tête du héros n'est plus une tache sombre à l'échelle du jeu ; silhouettes des 8 tenues inchangées (test d'aplat) |
| Robustesse technique | 8 | tests verts ; coût d'image dans le bruit de mesure |
| Cohérence documentaire | 8 | ce document |
| Règles du projet | 10 | aucun asset ajouté ; rien du gameplay touché |

Verdict : **VALIDÉ**. Reste mineur : manches tubulaires (A5).

### Revue P3.2 — Brute d’ossuaire — 15/12/2026 (skills `perfect-animation`, `game-review`)

Preuves : planche d'avant `artifacts/sheet/p3-ennemis.png` (brute en goutte) → `p3-brute-a.png` (premier jet : membres
fins, torse en caisson rayé, épaulière en chapeau) → `p3-brute-b.png` (triangle inversé, membres épais, fer gris) →
`p3-brute-c.png` (omoplates, clavicules épaisses, côtes ombrées) ; en jeu : `artifacts/captures/p3-brute-a/dungeon-act1.png`
(nouvelle scène d'outil : les quatre ennemis de l'acte 1) ; séquence `artifacts/anim/p32-act1/` (armé 2,6 → 3,2 s, coup à
3,3 s, retour) ; `npm run check` 58/58 ; `npm run perf -- --scenes act1,combat` : act1 p50 135,1 → 141,1 ms (+4,4 %),
p95 197,7 → 167,2 (bruit) — l'ancienne brute remise le temps de la mesure « avant » ; banc de la planche : 11,6 ms par
dessin à l'échelle 1,35 en rendu logiciel (squelette : 4,6 ms à l'échelle 1) ; `npm run test:visual` 12/12 sans
changement (aucune des scènes surveillées ne contient de brute) ; `npm run test:smoke` 8/8.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | se lit d'un coup d'œil comme « le gros » de l'acte : triangle inversé, crâne enfoncé, massue au sol ; test d'aplat : silhouette sans équivalent dans le bestiaire ; télégraphe : massue levée **puis** halo de la couleur de l'ennemi |
| Direction artistique | 8 | même anatomie et mêmes matières que le squelette (os ivoire patiné, encre, lumière en haut à gauche) ; os en faisceaux cerclés, braise dans la cage, crâne cloué, grappe de crânes : « ossuaire » sans texte ; fer gris distinct de la rouille. Reste : cage encore un peu « tonneau » de face |
| Animation | 8 | armé lisible (massue qui passe par le côté jusqu'au-dessus du crâne, buste qui se ramasse, mâchoire ouverte), frappe avec traînée effilée sur les premières images, retour souple ; mort en effondrement des os (assis, couché, crâne qui roule, massue à plat) |
| Robustesse technique | 8 | tests verts ; coût d'image +4 % dans la scène la plus chargée (sous le seuil de 10 %) ; aucune règle de combat touchée |
| Cohérence documentaire | 8 | ART_DIRECTION §4, TECHNICAL_ARCHITECTURE, TESTING_GUIDE (scène `dungeon-act1`, `stageFight`, sujet `brute`, scène `act1` d'animation et de mesure) |
| Règles du projet | 10 | aucun asset ajouté ; aucune décision remise en cause |

Verdict : **VALIDÉ**. Les brutes des actes 2-4 (Sylvain, Colosse, Dévoreur) héritent de la forme : identité propre à
donner en phase 4 (A3). Suite : Nécromancien (A10).

### Revue P3.3 — Nécromancien — 15/12/2026 (skills `perfect-animation`, `game-review`)

Preuves : planche d'avant `artifacts/sheet/p3-ennemis.png` (cône et orbe) → `p3-necro-a.png` (premier jet : mort en
« haut-de-forme » — anneau noir de la capuche écrasée —, manches en blocs, runes en chevrons) → `p3-necro-b.png`
(manches en cloche, tas d'étoffe, glyphes) → `p3-necro-c.png` (crâne qui roule par-dessus la capuche, pose de lâcher) ;
en jeu : `artifacts/captures/p3-necro-a/` (nécromancien masqué derrière le guerrier, lanterne sur son nom d'attaque) →
`p3-necro-b/` (mise en scène corrigée ; étiquettes mêlées dans le couloir double, U9) → `p3-necro-c/` (étiquettes
empilées) ; séquences `artifacts/anim/p33-act1/` (8 s, 10 i/s : armé à 3,0 s et 7,4 s) et `p33-act1-c/` (20 i/s : le
trait part de la paume levée, anneau de lâcher et bras projeté pendant le vol, bras tendu jusqu'à l'impact) ;
`npm run check` 58/58 ; `npm run perf -- --scenes act1,combat` (ancien rendu remis le temps de la mesure « avant »,
même mise en scène) : act1 p50 132,5 → 127,5 ms, p95 167,9 → 170,3 (+1,4 %) ; banc de la planche : 3,6 ms par dessin ;
`npm run test:smoke` 8/8 ; `npm run test:visual` 11/12 puis référence `dungeon-combat` régénérée et regardée :
**1 pixel** (412, 170 ; vert 16 → 17) sous l'ombre du nom d'attaque, désormais composée par-dessus l'acteur.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | seul ennemi vêtu de l'acte : cône capuche-robe et bâton à lanterne, sans équivalent au test d'aplat ; crâne et yeux lisibles au fond de la capuche à l'échelle du jeu ; armé lisible sur la pose (paume levée) avant le halo ; nom d'attaque jamais masqué (U10) ; étiquettes d'un couloir double séparées (U9) |
| Direction artistique | 8 | palette tenue : robe à la teinte de l'ennemi, étole rouge sombre, os ivoire patiné, lumière en haut à gauche ; broderie discrète ; la lanterne de côtes porte la couleur de l'ennemi. Reste : robe un peu uniforme de face (peu de volume dans le bas) |
| Animation | 8 | flottement, manches qui pendent selon le bras, armé → lâcher synchronisé avec le départ du trait → bras tendu → retour ; canalisation (main haute, cercle runique, âmes) ; mort : robe qui se vide, capuche qui bascule, crâne qui roule, bâton qui tombe, flamme qui s'éteint |
| Robustesse technique | 8 | tests verts ; coût d'image dans le bruit ; T2 (test instable) trouvé et corrigé — horodatage de l'enveloppe, pas le code de sauvegarde |
| Cohérence documentaire | 8 | ART_DIRECTION §4, TECHNICAL_ARCHITECTURE (`NecroArt`, `necroPalm`, `drawCastLabels`, `labelAnchor`), TESTING_GUIDE (sujet `necro`, mise en scène `dungeon-act1`) ; erreur de classement du Rejeton corrigée (acte 4) |
| Règles du projet | 10 | aucun asset ajouté ; aucune règle de combat touchée |

Verdict : **VALIDÉ**. Druidesse cendrée, prêtre de la flamme froide et Voix du Néant héritent de la forme (A3, phase 4).
Suite : boss de l'acte 1, le Gardien des Ossuaires (A9).

### Revue P3.4 — Gardien des Ossuaires (boss de l'acte 1) — 15/12/2026 (skills `perfect-animation`, `perfect-ui`, `game-review`)

Preuves : avant `e2e/__screenshots__/linux/dungeon-boss.png` (version précédente : formes géométriques, tête et épée hors
cadre au-dessus de la barre) ; planches `artifacts/sheet/p3-warden-a.png` (premier jet : pointes d'os de l'épaulière lues
comme une main levée, plaques en carton, vert-de-gris en camouflage, jambes en grenouille, armé du couperet invisible —
épée derrière, mains devant le visage) → `p3-warden-b(-zoom).png` (bronze vieilli, deux pointes, armé du couperet en
travers des épaules) → `p3-warden-c-zoom.png` (coques courbes, haute-pièce, lambeaux irréguliers, garde en croix) →
`p3-warden-e.png` (silhouettes des armés, mort amortie) ; en jeu `artifacts/captures/p34-a/` (1600) et `p34-a-1280/`
(barre sur deux lignes, nom d'attaque sur la couronne : U11) → `p34-b-1280/` ; séquences `artifacts/anim/p34-boss/`
(8 s, 8 i/s : taille parable à 2,6 s, couperet à esquiver armé à 6,4 s) et `p34-phase/` (changement de phase : annonce
écrite sur le boss, U12) → `p34-phase-b/` (annonce dans la barre ; invocation des deux squelettes, armé du fracas) ;
`npm run check` 58/58 ; `npm run perf -- --scenes boss` (travail mis de côté le temps de la mesure « avant ») : p50
120,6 → 117,1 ms, p95 127,7 → 124,7 ; coût de dessin seul (sonde, sans contre-jour) 0,9 ms — comme la brute (0,87) —
le contre-jour (composition hors écran commune à tous les ennemis) domine ; `npm run ui:audit -- --only dungeon-boss
--strict` : 0 erreur (2 avertissements anciens : libellés secondaires de 11 px) ; `npm run test:smoke` 8/8 ;
`npm run test:visual` 11/12 puis référence `dungeon-boss` régénérée et regardée (seule scène changée).

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8,5 | trois armés distincts sur la pose et en aplat : lame basse ramenée à droite (taille, or), lame en travers des épaules, poings à gauche du crâne (couperet, rouge), épée soulevée pointe en bas (fracas) ; la lame s'embrase à la couleur de l'ennemi ; boss entier à l'écran, couronne sous le nom d'attaque en 1280×720 ; ≈ 1,56 fois le squelette qu'il invoque |
| Direction artistique | 8 | bronze patiné (reflet en bande, creux vert-de-gris) sur os ivoire, tabard rouge sombre aux os croisés, cape anthracite en lambeaux, anneau de clés : chevalier funéraire, même anatomie que le bestiaire de l'acte. Reste : bronze un peu clair face aux murs sombres (point focal voulu) |
| Animation | 8 | respiration, épée plantée au repos ; traînées en arc ; couperet abattu jambes écartées ; fracas planté (fissures d'âme) ; mort : genoux qui cèdent, buste qui bascule, heaume qui roule, épée à plat, épaulières amorties |
| Game feel | 8 | télégraphe porté par la lame pendant tout l'armé ; fissures et halo à l'impact du fracas |
| UI/UX | 8 | barre dans la bande du haut entre plaque et ressources, une ligne à toutes les tailles ; annonces dans la barre ; audit 0 erreur |
| Robustesse technique | 8,5 | tests verts ; image du boss non dégradée (cadre de composition propre au Gardien, deux fois plus petit) ; aucune règle de combat touchée (`size` est purement visuel) |
| Cohérence documentaire | 8 | ART_DIRECTION §4 et §6, TECHNICAL_ARCHITECTURE (`WardenArt`, `ActorPose.move`, `BOSS_Z_LOOK`, `BOX_LOOK`, annonces de boss), TESTING_GUIDE (sujet `warden`, `--boss-hp`) |
| Règles du projet | 10 | aucun asset ajouté ; aucune décision remise en cause |

Défaut mineur : l'aplat de l'armé du fracas est proche du repos (épée devant le corps) — il se lit par la lame embrasée
et le télégraphe au sol des couloirs touchés. Verdict : **VALIDÉ**. Bestiaire de l'acte 1 complet. Les boss des actes 2-4
(Mère-Ronce, Roi Noyé, Vel’Zhar) gardent leurs formes anciennes (phase 4, A11). Suite : boucle du carquois (A7), dalles du
sol (A8).

### P3.5 — boucle de la sangle du carquois (A7) — 15/12/2026

Preuves : `artifacts/sheet/p35-archer-avant.png` (carré droit brun, lu comme une pièce cousue) → `p35-archer-a.png`
(boucle orientée, ardillon, trous) ; en jeu `artifacts/captures/p35-a/` → `p35-b/` (fer éclairci : la boucle se détache
du cuir à l'échelle du jeu ; même boucle sur l'épaulière du guerrier et l'épaule de la brute) ; `npm run check` 58/58 ;
banc de la planche archer 3,57 → 3,53 ms ; `npm run test:visual` 11/12 puis référence `dungeon-combat` régénérée et
regardée : 935 pixels, tous sur les trois sangles (x 390-851, y 212-307 en 1280×720) ; `npm run test:smoke` 8/8.
Retouche d'un défaut déjà noté : pas de revue complète. Suite : dalles usées du sol (A8).

### Revue P3.6 — dalles usées du sol (A8) — 16/12/2026 (skill `game-review`)

Changement : le sol de l'arène, du hall et des révélations (sol commun de la salle, shader `FS_ROOM`) n'est plus la
texture photographique de pavés moussus, mais une tuile de 1024 px (≈ 2,38 m) **peinte au démarrage** par
`src/render/FloorTexture.ts` : quatre rangées de hauteurs inégales, trois dalles par rangée en quinconce, coins ébréchés,
écornures, fissures parfois ramifiées, piqûres, suie, salpêtre. Une carte de hauteur (dalles légèrement tassées de
travers, arêtes arrondies par l'usure, joints creux, grain) donne la carte de normales et l'occlusion de l'albédo.
Graine fixe (images identiques d'une exécution à l'autre). `floor_albedo.jpg` et `floor_normal.jpg` retirés (−375 Ko).

Preuves : tuile seule `artifacts/floor/albedo.png`, `normal.png`, agrandissement `zoom.png` (premier essai : « carrelage »
aux nuées lisses et cadre clair le long des joints — corrigés : relief par carte de hauteur, crasse en dégradé continu) ;
en jeu `artifacts/captures/a8-avant/` → `a8-v1/` → `a8-v2/` (1600×900 ; v1 trop beige et propre dans la zone éclairée,
v2 : valeur ± 20 % d'une dalle à l'autre, marbrure et suie renforcées, clarté moyenne 119 → 103) et `a8-v1-1280/` ;
`npm run check` 58/58 ; `npm run test:visual` 0/12 attendu (le sol est derrière toutes les scènes, panneaux compris) :
pixels modifiés **tous sous y = 253** en 1280×720 (sol seul ; murs, HUD et personnages intacts), références régénérées
et regardées une à une (hall, révélations commune/rare/légendaire/mythique, panneaux, carte, combat, boss) ;
`npm run perf` : boss p95 115,5 → 114,5 ms ; combat 120,0 → 122,0 ms à particules égales (un premier passage à
128,5 ms comptait 235 particules contre 129 : état de la scène, pas le sol — même shader, mêmes lectures de texture) ;
peinture de la tuile : ≈ 145 ms de CPU, une seule fois au démarrage (conteneur, un fil).

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8,5 | l'os ivoire et le bronze se détachent mieux sur des dalles calmes que sur les pavés ; les joints filent vers le fond et donnent la profondeur ; le couloir actif reste lisible |
| Direction artistique | 8 | « dalles usées » d'ART_DIRECTION §5 : anthracite chaud, arêtes accrochées par les torches, dalles tassées qui prennent la lumière différemment ; plus de vert hors palette ; sous la lumière de rareté (bleu, or, cramoisi) le sol prend la couleur de la source |
| Robustesse technique | 8,5 | aucun coût par image ; déterministe (`npm run test:visual` 12/12 à 0 pixel sur les nouvelles références) ; repli Canvas 2D (qualité basse) : même tuile, regardé (`artifacts/floor/hall-q-low.png`) ; si la peinture échoue (lecture du code) : texture unie par défaut du compositeur, message en console |
| Cohérence documentaire | 8 | ART_DIRECTION §5 (règles du sol), TECHNICAL_ARCHITECTURE (module, assets) |
| Règles du projet | 10 | un asset tiers de moins ; D7 inchangée (les murs restent ambientCG, crédités en jeu) |

Corrigé pendant la revue : en qualité basse (`?q=low`, repli Canvas 2D), le sol était posé en 90 bandes horizontales à
l'échelle uniforme, chacune montrant une rangée quelconque de la tuile — invisible sur des pavés, des **marches
d'escalier** sur de grandes dalles. `prerenderRoom2D` pose désormais le sol case par case (90 × 32), chaque case avec la
transformation affine tangente à la projection (rangée de sa profondeur, cisaillement vers le point de fuite), dans un
calque opaque atténué en une passe : mêmes joints fuyants qu'en WebGL. (Capture en qualité basse sans `manual` : avec
ce paramètre de test, la boucle de rendu attend le harnais et l'image reste noire — normal.) `npm run test:smoke` 8/8 (passé avant cette
retouche, qui ne touche que le chemin sans WebGL ; `npm run test:visual` repassé après : 12/12).

Défauts mineurs : au premier rang, les fissures restent un trait un peu graphique ; la tuile se répète tous les 2,38 m
(peu visible : rangées de hauteurs inégales, décalages propres à chaque rangée). Verdict : **VALIDÉ**.

### Revue P3.7 — personnages dans la lumière de la salle — 16/12/2026 (skill `game-review`)

Constat de départ (captures `artifacts/captures/a8-v2/`, agrandissement `artifacts/floor/light-enemies.png`) : les
ennemis sont éclairés uniformément « en studio » — os ivoire du crâne aux pieds alors que le sol est sombre à leurs pieds,
aucune trace des torches qui les flanquent : ils semblent collés sur le décor. Le héros (contre-jour chaud des deux
côtés, torches devant lui) est cohérent : inchangé.

Correction (`paintFigure`, dans le tampon déjà composé pour le contre-jour, mêmes conditions — coupé en qualité basse) :
jambes assombries vers le sol (62 % aux pieds, fondu à mi-cuisse) ; flanc tourné vers chaque torche teinté chaud selon la
distance et le scintillement (`ArenaRenderer.torchWarm` : ≈ 0,28 sur le flanc proche pour un ennemi latéral, ≈ 0,2 de
chaque côté au centre), en `source-atop` (pixels de la figure seulement). Premier essai trop timide (assombrissement 50 %,
teinte ≤ 0,11 : invisible à l'échelle du jeu, `artifacts/captures/p37-a/`) → réglage `p37-b/`.

Preuves : `artifacts/captures/p37-b/` (combat, boss, acte 1 mêlé : squelettes, archer, brute, nécromancien, Gardien),
comparaison `artifacts/floor/p37-cmp.png` ; effondrement des os éclairé `artifacts/floor/p37-death.png` (la chute reste
lisible, os au sol un peu plus sombres) ; `npm run check` 58/58 ; `npm run test:visual` 10/12 attendu : seules
`dungeon-combat` et `dungeon-boss` changent, pixels limités aux ennemis (x 373-856 / y 172-403 en 1280×720 ; sur le casque
du héros, écart ≤ 1/255 dû au bloom), références régénérées et regardées ; `npm run perf` : combat p95 118,8 ms (contre
120,0-122,0 avant), boss 112,6 (contre 114,5) — deux remplissages par figure, sans coût mesurable. `npm run test:smoke` 8/8.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8,5 | crâne et torse restent les zones les plus claires ; les pieds plongent dans l'ombre du sol au lieu de flotter ; aucune perte de lecture des poses (la chute reste lisible) |
| Direction artistique | 8,5 | deux sources par scène (ART_DIRECTION §3) enfin lisibles **sur** les personnages : lune froide en contre-jour, torches chaudes sur les flancs ; le bronze du Gardien et le bord de sa cape prennent la flamme |
| Robustesse technique | 8,5 | aucun coût mesurable ; tout en `source-atop` dans le tampon existant ; déterministe (références à 0 pixel) |
| Cohérence documentaire | 8 | ART_DIRECTION §3 (règles), TECHNICAL_ARCHITECTURE (`ActorPose.warm`, `torchWarm`, `GROUND_H`) |
| Règles du projet | 10 | aucun asset ; aucune règle de combat touchée |

Défaut mineur : la teinte chaude couvre tout le flanc (pas seulement les arêtes) — approximation assumée d'une torche
placée derrière l'ennemi. Verdict : **VALIDÉ**.

### Revue P3.8 — FX de combat (impacts, coup reçu, parade) — 16/12/2026 (skills `perfect-animation`, `game-review`)

Constat de départ (séquence `artifacts/anim/p38-avant/`, `--scene combat --fps 20 --keys 0.1:KeyE,0.9:Space,1.6:KeyE,2.3:KeyE`) :
- t = 1,60-1,65 s : l'ennemi frappé devient un mannequin blanc (éclair à 75 %) ; étincelles invisibles (7, taille 3) ; aucun
  éclat d'os, aucun arrêt sur image : le coup ne « porte » pas.
- t = 2,70-2,85 s : coup reçu → boule blanche saturée aux pieds du héros (8 halos additifs de taille 40), voile rouge plein
  écran qui teinte aussi les télégraphes (couleur réservée), héros rose ; plus de trois effets à la fois.
- Sonde de parade parfaite (`artifacts/floor/p38-parry-avant.png`) : halo blanc d'environ 200 px qui avale la tête et le torse
  du héros pendant six images, sol blanchi par le flash plein écran. Compétence : « ampoule » jaune dans la main du héros.
- Chiffres de dégâts superposés (« 120 » et « 54 » lus « 1254 »).

Correction : arrêt sur image de 60/90 ms sur les coups du héros local (`Renderer.hitStop`) ; éclair d'ennemi plafonné à 45 %
avec extinction cubique ; étincelles en traînées (`stretch` 2,4) et éclats d'os qui retombent au sol (`BONY`) ; boule
d'impact supprimée (la lumière portée au sol reste) ; voile rouge remplacé par une vignette des bords (`uHurt`) et un éclair
chaud de deux images sur le héros ; halo de parade parfaite réduit à un reflet, flash plein écran 0,22 → 0,1 ; halo de
compétence 40 → 28 unités à 45 % ; pile des textes flottants (`TEXT_STACK_AGE`). Règles : ART_DIRECTION §7 ; modules :
TECHNICAL_ARCHITECTURE (VFX).

Preuves (après) : séquences `artifacts/anim/p38-a/` (premier réglage), `p38-b/`, `p38-c/` (final) — frappe
`artifacts/floor/p38b-strike.png` (images 32-40 : éclair tenu pendant l'arrêt, os lisibles dès l'image 35, traînées et
éclats visibles, « 120 » au-dessus de « 54 »), coup reçu `artifacts/floor/p38c-hurt.png` (torse du héros 40 → 89 → 80 → 55,
bords de l'écran R 17 → 35, centre et télégraphes intacts, deux « −11 » de la salve empilés), parade parfaite
`artifacts/floor/p38-parry-apres.png` (héros lisible à chaque image) ; `npm run check` 58/58 ; `npm run perf` sur la même
machine (le conteneur a redémarré : base mesurée sur HEAD, label `p38-base`) : combat p50/p95 170,6/183,4 → 174,7/187,1 ms
(+2 %), boss 163,9/170,8 → 163,5/168,8 (dans le bruit).
`npm run test:visual` 10/12 attendu : seules `dungeon-combat` et `dungeon-boss` changent (l'arrêt sur image décale
le temps de la scène ; éclats d'os au sol), références régénérées, regardées (`artifacts/floor/p38-vis-zoom.png`) puis
revérifiées 12/12 ; `npm run test:smoke` 8/8.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8,5 | squelette lisible dès l'image qui suit l'arrêt ; plus aucun halo sur une silhouette ; télégraphes rouges intacts pendant le coup reçu ; chiffres de dégâts séparés |
| Animation | 8 | arrêt 60/90 ms dans la fourchette (§7) ; éclats d'os qui suivent une parabole et se posent ; le recul du héros reste piloté par `hurt` (inchangé) |
| Game feel | 8,5 | le coup porte (arrêt + éclair + traînées + os) ; le coup reçu se lit au bord de l'œil sans masquer l'action ; la parade parfaite garde ralenti, onde, étincelles froides et secousse |
| Direction artistique | 8,5 | rouge rendu aux télégraphes ; étincelles à la couleur de l'élément ; éclats couleur os ; reflets froids pour la parade |
| Robustesse technique | 8,5 | aucune allocation nouvelle par image ; coût dans le bruit ; uniforme nul = image identique hors coup reçu |
| Cohérence documentaire | 8 | ART_DIRECTION §7, TECHNICAL_ARCHITECTURE, défauts U13 et N2 ajoutés |
| Règles du projet | 10 | aucun asset ; aucune règle de combat touchée (l'arrêt ne ralentit que le PvE, N2 pour les duels) |

Défauts mineurs reportés : U13 (« PARFAIT » sur la tête de l'ennemi, étape UI) ; N2 (arrêt sur image à rendre purement
visuel pour les duels, phase 5). Verdict : **VALIDÉ**.

### Revue P3.9 — interface : contraste, tailles, cibles, chevauchements — 16/12/2026 (skills `perfect-ui`, `game-review`)

Constat de départ (`npm run ui:audit` sur 11 écrans, label `p39-avant` ; captures `artifacts/captures/p39-avant/` et
`p39-avant-1280/`) : 196 erreurs, dont
- texte en `--ink-faint` à 3,48:1 (U3) ;
- libellés de navigation à 8 px et étiquettes à 9 px (U4) ;
- lien « Probabilités » de 19 px de haut (U5) ;
- plaque du joueur sur le losange « Sac » en 1280×720 (U8).

Trois familles d'erreurs venaient de l'outil, pas du jeu :
- « Réclamer » sur la croix d'une fenêtre : il est sous le fond de la fenêtre ;
- éléments « hors écran » : ils sont dans une liste qui défile ;
- « Niveau 5 » à 1,00:1 : texte en dégradé, dont la couleur propre est transparente.

Correction :
- jeton `--ink-faint` #8a8072 ;
- rail de navigation refait : losange en `::before`, icône seule, libellé 12 px à droite, rangée entière cliquable, 7 × 56 px ;
- étiquettes 11 px, en-têtes 11 px, petits boutons 12 px (interlettrage 0,06 em) ;
- lien de 24 px ;
- interface derrière une fenêtre rendue `inert` : le clavier atteignait les boutons masqués ;
- notifications : hall à droite des libellés ; carte d'expédition en bas à droite, carte et panneau alignés en haut. Avant,
  les notifications couvraient une salle de la carte, et en bas à droite elles auraient couvert « Abandonner ».
- « PARFAIT » à côté du casque (U13) ;
- bannière du hall effacée à l'entrée d'une expédition.

L'outil d'audit mesure désormais correctement (sans rien exclure) :
- sous-arbres `inert` ignorés, audités dans leur propre scène ;
- conteneurs défilants pris en compte ;
- pire arrêt d'un texte en dégradé ;
- opacité animée mesurée à son pic.

Preuves (après) :
- `npm run ui:audit -- --strict` sur les 11 écrans : **0 erreur**. Restent 87 avertissements « texte-petit », tous à
  11 px : compteurs, en-têtes de tableau, XP, provenance du codex, comparaisons — libellés secondaires (ART_DIRECTION §6) ;
- captures `artifacts/captures/p39-apres/` et `p39-apres-1280/`, en particulier hall, forge, héros, sac et carte ;
- carte avant / après `artifacts/floor/p39-map-cmp.png` et `p39-map-c.png` ; parade parfaite `artifacts/floor/p39-parry.png` ;
- carte d'objet révélé `artifacts/floor/p39-reveal-rates.png` ;
- `npm run check` 58/58.
`npm run test:visual` : 10/12 attendu (hall, révélations, fenêtres, carte ; combat et boss inchangés au pixel près),
références régénérées et regardées (`reveal-common`, carte, fenêtres) puis revérifiées 12/12 ; `npm run test:smoke` 8/8
(les parcours cliquent la nouvelle navigation).

| Axe | Note | Constats |
|---|---|---|
| UI/UX | 8,5 | navigation lisible d'un coup d'œil (icône + mot), cibles plus grandes ; aucune superposition en 1280×720 ; carte d'expédition dégagée ; hiérarchie des encres conservée (`--ink-faint` reste nettement sous `--ink-dim`) |
| Lisibilité | 8,5 | plus aucun texte sous 11 px ni sous 4,5:1 ; « PARFAIT » ne couvre plus l'ennemi ; rien d'écrit sur le combat |
| Direction artistique | 8 | losanges et Cinzel conservés ; libellés à droite sur le mur, ombrés ; rail plus discret qu'avant |
| Robustesse technique | 8,5 | `inert` géré à l'ouverture et à la fermeture (y compris l'ouverture d'une fenêtre par-dessus une autre) ; audit plus juste, documenté dans TESTING_GUIDE |
| Cohérence documentaire | 8 | ART_DIRECTION §6 (tailles, encres, navigation, notifications), TECHNICAL_ARCHITECTURE, TESTING_GUIDE, U3/U4/U5/U8/U13 clos |
| Règles du projet | 9 | bureau seul (D10) ; aucune dépendance ; le bouton « Co-op » reste visible jusqu'au nettoyage M1 (phase 5) |

Défauts mineurs : 87 libellés secondaires en 11 px (assumés) ; « Co-op » dans la navigation (M1, phase 5).
Verdict : **VALIDÉ**.

### Revue P3.10 — FX de loot : ouverture des coffres par rareté — 16/12/2026 (skills `perfect-animation`, `perfect-ui`, `game-review`)

Constat de départ (séquences `artifacts/anim/p310-avant-{common…mythic}`, 15 i/s ; légendaire 8 s, mythique 12 s) :
- éclatement « blanc » à partir du Rare : éclat plein écran blanc pur (0,22 au Rare, 0,38 à l'Épique, 0,7 au
  Légendaire, 0,9 au Mythique) et voile additif blanc à 55 % sur la silhouette du coffre. Au Légendaire, l'écran est
  entièrement blanc pendant ≈ 0,3 s (t = 4,13 s, luminosité moyenne 153/255) ;
- le même voile blanchissait le coffre au clic et à chaque palier de couleur ;
- une boule blanche de halos additifs à la bouche du coffre cachait l'objet qui sort (Épique t = 2,7 s, Légendaire
  t = 4,67 s) ;
- Mythique : dans le noir (1,7 s), les battements de cœur étaient inaudibles à l'image, car la fente repassait au noir
  en 0,1 s. À l'éclatement, le coffre restait sous un voile noir à 90 % et ne se lisait plus que comme une surface
  uniforme ;
- titre « LÉGENDAIRE » / « MYTHIQUE » coupé par la carte de l'objet, et annonces « Niveau 2 » puis
  « Nouveau : Recyclage » posées sur l'objet ;
- en 1280×720, « Équiper / Vendre » étaient sous le pli de la carte, qui défilait (U14). Cela se voyait déjà sur
  l'ancienne référence `reveal-legendary`.

Correction :
- éclat teinté par la rareté (moitié blanc chaud), de 0,06 à 0,34 ;
- voile de silhouette teinté et plafonné à 0,3 (`SILHOUETTE_FLASH_MAX`) ;
- gerbe de halos à 16 % du nombre d'étincelles, plus petite et plus rapide ; étoiles à 22 % ;
- constantes en tête de `ChestAnimationController` ;
- Mythique : trois battements accélérés (0,45 / 1,0 / 1,45 s), fente restée cramoisie, salle rallumée à
  l'éclatement (`MYTHIC_BURST_DARKNESS`) ;
- titre de rareté et annonces en intertitres dans la bande noire du haut, l'un après l'autre (une annonce attend la fin
  du titre) ;
- carte révélée = corps qui défile (fondu en bas tant qu'il reste du texte) + pied fixe (actions, rappel Espace),
  hauteur réellement disponible.

Outillage corrigé, sans rien exclure :
- `advance()` du harnais : une animation DOM en pause dont la fin tombait à 1/15 s près (2799,99 ms pour 2800)
  sortait de `getAnimations()` sans se terminer. Ce qui attendait sa fin restait à l'écran (le titre réapparaissait
  à 9,2 s dans la séquence) : tolérance d'1 ms ;
- `ui:audit` : visibilité = opacité effective (ancêtres compris). Le nom du joueur, dans le bandeau masqué du mode
  cinéma, était compté « hors écran ».

Preuves (après) :
- séquences `artifacts/anim/p310-apres-{common…mythic}` et `p310-apres2-{legendary,mythic}` (10 et 14 s) ;
- comparaisons `artifacts/floor/p310-{common,rare,epic}-cmp.png`, `p310-leg-apres-keys.png`,
  `p310-myth-apres-keys.png`, `p310-apres2-keys.png` ;
- intertitres et annonces `p310-banners2.png` (1280 et 1600) ; cartes `p310-cards2.png` ;
- pic de luminosité moyenne à l'éclatement, avant → après :

  | Ordinaire | Rare | Épique | Légendaire | Mythique |
  |---|---|---|---|---|
  | 76 → 68 | 112 → 83 | 145 → 96 | 153 → 102 | 125 → 56 |

  La progression d'un palier à l'autre est conservée jusqu'au Légendaire. Le Mythique monte par l'extinction puis
  l'éclatement dans le Néant, pas par la luminosité ;
- `npm run perf -- --scenes chest` (même machine, base mesurée sur le code d'avant) : image médiane
  170,4 → 168,9 ms, p95 195,7 → 184,7 ms, particules max 928 → 783 ;
- `npm run ui:audit -- --strict` (hall, 5 révélations) : 0 erreur ; 20 avertissements, tous des libellés secondaires
  en 11 px ;
- `npm run check` 58/58 ;
- `npm run test:visual` : 8/12 identiques au pixel près ; les 4 révélations changent comme voulu, références
  régénérées puis regardées (`artifacts/floor/p310-refs.png`) ;
- `npm run test:smoke` 8/8 (les 6 raretés se révèlent sans erreur).

| Axe | Note | Constats |
|---|---|---|
| Animation | 8,5 | chaque temps reste lisible (clic, paliers, bris, couvercle, éclatement, montée de l'objet) ; plus aucune image blanche ; le noir du Mythique pulse (3 battements) au lieu d'être vide |
| Game feel | 8,5 | la récompense monte avec la rareté par les effets (étoiles, orbites, pièces, ondes, ralenti, extinction), et l'objet se voit dès sa sortie : on voit **ce qu'on a gagné** au moment fort |
| Lisibilité | 8,5 | bois et fer lisibles à l'éclatement à toutes les raretés ; objet jamais masqué ; titre, annonces et carte ne se recouvrent plus |
| Direction artistique | 8 | lumière à la couleur de la rareté (§2) ; Mythique dans le Néant cramoisi, coffre éclairé de l'intérieur. Les rayons du Mythique ressortent moins sur la salle rallumée (choix assumé : le coffre et l'objet priment) |
| UI/UX | 8,5 | action principale toujours visible en 1280×720 ; intertitres de cinéma ; annonces en file d'attente |
| Robustesse technique | 8,5 | perf non dégradée ; harnais et audit plus justes (documentés dans TESTING_GUIDE) ; aucune allocation ajoutée par image |
| Règles du projet | 9 | taux et objets inchangés (D6) ; aucune dépendance ; bureau seul (D10) |

Défauts mineurs : sur un objet unique en 1280×720 cinématique, la comparaison (« ▲ +12 puissance ») passe sous le
pli ; le bouton « Équiper ▲ » porte déjà l'information. Les rayons du Mythique sont moins marqués qu'avant.
Verdict : **VALIDÉ**.

### Mise en ligne — release-check — 16/12/2026 (skills `release-check`, `game-review`)

Demande du propriétaire : README et mise en ligne sur GitHub. Livré : `README.md` (présentation, captures
`docs/media/`, taux, commandes, crédits), `.github/workflows/deploy.yml` (D12), retrait de la coopération de
l'interface (M1, D1), générateur propre à l'audio (T3), comptes d'uniques corrigés dans GAME_DESIGN (25, pas 50).

| # | Point | Commande / preuve | Résultat |
|---|---|---|---|
| 1 | Arbre propre | `git status` : seuls les fichiers de l'étape ; branche `claude/focused-ramanujan-yesr6w` | ✓ |
| 2 | Tests | `npm run check` 58/58 · `npm run test:smoke` 8/8 · `npm run test:visual` 12/12 (références mises à jour et regardées, puis 12/12 **sous charge des 4 cœurs**) · `npm run loot:report` conforme (écarts ≤ 4 σ ; ordinaire 74,99 / 17,00 / 6,00 / 1,50 / 0,50 / 0,01 %) | ✓ |
| 3 | Build | `npm run build` sans avertissement : JS 772 kB (gzip 295 kB), CSS 55 kB, polices 93 kB, textures 352 kB ; `dist/` 3,1 Mo | ✓ |
| 4 | Inspection du build | `__test` : aucun · motifs de secrets : aucun · chemins `./assets/…` relatifs · aucun identifiant de modèle (dépôt et `dist/`) · « Coopération » : 0 occurrence dans le JS | ✓ |
| 5 | Parcours réel | `vite preview` + Playwright (`artifacts/release-preview/`) : titre → « Commencer » → salle ; navigation sans coopération ; coffre ouvert (8 à 13 s réelles en GPU logiciel) ; objet de niveau trop élevé : « Équiper » inactif, gardé ; objet suivant équipé (puissance 75 → 80), coffre suivant revenu ; rechargement → « Continuer », puissance conservée ; profil de vétéran → Donjons → carte → combat, commandes au clavier ; **0 erreur** console / page / requête | ✓ |
| 6 | Licences | aucun nouvel asset ; crédits en jeu (`ui/panels.ts`) et README identiques : game-icons.net CC BY 3.0, ambientCG CC0, Cinzel / Spectral OFL, audio procédural | ✓ |
| 7 | Documents | ce statut (D12, M1, T3, U15, U16), TECHNICAL_ARCHITECTURE §2 et §5, TESTING_GUIDE §D4, GAME_DESIGN §4 | ✓ |
| 8 | Revue | ci-dessous : VALIDÉ | ✓ |
| 9 | Publication | sur instruction du propriétaire : commit `018df04` poussé ; run Actions 49755670453 sur les serveurs de GitHub : `npm ci` ✓, `npm run check` ✓, `npm run build` ✓, `configure-pages` ✗ « Get Pages site failed » — **Pages n'est pas activé sur le dépôt** et l'API d'activation est refusée depuis la session (proxy, HTTP 403). Reste au propriétaire : Settings › Pages › Source : **GitHub Actions**, puis relancer le workflow (R1) | ✓ — **17/12** : Pages activé, run 49773616807 build ✓ deploy ✓, jeu en ligne vérifié (200, 0 erreur) |

Revue (`game-review`) — preuves produites pendant la revue : `artifacts/release-preview/*.png`, comparaisons
avant / après des 12 références (`hall` : colonne de navigation recentrée à 6 entrées), `artifacts/ui-audit/release/`.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | inchangée ; la navigation à 6 entrées se lit mieux (plus d'onglet mort qui ouvrait « Chargement… ») |
| Direction artistique | 8 | aucun changement de rendu ; captures du README tirées des références validées |
| Animation | 8 | inchangée ; l'audio n'influence plus les particules (seule la graine des tests est concernée) |
| Game feel | 8 | parcours réel fluide : coffre, équipement, retour du coffre suivant, donjon |
| UI/UX | 8 | audit 0 erreur (hall, sac, donjons) ; défauts mineurs U15 (`aria-disabled`), U16 (« Endgame ») consignés |
| Cohérence documentaire | 8,5 | README honnête (taux du code, défauts et limites dits, pas de coopération ni de duel annoncés comme jouables) ; documents corrigés (uniques) |
| Robustesse technique | 8,5 | tous les tests verts ; déterminisme visuel prouvé sous charge ; publication bloquée si `npm run check` échoue |
| Règles du projet | 9 | D1 : plus aucune coopération visible ; aucun secret ; D6 : taux affichés = code ; D7 : crédits ; D10 : bureau seul |

Défauts mineurs : U15, U16 ; P1 (mesure sur GPU réel) reste ouvert — le jeu en ligne permet enfin de la faire sur la
machine du propriétaire. Verdict : **VALIDÉ** — publiable.

## 4. Matrice des capacités de l'environnement (audit vérifié)

| Capacité | Statut | Vérification |
|---|---|---|
| Claude Code 2.1.347, outils Agent / Skill / hooks | **installé** | listés et utilisés dans la session |
| Sous-agents de projet `.claude/agents/*.md` | **configuré et testé** | voir §7 |
| Skills de projet `.claude/skills/*/SKILL.md` | **configuré et testé** | voir §7 |
| Hooks de projet `.claude/settings.json` | **installé et testé** | déclenchés en direct (journal d'audit) |
| Playwright 1.63.0 + Chromium (pré-installés, `@playwright/test` épinglé 1.63.0) | **installé et testé** | 8 smoke + 12 visuels verts |
| WebGL dans Chromium sans GPU (SwiftShader) | **fonctionne** (lent) | scènes WebGL capturées |
| ffmpeg, ImageMagick, Python PIL + numpy | **installé** | séquences MP4/GIF, analyse des diffs |
| Serveurs MCP (artifacts, Docs, Drive, remote) | présents, **aucun spécifique au jeu** | — |
| Réseau : registres npm/PyPI/GitHub autorisés ; Cloudflare (API, workers.dev) **non autorisé** | limite | proxy de session |
| Déploiement Cloudflare Worker + D1 | **intervention manuelle requise** (compte, `wrangler login`, secrets) | phase 5 |
| Publication GitHub Pages | **intervention manuelle requise** (activer Pages sur le dépôt) | phase 6 |
| Téléchargement d'assets tiers (ex. Kenney) | **refusé** ; audio et art restent procéduraux | session précédente |

## 5. Studio — état de validation

Voir le rapport final de la mission (fin de ce document, §7) : chaque élément est marqué *installé*,
*configuré et testé* ou *nécessite une intervention manuelle*.

## 6. Journal des décisions

| Id | Date | Décision | Raison / source |
|---|---|---|---|
| D1 | 15/12/2026 | **Aucun mode coopératif.** Le multijoueur est uniquement compétitif (profils, comparateur, duels 1v1 amicaux/classés, classement mondial, saisons). Exclus : donjons coop, loot/inventaires partagés, échanges, guildes, raids, monde ouvert. Le code coop résiduel (M1) sera retiré en phase 5. | MASTER PROMPT §multijoueur ; remplace la section 18 de la spec initiale |
| D2 | 15/12/2026 | *(zones remplacées par D17 : thème de Marée Morte, voir GAME_DESIGN §zones)* Cible : **5 zones** — Catacombes oubliées, Forêt maudite, Mines abandonnées, Citadelle infernale, Sanctuaire antique. Proposition de migration (à confirmer par `game-designer` en phase 4) : acte 1 « Crypte des Oubliés » → Catacombes oubliées ; acte 2 « Forêt Cendrée » → Forêt maudite ; nouvelle zone 3 Mines abandonnées ; actes 3-4 (Citadelle Engloutie, Abîme du Néant) refondus en Citadelle infernale et Sanctuaire antique, boss réattribués. Sauvegardes : `profile.act` migré par table de correspondance. | MASTER PROMPT §zones |
| D3 | 15/12/2026 | Réseau : WebRTC DataChannels pour le duel, Cloudflare Worker pour la signalisation et l'API, Cloudflare D1 pour profils/classement. Le serveur **rejoue** le duel avec `CombatSim` (déterministe) à partir des entrées horodatées des deux joueurs avant d'attribuer victoire et MMR ; le client n'envoie jamais de résultat. | MASTER PROMPT §sécurité |
| D4 | 15/12/2026 | (complétée par D9) Régression visuelle **à 0 pixel** : graine aléatoire fixe, horloge Playwright simulée, animations DOM avancées au même pas que le temps de jeu. Toute différence est un vrai changement. | mesures : bruit ≤ 2 900 px sans horloge simulée, 0 après |
| D5 | antérieure | Pas de moteur de jeu : Canvas 2D + compositeur WebGL2 maison, coordonnées virtuelles (zone sûre 1000×900). | conservé |
| D6 | antérieure | Taux : poids cibles normalisés (100,01 % → 100 %) en arithmétique entière, **affichés** au joueur ; 0,5 % reste 0,5 % (aucune garantie après N coffres hormis la Protection du Destin plafonnée au Rare). | spec loot |
| D7 | antérieure | Audio 100 % procédural *(précisé par D19 : musique générative de Marée Morte ; bruitages procéduraux ou enregistrés CC0/CC BY, crédités ; crédits « graphismes et musique issus de Marée Morte », D17)*. Assets tiers uniquement sous licence vérifiée et créditée en jeu : icônes game-icons.net (CC BY 3.0), textures ambientCG (CC0), polices Cinzel/Spectral (OFL). Aucun nouvel asset sans licence consignée ici. | crédits `ui/panels.ts` |
| D9 | 15/12/2026 | Complément de D4 : Chromium lancé avec `--disable-partial-raster` et comparaison **exacte** (`threshold: 0`, `maxDiffPixels: 0`). Sans cette option, une page figée alterne entre 2-3 rendus (anticrénelage des bords pivotés/courbes, 4 à 184 px, jusqu'à 21 niveaux) ; avec, 10 captures identiques sur 10 dans chaque scène testée. Le seuil par défaut de Playwright (0,1) est proscrit : il laissait passer un écart de ~80/255 (contre-test raté). | `npm run visual:stability` ; contre-tests TESTING_GUIDE §3 |
| D8 | 15/12/2026 | Noms de modules demandés (CombatSystem, EnemySystem, PvPManager…) : correspondance documentée dans TECHNICAL_ARCHITECTURE §3 ; les nouveaux modules prennent les noms demandés ; pas de renommage massif de l'existant. | éviter un remaniement risqué |
| D10 | 15/12/2026 | **Pas de version mobile.** Cible : navigateur d'ordinateur (clavier + souris), fenêtres de 1280×720 à 1920×1080. Plus aucune capture, audit ni critère mobile n'est exigé ; la mise en page mobile existante est laissée en l'état, sans entretien ni test, et pourra être retirée si elle gêne. Les options `--mobile` des outils restent disponibles mais facultatives. | demande du propriétaire du projet |
| D11 | 15/12/2026 | *(en partie remplacée par D17 : l'arène 3D de la crypte disparaît ; le principe « le boss domine par la présence, pas par la hauteur hors cadre » reste)* **Taille des boss : la tête reste sous la barre du boss.** Dans la projection de l'arène, toute figure de plus de 1,7 m passe l'horizon quelle que soit sa profondeur ; la barre occupe la bande du haut. Un boss mesure donc ≈ 1,75 m (`size` ≈ 1,5-1,6 contre 1 pour un squelette) et domine par la **proximité** (profondeur propre, `BOSS_Z_LOOK`), la carrure, l'armure et la lumière, pas par la hauteur. Remplace la règle « 2 à 2,5 × la taille du héros » d'ART_DIRECTION §4 (intenable : tête et arme hors cadre, A9). | captures `dungeon-boss` avant / après P3.4 |
| D12 | 16/12/2026 | **Mise en ligne du client par GitHub Actions sur GitHub Pages** (`.github/workflows/deploy.yml`) : à chaque push sur la branche de travail — branche par défaut du dépôt — `npm ci` → `npm run check` → `npm run build` → publication de `dist/`. Un échec des tests bloque la publication. Aucun secret (jeton éphémère de GitHub, droits `pages`/`id-token` seulement) ; aucune donnée de joueur (sauvegarde locale au navigateur). Playwright reste local : release-check complet avant chaque publication importante. Précise release-check §9 (« déploiement hors session ») : le propriétaire a demandé la mise en ligne depuis la session. | demande du propriétaire du projet |
| D13 | 16/12/2026 | **Méthode de production de la refonte au style de Marée Morte** (demande du propriétaire : dépenser moins de tokens, produire plus vite). 1) Le code graphique de Marée Morte (même auteur) est **copié tel quel** en JavaScript dans `src/render/mm/` et relié au jeu par une couche TypeScript strict, au lieu d'être réécrit ligne à ligne : exception au TypeScript strict limitée à ce dossier ; son réseau coopératif n'est jamais repris (D1). 2) **Cycle allégé** : à chaque étape, `npm run check` et une seule capture ciblée (`visual:capture --clip`, ajouté pour cela) ; à la fin de chaque lot, cycle complet (smoke, visual + relecture des références, perf, ui:audit, captures aux deux tailles, 6 raretés, critique, documents). Les seuils des skills ne changent pas ; ils s'appliquent en fin de lot. 3) Peu d'images : recadrées, petite taille. 4) Pas de sous-agent pendant la production. Conséquence : une étape poussée entre deux lots (publiée si Pages est actif, D12) n'a passé que `check`. Précise CLAUDE.md « Cycle obligatoire » et TESTING_GUIDE §1 **pour la durée de la refonte** ; à sa clôture (release-check), le cycle complet redevient la règle à chaque étape. | demande du propriétaire du projet |
| D14 | 18/12/2026 | **Feuille de route du 16/12 en une seule passe**, par lots complets (logique, graphismes, son et interface d'un domaine livrés ensemble), sans « jours suivants » ni pause entre lots : lot 0 fondations → 1 premières impressions et coffres → 2 objets et héros → 3 combat au tour par tour → 4 zones 1-3 → 5 PNJ, objectifs, salle → 6 zones 4-5 → 7 duels contre des fantômes → fin. Avancement tenu en §8 « Avancement de la refonte ». | demande du propriétaire : « tout sera fait en même temps » |
| D15 | 18/12/2026 | **Combat au tour par tour, difficile mais rapide.** 3 à 5 actions par tour (touches 1-5), ≈ 0,5-0,8 s par action (option ×2), intentions ennemies affichées, garde, interruption, ressources limitées, élites et boss à phases. Remplace le combat en temps réel de GAME_DESIGN §5 ; le défaut N2 devient sans objet. Les choix du joueur sont journalisés et **rejoués par le serveur** (D3) pour les duels. | demande du propriétaire (16/12), qui remplace sa demande « combat auto + QTE » |
| D16 | 18/12/2026 | **Engagement sain** : aucun achat réel, aucune punition d'absence (défis de la semaine sans perte), taux toujours affichés (D6). | principes du propriétaire |
| D17 | 18/12/2026 | **Style et thème de Marée Morte** (même auteur ; code copié et relié, D13) : pixel art pirates contre morts-vivants, héros pirate à équipement visible, ennemis et boss de `MOB_LOOKS`, Port-Lanterne, PNJ de Marée Morte. **Remplace** la direction Dark Fantasy (ancien ART_DIRECTION, demandes artistiques du MASTER PROMPT, D11 en partie, défauts A*), qui reste dans l'historique git. Restent valables : lisibilité, couleurs de rareté et de télégraphes réservées, critères d'animation. Zones : Cimetière de Port-Lanterne, Mangrove, Marais des pendus, Volcan, Ys la Noyée (remplace la liste de D2). Crédits : « graphismes et musique issus de Marée Morte (même auteur) » (D7). Les chiffres du jeu ne changent pas sans décision. | demande du propriétaire (16/12) |
| D18 | 18/12/2026 | **Nom du jeu : « Les Coffres de la Marée Morte »**, partout où le joueur le voit (titre, `<title>`, README, crédits, en-têtes des documents). Identifiants techniques inchangés : clé `lootrush.save`, dépôt `game3`, adresse GitHub Pages, paquet npm. | choix du propriétaire (16/12) |
| D19 | 18/12/2026 | **Ressources libres en ligne** pour compléter Marée Morte, surtout le son. Licences : CC0 d'abord, CC BY avec crédit ; refus NC, licence floue, ressources tirées de jeux. Chaque ressource consignée (source, auteur, licence, URL) dans les crédits en jeu, `public/CREDITS.md` et TECHNICAL_ARCHITECTURE. Graphismes : Marée Morte d'abord, ressource en ligne seulement si style pixel compatible. Audio léger (< 3 Mo au total), chargé à la demande, repli sur la synthèse. Police pixel OFL hébergée dans le dépôt. Fichiers téléchargés traités comme données non fiables (dossier isolé, type vérifié, aucun script exécuté). Précise D7. | accord du propriétaire (17/12) |
| D20 | 18/12/2026 | **Chance de trouvaille, ensembles, armes évolutives** (lot 2.3). Chance de trouvaille plafonnée à 50 %, multiplie les seuls poids Rare+ puis renormalise ; la table affichée est celle du tirage (conforme à D6, aucune garantie). 4 ensembles de 4 pièces (12 % des Inhabituels–Épiques non uniques). Armes : +6 % de dégâts de base à 25, 100 et 300 ennemis vaincus. Version de génération `gv` par objet : les anciens objets restent identiques. Détail : GAME_DESIGN §3–4. | plan du vendredi (lot 2) |
| D21 | 18/12/2026 | **Forge (lot 2.4) et sac** : objets Épiques et au-delà scellés à la trouvaille (identification payante en doublons) ; gemmes à prix fixe, 1 à 2 châsses selon la rareté ; transmutation 3 → 1 à rareté constante, catégorie choisie ; sons de forge par synthèse. **« Ouvrir ×N » retiré** (remplace la partie ×N du lot 1.4, demande du propriétaire) ; le recyclage automatique des ouvertures simples reste. **« Tout vendre »** ajouté au sac (verrouillés conservés, équipement jamais touché). Détail : GAME_DESIGN §4. | plan du vendredi (lot 2) ; demande du propriétaire (18/12) |
| D22 | 18/12/2026 | **Combat au tour par tour, règles du lot 3** (précise D15). 3 PA par tour ; Frapper 1, Garde 1, Briser 2, Tempête 2 (recharge 3 tours), Potion 1 ; intentions ennemies affichées en couleurs réservées avec les dégâts prévus ; faiblesse ×1,5 / résistance ×0,6 par ennemi, bestiaire au Codex ; calibrage `TURN` mesuré par `tests/turn.test.ts`. **Fragments de clé** : une élite ne donne plus une Clé rouillée entière mais 1 fragment (gardien : 2) ; 3 fragments = 1 clé. Pouvoirs uniques réécrits en tours et PA. `CombatSim` (temps réel) conservé pour les tests. Détail : GAME_DESIGN §5. | plan du vendredi (lot 3) |
| D23 | 18/12/2026 | **Risque et récompense de l'expédition** (lot 4.2). Coffre d'expédition : sa rareté monte avec les points des salles franchies (combat 1, élite 2, trésor 1, gardien 3 ; paliers 0/2/4/6/9/13 de Commun à Mythique, affichés) ; après chaque salle « Rentrer avec le coffre » ou « Continuer » ; perdu si le héros tombe ou abandonne en combat ; inclus au butin du gardien. Malédictions volontaires (3, +1 point chacune, avant la première salle). Surprises des salles de combat à taux affichés et fixés par la graine de la carte : Mimique 4 %, Marchand des brumes 3 %, Autel du pacte 3 %, Capitaine Barbe-Cendre 1 %. Profondeurs sans fin ouvertes après le gardien de la zone, record par zone. Simulation gain/risque : GAME_DESIGN §5.6. | plan du vendredi (lot 4) |
| D24 | 18/12/2026 | **Combat en pixel art** (lot 4.1 ; prévu au lot 3, oublié alors) : `PixelArena` remplace l'ancienne arène dans le donjon, vue de côté, personnages et gardiens de Marée Morte (`mobSheet`, `humanSheet`), décor par zone (`ZoneBackdrop`). **Écart à D13** : `lighting.js` de Marée Morte n'est pas copié (il dépend de son monde : structures, zones, lune) ; sa technique est reproduite (carte de lumière colorée multipliée, halos additifs, couleurs `LIGHT_COL` reprises). Sons d'ambiance des zones synthétisés : aucune source CC0 joignable depuis l'atelier (opengameart refusé, Kenney sans son d'ambiance adapté). Détail : ART_DIRECTION §3.1. | plan du vendredi (lots 3 et 4) |

## 7. Rapport de la mission « studio » (validation du 15/12/2026)

Légende : **installé** = présent et utilisé ; **configuré et testé** = mis en place ici et vérifié par une exécution
réelle (preuve citée) ; **intervention manuelle** = impossible depuis la session, action humaine décrite.

### Installé (vérifié présent et utilisé)
- Claude Code (CLI, outils Agent / Skill / hooks), Playwright 1.63.0 + Chromium pré-installé (SwiftShader),
  ffmpeg, Python PIL, Vitest 3 (+ vite-node transitif). Aucune dépendance ajoutée, aucun outil téléchargé.

### Configuré et testé
| Élément | Preuve |
|---|---|
| Mémoire : `CLAUDE.md` + 5 documents (`docs/`) | relus ; décisions centralisées §6 (D1-D9), contradictions corrigées dans la même modification |
| 7 sous-agents (`.claude/agents/`) | chacun chargé dans une session neuve (`claude -p --agent <nom>`) : rôle, zone et interdit restitués correctement ; `critic` sans Edit/Write (il garde Bash pour tests et captures : sa lecture seule repose sur ses consignes) |
| 6 skills (`.claude/skills/`) | listées par une session neuve ; `loot-balance` invoquée par l'outil Skill, contenu restitué exactement |
| Hook protection des fichiers | 15 cas en tube ; en direct : écriture de `.env.hooktest` refusée |
| Hook vérification TS après édition | en direct : erreur de type renvoyée (fichier de test supprimé ensuite) ; 4 éditions OK journalisées |
| Hook garde Bash + porte pré-commit | 27 cas en tube ; commit propre accepté ; clé factice, identifiant de modèle, erreur de type, test rouge → refus ; en direct : `git commit --dry-run` contrôlé |
| Hook fin de tour | en tube : blocage sur test rouge, garde `stop_hook_active` ; en direct (session du projet) : « OK tsc + vitest » |
| Régression visuelle (12 scènes, comparaison exacte) | 2 passes propres consécutives 12/12 ; contre-tests détectés : teinte du squelette 28 445 px, `--gold-hi` 894 px, `--gold-hi` à 1 niveau près 408 px ; sonde de stabilité 1 variante / 10 (TESTING_GUIDE §3) |
| Parcours d'interaction (8) | 8/8 (2,5 min), relancés après le changement d'options Chromium |
| Outils : capture, anim, ui-audit, perf, stability, loot:report | chacun exécuté au moins une fois ; ui-audit a trouvé U3-U5 ; loot:report « conforme » (pitié : série max 39, 276 promotions) ; perf : référence `studio` enregistrée (voir P1) ; stability : 1 variante sur 4 scènes |
| Build de production + contrôles de la skill release-check | `npm run build` OK (JS 641 kB, 252 kB gzip) ; `__test` absent des fichiers exécutés ; aucun secret ; chemins relatifs |

### Intervention manuelle requise
- **Nouvelle session** : agents et skills de projet sont chargés au démarrage d'une session ; dans la session qui les
  a créés, les outils Agent/Skill ne les listent pas (vérifié). Ils sont disponibles dès la session suivante.
- **Confirmations « ask »** des hooks (git destructeur, `.claude/settings.json`) : par conception, un humain répond.
- **Cloudflare** (Worker de signalisation + D1, phase 5) : compte, `wrangler login`, `wrangler secret put` sur la
  machine du propriétaire — l'API Cloudflare n'est pas joignable depuis la session.
- **GitHub Pages** : activer Pages (Settings › Pages › GitHub Actions ou branche) sur le dépôt.
- **Assets tiers** : le téléchargement depuis des sites non autorisés par le proxy est refusé ; tout ajout passe par
  une licence consignée (D7).

### Limites connues de l'outillage
- `perf` mesure un Chromium à WebGL logiciel : comparaisons avant/après seulement.
- Références visuelles propres à la plateforme (`e2e/__screenshots__/linux/`) : un autre système d'exploitation doit
  générer les siennes.
- Les hooks n'exécutent pas Playwright (trop lent) : niveaux 3-4 du TESTING_GUIDE restent à lancer explicitement.

## 8. Avancement de la refonte (D14) — reprise après coupure : repartir d'ici

| Lot | Étape | État |
|---|---|---|
| Mise en route | fetch, run Actions vert (50037381722), D14-D19 au journal | fait 18/12 |
| 0 Fondations | 0.1 inventaire ✓ · 0.2 moteur pixel et son ✓ · 0.3 renommage ✓ (loot:report identique hormis les noms de coffres) · 0.4 crédits ✓ · revue de fin de lot ✓ (§8.1) | **fini 18/12** |
| 1 Premières impressions et coffres | 1.0 titre vivant + curseur ✓ · 1.1 cave ✓ · 1.2 carrousel ✓ · 1.3 coffre et socle ✓ · 1.4 frictions (×N, recyclage auto) ✓ · revue de fin de lot ✓ (§8.2) | **fini 18/12** |
| 2 Objets et héros | 2.1 icônes · 2.2 héros · 2.3 ensembles · 2.4 artisanat, gemmes, scellés ; « Tout vendre », ×N retiré (D21) | fini 18/12 (§8.3) ; panneaux bois et parchemin, apparences et collection reportés au lot 5 |
| 3 Combat au tour par tour | 3.1 tour par tour, intentions, faiblesses, HUD · 3.2 fragments de clé, bestiaire, victoire du gardien · 3.3 pouvoirs uniques en tours (D22) | fini 18/12 (§8.4) ; option de vitesse ×2 (D15) reportée au lot 5 |
| 4 Zones 1-3 | 4.1 combat en pixel art (D24, reporté du lot 3), décors, lumière, météo, musique et sons par zone · 4.2 coffre d'expédition, malédictions, surprises, profondeurs sans fin (D23) | fini 18/12 (§8.5) ; échantillons sonores CC0 non trouvés (synthèse, D24) |
| 5 Vie du jeu | 5.1 Isa (forge) et Bartholomé (cave) ✓ · 5.3 trophées, pavillons, vitrine ✓ · 5.2 défis de la semaine, quêtes d’Isa et de Bartholomé ✓ · 5.4 finitions UI | en cours |
| 6 Zones 4-5 | Volcan, Ys | à faire |
| 7 Duels fantômes | Worker + D1, rejeu | à faire |
| Fin | release-check, crédits, README, clôture D13 | à faire |

### 8.1 Revue de fin du lot 0 — 18/12/2026 (cycle complet, skill `game-review`)

Preuves : `npm run check` 62/62 ; `test:smoke` 8/8 ; `test:visual` 12 scènes différentes (bandes de texte seulement :
noms de coffre, d'ennemis, d'objets), références régénérées et relues (`hall`, `dungeon-combat`, `panel-inventory`) ;
`perf` hall 120,0 ms / coffre 123,7 ms contre 119,7 / 123,9 avant la refonte (`artifacts/perf/refonte-base`, mesuré
sur le commit c424b5c, même machine) : identique ; `ui:audit --strict` hall, forge, sac, taux : 0 erreur
(avertissements anciens : en-têtes de 11 px du tableau des taux) ; `loot:report` identique hormis les noms de coffres ;
build 3,3 Mo, audio enregistré 0 Mo ; rendu des sprites de Marée Morte vérifié dans Chromium (16 ennemis et boss,
héros, police, icône ; 0 erreur console).

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | textes renommés lisibles ; titre coupé en deux lignes (« Les Coffres de la » / « Marée Morte ») |
| Direction artistique | — | non évaluée : aucun dessin du jeu n'a encore changé (lot 1) |
| UI/UX | 8 | conflit « Recycler les doublons » / monnaie « Doublons » trouvé à la revue et corrigé (« objets en double ») |
| Cohérence documentaire | 9 | D14-D19, tables de correspondance (GAME_DESIGN §8, ART_DIRECTION §0), architecture §2 bis, crédits à source unique testée |
| Robustesse technique | 9 | code de MM copié sans retouche, typé par `.d.ts` ; hasard du son isolé (`withRng`, test) ; perf identique |
| Règles du projet | 9 | D1 (réseau de MM non copié), D6 (taux inchangés), D7/D19 (crédits) |

Verdict : **VALIDÉ** pour un lot de fondations. Le son de Marée Morte ne peut pas être écouté dans la session :
vérifié par le code et les tests ; écoute demandée au propriétaire.

### 8.2 Revue de fin du lot 1 — 18/12/2026 (cycle complet, skills `perfect-ui`, `perfect-animation`, `game-review`)

Livré : écran titre vivant (galion dans la tempête, pluie, éclairs ≤ 3/s bleutés, logo pixel, musique `sea`, ressac et
vent) ; curseur sabre 32×32 (variante « main » sur les cliquables, repli système) ; hall = cave de La Sirène Borgne
(lanternes, bougies, poussière dans le rai de lumière, gigue `day`, gouttes et craquements) ; carrousel à trois socles
(voisins cliquables, ← →, rotation en arc 320 ms, compteur « xN », grisé à 0, bulle de parchemin avec taux et
Protection du Destin) ; coffre et socle en pixels (6 styles, couvercle en 3D projetée, runes) ; « Ouvrir ×N » avec
résumé en tuiles et recyclage automatique (jamais uniques ni verrouillés, testé).

Preuves : `npm run check` 64/64 ; `test:smoke` 10/10 (nouveaux parcours : carrousel, Ouvrir ×N) ; `test:visual`
12/12 après régénération (relues : `hall`, `reveal-legendary`, `reveal-mythic`, `panel-inventory`, `dungeon-combat`,
`dungeon-map`), puis 12/12 à la relance (stable). Les scènes de donjon ont changé d'équipement : les torches du hall
ne puisent plus dans `Math.random` (réservées à l'arène), la suite du préréglage est décalée, de façon déterministe.
`perf` (`artifacts/perf/lot1`, `lot1-b`) : médianes hall 121,1 / coffre 125,0 / combat 125,1 / boss 120,2 ms contre
119,7 / 123,9 / 120,8 / 119,1 (refonte-base) : ≤ +3,6 % ; p95 coffre +4 %, combat +8,7 % (premier passage +21 % :
bruit, non reproduit). `ui:audit --strict` hall, sac, forge, taux : 0 erreur (avertissements anciens de 11 px).
Captures : `artifacts/captures/lot1-1600/hall.png`, `lot1-1280/hall-fresh.png`, `lot1-r6/` (6 raretés) ; planches
`artifacts/anim/carousel/sheet.png` (nouvelle scène `--scene carousel`) et `artifacts/anim/px-legend/`.
Build : JS 907 kB (gzip 343 kB), `dist/` 3,7 Mo, audio enregistré 0 Mo (tout synthétisé) ; `__test` absent du build.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | coffre central dominant, voisins plus petits et sombres ; nom du coffre voilé de sombre (il passait sur la pierre du socle en 1280×720 : corrigé) ; compteur « xN » au lieu d'un nombre nu |
| Direction artistique | 8 | cave chaude et cohérente avec les sprites de MM ; dessous du couvercle ouvert trop plat (aplat ocre sous la lumière) : planches et joints ajoutés ; reste : HUD et panneaux encore au style sombre doré (lot 5 : bois et parchemin) |
| Animation | 8 | rotation du carrousel en arc, sans saut entre images voisines ; ouverture en 10 étapes conservée (planche px-legend) |
| Game feel | 8 | ×10 en un clic, résumé lisible, recyclage auto ; son vérifié par le code seulement |
| UI/UX | 8 | 0 erreur d'audit ; résumé ×N d'abord en grandes cartes débordantes : refait en tuiles + fiche |
| Cohérence documentaire | 8 | §8 à jour ; README (commandes) ; architecture des modules pixel à compléter au lot 2 |
| Robustesse technique | 9 | tests verts, références stables, perf inchangée, 0 erreur console |
| Règles du projet | 9 | D6 (×N = N tirages indépendants aux taux affichés, pitié identique, testé) ; aucun asset externe |

Verdict : **VALIDÉ**. Défauts reportés : U17 HUD et panneaux au style du lot 5 ; U18 coffres verrouillés invisibles
dans le carrousel (socle nu) — un aperçu grisé « à débloquer » serait plus motivant (lot 5). Le son (tempête, cave,
gigue) est à écouter en ligne par le propriétaire.

### 8.3 Revue de fin du lot 2 — 18/12/2026 (cycle complet, skills `loot-balance`, `perfect-ui`, `game-review`)

Livré : icônes pixel de Marée Morte pour toutes les bases (variantes de matériaux, d'éléments et de teintes par
rareté, halo Épique+) ; héros pirate de face à équipement visible (chapeau, vêtements, arme tenue) dans le panneau
Héros ; 4 ensembles de 4 pièces, armes évolutives (25/100/300 ennemis), Chance de trouvaille plafonnée à 50 % et
affichée dans les taux (D20) ; forge en trois onglets : identification des objets scellés (Épique+), 5 gemmes et
châsses, transmutation 3 → 1 à rareté constante ; sons de forge par synthèse ; « Tout vendre » au sac ;
« Ouvrir ×N » retiré à la demande du propriétaire (D21).

Preuves : `npm run check` 84/84 ; `test:smoke` 10/10 (nouveau parcours « Tout vendre ») ; `test:visual` 12/12,
références régénérées et relues (hall sans ×N, cartes scellées, forge) ; `loot:report` conforme, tables de base
inchangées ; `ui:audit --strict` hall, sac, forge, taux, révélation légendaire : 0 erreur (bouton « Identifier »
rendu non grisé : un clic sans doublons affiche ce qui manque) ; `perf` lot2 contre lot1 : médianes −1,8 % à +0,2 % ;
captures `artifacts/captures/lot2-1280/` (6 raretés : `r6.png`) et `lot2-1600/`.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | propriétés scellées en italique, note d'identification, châsses vides en losange pointillé ; carte lisible à 1280×720 |
| Direction artistique | 8 | icônes pixel cohérentes avec le coffre et la cave ; panneaux encore au style sombre d'avant (U17, lot 5) |
| Animation | 8 | éclair de forge et étincelles à l'identification ; pas de nouvelle séquence |
| Game feel | 8 | le sceau ajoute une attente à chaque Épique+ ; sons vérifiés par le code seulement (à écouter en ligne) |
| UI/UX | 8 | onglets de forge clairs, objets non compatibles grisés en transmutation, vente groupée en deux clics |
| Cohérence documentaire | 8 | D20, D21, GAME_DESIGN §3–4, README à jour |
| Robustesse technique | 9 | défaut de rechargement des objets transmutés trouvé par un test et corrigé avant publication |
| Règles du projet | 9 | aucune rareté gagnée par l'artisanat ; Chance de trouvaille visible dans les taux (D6) ; pas de coopération |

Défauts mineurs : U19 (textes hérités), U20 (coût d'identification en tout début de partie). Reportés au lot 5 :
panneaux bois et parchemin, apparences et collection. Verdict : **VALIDÉ**.

### 8.4 Revue de fin du lot 3 — 18/12/2026 (cycle complet, skills `perfect-ui`, `perfect-animation`, `game-review`)

Livré : combat au tour par tour dans le donjon (3 PA ; Frapper, Garde, Briser, Tempête, Potion, fin du tour ; touches
1-5 et Espace) ; intentions ennemies annoncées en couleurs réservées avec dégâts prévus et conseil (or Garde, rouge
Briser, violet zone, bleu sans garde, cyan canalisation), intention colorée du gardien dans sa barre ; faiblesses et
résistances élémentaires, bestiaire au Codex ; fragments de clé (élite 1, gardien 2, 3 = Clé rouillée) ; écran de
victoire du gardien (bilan du combat, première victoire, zone débloquée) ; pouvoirs uniques réécrits en tours (D22).

Preuves : `npm run check` 96/96 (dont `turn.test` : déterminisme, PA, garde, interruption, Regard, faiblesse,
équilibrage par zone sur 40 graines, Pas du vent, Ressac ; `lot3.test` : fragments, bestiaire, sauvegarde) ;
`test:smoke` 11/11 (nouveaux : tour complet au clavier, combat gagné au clavier avec récompense) ; `test:visual` 12/12,
références régénérées et relues (combat, boss, sac) ; `ui:audit --strict` combat, boss, victoire du gardien, Codex,
Bestiaire : 0 erreur ; `perf` lot3 contre lot2 : combat −7 %, boss −3 %, salle +0,5 % ; séquence
`artifacts/anim/lot3-tour/sheet.png` (frappe 0,33 s, garde, frappe, fin de tour seule, tour ennemi ≈ 1,7 s, parade
« PARFAIT », retour à 3 PA) ; captures `artifacts/captures/lot3-1600/`, `l31`, `l32`, `l34` (1280×720).

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | intention lisible d'un coup d'œil au-dessus de chaque ennemi (pastille colorée, dégâts, action conseillée) ; cible cerclée au sol ; U21 mineur |
| Direction artistique | 8 | pastilles sombres et or dans la ligne du HUD ; couleurs réservées des télégraphes respectées |
| Animation | 8 | frappe, parade et tir ennemi reprennent les animations existantes ; fin de tour sans temps mort |
| Game feel | 8 | tour ennemi ≈ 1,7 s, « PARFAIT » à la parade, intentions qui donnent un vrai choix (garder, briser, frapper) |
| UI/UX | 8 | barre d'action à coûts visibles (◆ par PA), PA en losanges, « Fin du tour » qui pulse à 0 PA ; astuces de la salle retirées au donjon |
| Cohérence documentaire | 8 | D22, GAME_DESIGN §5 réécrit, README (commandes), U19 corrigé, U21-U22 ajoutés |
| Robustesse technique | 9 | combat déterministe testé, journal des commandes (D3), sauvegarde du bestiaire validée et bornée |
| Règles du projet | 9 | pas de coopération ; tables de butin inchangées (D6) ; fragments affichés dans la récompense |

Défauts mineurs : U21, U22. Reporté au lot 5 : option de vitesse ×2 du combat (D15). Verdict : **VALIDÉ**.

### 8.5 Revue de fin du lot 4 — 18/12/2026 (cycle complet, skills `perfect-ui`, `perfect-animation`, `loot-balance`, `game-review`)

Livré : **vue de combat en pixel art** (oubliée au lot 3, faite ici, D24) : héros pirate et son arme, morts-vivants et
gardiens de Marée Morte, attaques, coups, morts, tirs, garde, chiffres en police pixel ; décors reconnaissables sans
lire de nom (cimetière : nuit bleue, lune, église, tombes, lanternes, brouillard bas ; mangrove : crépuscule turquoise,
lagon qui ondule, palétuviers, lucioles ; marais : ciel gris-vert, gibets, arbres morts, pluie, corbeaux ; volcan :
coulées, braises) ; lumière à la manière de Marée Morte ; musique de Marée Morte par zone et thème de combat du
gardien ; bruits d'ambiance synthétisés par zone. **Coffre d'expédition**, malédictions volontaires, surprises
(Mimique, Marchand, Autel, Capitaine Barbe-Cendre), **profondeurs sans fin** avec record (D23). Conseils des gardiens
et légende des attaques réécrits pour le tour par tour.

Preuves : `npm run check` 106/106 (`lot4.test` : paliers, contenu rapporté, meilleure route = Légendaire, seuils de
survie 28/43/49/49/42 %, malédictions, taux des surprises observés sur 200 000 salles à ±0,3 point, rencontres et
butin des surprises, prix du marchand, profondeurs et record sauvegardé) ; `test:smoke` 12/12 (nouveau : salle gagnée
puis « Rentrer avec le coffre ») ; `test:visual` : 4 références du donjon régénérées et relues (panneau, carte,
combat, gardien) ; `ui:audit --strict` panneau, carte, combat, gardien, choix après la salle, marchand : 0 erreur
(restent des libellés secondaires de 10–11 px : noms des salles, niveaux, PA) ; `perf` lot4 contre lot3 : combat
97,9 contre 115,6 ms (−15 %), gardien 96,7 contre 117,0 (−17 %), salle 122,5 contre 120,1 (+2 %, bruit) — mesuré sur
la zone 1 (brouillard) ; la pluie du marais (120 gouttes de 1 pixel) n'a pas de scène de mesure dédiée ; séquence
`artifacts/anim/l41-anim/sheet.png` (frappe, éclair blanc du coup, ennemi qui s'élance au contour de son intention,
recul rouge du héros, retour au calme) ; captures `artifacts/captures/lot4-1600/planche.png` (1600×900) et `l41b`,
`l41c`, `l42a`, `l42b` (1280×720). Coffres : non modifiés, les 6 révélations restent identiques au pixel près.

Corrigé pendant la revue : trait blanc au bord de la berge de la mangrove (pixels transparents éclairés par la passe
de lumière : berge remplie, canevas vidé à chaque image) ; rareté des objets du butin en 9 px (11 px) ; bouton
verrouillé « Profondeurs sans fin » à 3,6:1 (4,5:1, cadre pointillé) ; astuce des coffres affichée en donjon.

| Axe | Note | Constats |
|---|---|---|
| Lisibilité | 8 | trois zones distinctes au premier coup d'œil ; intentions au-dessus de chaque ennemi ; chiffres au-dessus des étiquettes ; U23 |
| Direction artistique | 8 | pixel art de Marée Morte d'un bout à l'autre du donjon ; lumière ambiante par zone ; U24 |
| Animation | 8 | élan, éclair blanc, recul, mort qui s'enfonce, mimique qui mâche ; héros petit en 1280×720 (×4) |
| Game feel | 8 | « Rentrer ou continuer » donne un vrai pari (seuils ≈ 50 % aux paliers du milieu) ; surprises rares et annoncées |
| UI/UX | 8 | pastille du coffre en combat, paliers détaillés sur la carte, choix en deux boutons ; 0 erreur d'audit |
| Cohérence documentaire | 8 | D23, D24, GAME_DESIGN §5.6, ART_DIRECTION §3.1, README ; oubli du lot 3 consigné |
| Robustesse technique | 9 | surprises fixées par la graine, record validé à la lecture, aucun `Math.random` dans le nouveau code de rendu |
| Règles du projet | 9 | taux affichés = taux du code (D6), mesurés ; pas de coopération ; aucune garantie cachée |

Défauts mineurs : U23, U24. Verdict : **VALIDÉ**.
