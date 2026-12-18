# Les Coffres de la Marée Morte — Direction artistique

> Propriétaire : agent `art-director`. Toute image produite se juge contre ce document, **sur capture réelle**.
> Style : **Dark Fantasy cinématographique stylisé** — lisible comme un jeu d'action, riche comme une illustration.

> **D17 (18/12/2026) : la direction Dark Fantasy ci-dessous (§1 à §5, critères A*) est remplacée par le style de
> Marée Morte (§0).** Elle reste lisible ici et dans l'historique git. Restent valables : §2 (couleurs de rareté et de
> télégraphes réservées), les principes de lisibilité de §6 et les critères d'animation de §7. ART_DIRECTION sera
> réécrite au fil des lots ; en cas de doute, §0 et le journal font foi.

## 0. Style Marée Morte (D17) — sources de chaque élément (inventaire du lot 0.1)

Pixel art dessiné par le code (`pixel.js` : `PB`, rampes, contours automatiques, lumière en haut à gauche),
personnages de 20×28 px, affichés à **échelle entière** sans lissage (`imageSmoothingEnabled = false`).

### 0.1 Fichiers de Marée Morte copiés tels quels (D13)

| Fichier MM | Dans le jeu | Sert à |
|---|---|---|
| `client/render/pixel.js` | `src/render/mm/client/render/` | moteur de dessin pixel |
| `sprites-chars.js` | idem | héros pirate (`humanSheet`), ennemis et boss (`MOB_LOOKS`, `mobSheet`), perroquet, portraits |
| `weapons.js` | idem | armes (familles × matériaux) : icônes et armes tenues |
| `sprites-items.js`, `sprites-mounts.js` | idem | icônes d'objets (tenues, bijoux, chapeaux) |
| `sprites-env.js` | idem | palettes `STONE/WOOD/IRON/GOLD/BONE/LEAF`, coffres, mobilier, bâtiments |
| `ui-art.js`, `font.js` | idem | cadres, parchemin, planches, police pixel du logo |
| `ships.js`, `sprites-port.js`, `sprites-volcan.js` | au lot qui s'en sert (1.0, 6) | navire de l'écran titre, port, volcan |
| `lighting.js` | **non copié** (écart D24) : lié au monde de MM ; technique reproduite dans `src/render/pixel/PixelArena.ts` (§3.1) | lumière colorée |
| `client/music.js`, `client/audio.js` | `src/audio/mm/client/` | musique générative, bruitages synthétisés |
| `shared/rng.js` | `src/render/mm/shared/`, `src/audio/mm/shared/` | hasard déterministe dont dépendent les fichiers ci-dessus |
| `townsfolk-lines.js` | lot 5 | répliques des PNJ |

Jamais copiés : `peernet.js`, `roomnet.js`, `net.js` (D1), le serveur, les scripts de MM.
Couche TypeScript strict qui les relie : déclarations `*.d.ts` à côté des copies, `src/render/pixel/` (dessin),
`src/audio/AudioManager.ts` (son).

### 0.2 Son et musique

| Moment | Source |
|---|---|
| Musique : titre / mer | MM `music.js`, thèmes `sea`, `naval` |
| Musique : cave et taverne | MM `music.js`, thèmes `day`, `fete` |
| Musique : combat / boss | MM `music.js`, thèmes `naval`, `epic`, `boss` |
| Musique : zones | MM `night`, `swamp` (ambiances) ; thèmes par zone au lot 4 |
| Bruitages de base | MM `audio.js` : `slash hit crit shot musket boom coin creak chest unlock forge victory roar splash…` |
| Coffre : serrure, couvercle, pièces, cloche de bord | enregistrements CC0 (Kenney *RPG Audio*, *Casino Audio*, *Impact Sounds* ; OpenGameArt CC0) ; repli MM |
| Forge : enclume, braise, soufflet | enregistrements CC0 (Kenney *RPG Audio*, OpenGameArt) ; repli MM `forge` |
| Combat : sabre, pistolet, os | enregistrements CC0 (Kenney *Impact Sounds*, OpenGameArt) ; repli MM |
| Ambiances : vagues, vent, pluie, eau, insectes, lave | enregistrements CC0 (OpenGameArt) ; repli MM (bruit filtré, `rain`, `thunder`) |
| Interface : bois, parchemin, pièces | Kenney *Interface Sounds* / *RPG Audio* (CC0) ; repli MM `click`, `paper`, `coin` |

### 0.3 Polices

Logo et grands titres : police pixel de MM (`font.js`, dessinée par le code). Étiquettes, titres de fenêtres, onglets,
monnaies, noms des PNJ, HUD de combat : **Pixelify Sans** (SIL OFL 1.1, `src/assets/fonts/pixelify-latin.woff2`,
licence dans `public/licences/`), retenue au lot 5.4 après capture en 1280×720 (D26) ; texte courant : Spectral
(lisible, l'audit ne prouve pas mieux) ; Cinzel reste en police de secours et pour les noms d'objets.

### 0.4 Manques à combler

| Manque | Solution | Licence |
|---|---|---|
| Gants, targe | dessinés dans le style (`pixel.js`) | — (code du projet) |
| Socle de coffre sculpté, runes | dessiné dans le style | — |
| Curseur crochet / sabre | dessiné dans le style | — |
| Bruitages enregistrés (coffre, forge, combat, interface) | Kenney, OpenGameArt | CC0 (CC BY crédité si besoin) |
| Ambiances enregistrées | OpenGameArt | CC0 / CC BY |
| Police d'étiquettes | Google Fonts | OFL |
| Particules | dessinées par le code (`ParticleSystem` existant, sprites `pixel.js`) | — |

## 1. Palette maîtresse

| Rôle | Nom | Valeur | Jeton existant |
|---|---|---|---|
| Fond, vide, ombres profondes | Noir profond | `#07060a` | `--bg` |
| Pierre, panneaux, métal sombre | Anthracite | `#1c1b20` → `#2b2a30` | `--panel-a/b` (approché) |
| Métal ancien, cadres, ornements | Bronze ancien | `#8a5a2e` → `#b07a3e` | (à créer : `--bronze`) |
| Accents nobles, titres, liserés | Or patiné | `#d6a44c` / clair `#f6dc98` / sombre `#6b4c1c` | `--gold`, `--gold-hi`, `--gold-lo` |
| Danger, sang, menace | Rouge sombre | `#8a1424` | `--blood` |
| Magie, Néant, mystère | Violet mystique | `#3a1d55` (fond) · `#b06bff` (lueur) | `--violet` |
| Clair de lune, froid, magie arcanique | Bleu froid | `#4a7bff` · `#7fd3ff` | `--electric` (proche) |
| Texte | Parchemin | `#e9e1d2` / atténué `#a69a88` / discret `#6d6458` | `--ink*` |

Règles : 70 % de valeurs sombres, 25 % de tons moyens désaturés, **5 % d'accents** saturés réservés à ce qui
compte (loot, télégraphes, PV, interactions). Jamais de blanc pur ni de noir pur en grande surface.

## 2. Langages de couleur réservés (ne jamais réutiliser ailleurs)

- **Raretés** : Commun `#cfc6b4` · Inhabituel `#4fe07a` · Rare `#3d8cff` · Épique `#b552ff` · Légendaire `#ffb21e` · Mythique `#ff2d55`.
- **Télégraphes de combat** : or `#ffcf5a` parer · rouge `#ff3b30` esquiver · violet `#b06bff` tous couloirs · bleu `#4a7bff` punir.
- Un élément de décor ne prend jamais une couleur de rareté ni de télégraphe saturée.

## 3. Lumière et atmosphère

- Deux sources dominantes par scène : **chaude** (torches, braseros, `#ff9a3c`) et **froide** (lune, magie, `#7fd3ff`).
- Ombres de contact sous chaque personnage ; personnages détachés du fond par un contre-jour discret (rim light).
- Profondeur : brume basse, poussière en suspension, fond plus sombre et moins contrasté que le premier plan.
- Bloom réservé aux sources émissives (feu, magie, loot) ; jamais sur l'UI textuelle.
- Chaque zone a sa signature lumineuse (cf. GAME_DESIGN §6) sans casser la palette maîtresse.
- Arène (P2.5) — réglages établis sur captures :
  - **contre-jour de lune** sur chaque ennemi : bande froide (`rgb(165,218,255)`, intensité 0,45, ≈ 1,7 cm à
    l'échelle de la figure) sur les bords tournés vers le haut et vers le rai central ; c'est lui qui détache la
    capuche de l'archer du fond noir. Le héros garde son contre-jour chaud (torches devant lui) ;
  - **ombre de contact** douce (cœur sombre sous les pieds, bord fondu), jamais un disque plat ;
  - **ombres portées des torches** : une par torche, à l'opposé de la flamme, floues et faibles (les torches éclairent
    surtout le mur, la lune éclaire le couloir) ;
  - **halo de télégraphe** : flaque de la couleur du télégraphe au pied de l'attaquant, en plus du couloir menacé
    (la menace part de lui) ; il ne masque jamais l'ombre de contact.
- Personnages dans la lumière de la salle (P3.7) — un ennemi ne doit pas paraître éclairé « en studio » :
  - **jambes dans l'ombre du sol** : assombrissement de 62 % aux pieds, fondu à mi-cuisse ; le crâne et le torse restent
    les zones les plus claires (lecture de la silhouette intacte) ;
  - **flanc tourné vers la torche** teinté chaud (`#ff9648`), d'autant plus que la torche est proche et vive (il suit
    son scintillement) ; l'ennemi du centre reçoit les deux torches, plus faiblement ;
  - le héros garde son contre-jour chaud propre (torches devant lui) ; rien de tout cela en qualité basse.

### 3.1 Scène de combat en pixel art (lot 4, D24)

- Toile d'art ≈ 320×180, agrandie par un entier (×4 en 1280×720, ×5 en 1600×900), jamais lissée.
- Lumière à la manière de Marée Morte : **carte de lumière** remplie de la couleur ambiante de la zone puis éclaircie
  par des halos colorés (lanternes, lune, lucioles, braises, couleurs `LIGHT_COL`), **multipliée** sur l'image ;
  halos additifs discrets par-dessus pour les sources vives. Un projecteur chaud et doux au centre de la scène garde
  les combattants lisibles même dans le marais.
- Signature par zone (reconnaissable sans lire) :

| Zone | Ciel et ambiance | Décor | Météo |
|---|---|---|---|
| 1 Cimetière | nuit bleue, lune pleine | église, grilles, tombes, lanternes chaudes | brouillard bas qui dérive |
| 2 Mangrove | crépuscule turquoise | lagon, palétuviers sur racines, berge | lucioles vertes, ondes sur l'eau |
| 3 Marais | ciel gris-vert couvert | arbres morts, gibets, roseaux | pluie fine, brume verte, corbeaux |
| 4 Volcan | rouge sombre, panache de cendre | cône et coulées, lac et rivière de lave, roches noires | braises qui montent, cendre grise qui tombe, chaleur qui fait onduler le décor au-dessus de la lave |
| 5 Ys la Noyée | eau bleu-vert, surface claire qui ondule en haut | cité engloutie (cathédrale, rosace, clocher et sa cloche), ruines, épave, ancre, algues, coraux, cloche tombée | bulles qui montent, rayons de la surface qui respirent |

- Étiquettes (barre de vie, nom, intention, faiblesse) et chiffres dessinés à la résolution de l'écran, au-dessus de la
  lumière ; les chiffres passent au-dessus des étiquettes.
- Décor et lumière ne prennent **aucun** hasard non déterministe (graines fixes) : la scène figée donne la même image.

## 4. Personnages et créatures — fin des « mannequins »

Exigence : un personnage se reconnaît **à sa silhouette seule** (test : remplir en noir, doit rester identifiable).
- **Squelette** : crâne avec orbites, pommettes et mâchoire séparée ; colonne vertébrale segmentée ; cage thoracique
  (côtes courbes, sternum) ; bassin ; clavicules et omoplates ; os longs avec épiphyses (renflements articulaires) ;
  mains et pieds lisibles ; os ivoire patiné (`#d8d0bc` → ombres brun-gris), fissures, restes d'armure / tissu.
  Interdit : membres en traits uniformes, articulations absentes, « assemblage de bâtons ».
  Mis en œuvre dans `src/render/SkeletonArt.ts` (vue de face) : radius + ulna et tibia + fibula toujours en
  deux os ; os longs étranglés au milieu, condyles aux genoux et coudes ; os plus sombres vers les pieds (loin des
  torches) ; les restes ne cachent jamais l'anatomie clé (pagne noué sur **une** hanche, bassin visible ; pas de
  baudrier sur le sternum) ; l'armé se lit sur la pose (lame levée, buste enroulé, mâchoire ouverte) avant le
  halo de la pointe. Contrôle : `npm run visual:sheet -- --subject skeleton`.
- **Archer squelette** (`src/render/SkeletonArcher.ts`, même anatomie via les primitives de `SkeletonArt`) : silhouette
  opposée à celle du guerrier — arc recourbé presque aussi haut que lui (bois sombre renforcé de lames d'os, pointes
  en os), capuche pointue anthracite à pèlerine dentelée **ouverte en V** (sternum et cage visibles), carquois dorsal
  dont seuls l'embouchure de bronze et les empennages rouge sombre dépassent de l'épaule. Posture de tir de trois
  quarts : bras d'arc tendu vers la cible, coude de traction levé, pied avant ouvert. La capuche projette une ombre
  sur la voûte du crâne : les yeux ressortent. Le tir se lit sans halo : main au carquois → encoche → traction
  jusqu'à la mâchoire, **tenue** à pleine traction, lâcher (corde qui vibre, main rejetée en arrière) ; le halo de la
  pointe (couleur de l'ennemi) monte avec la traction. Salve : plusieurs flèches encochées en éventail. L'archer
  se tourne vers sa cible (orientation miroir, éclairage toujours en haut à gauche). Contrôle :
  `npm run visual:sheet -- --subject archer`.
- **Brute d'ossuaire** (`src/render/BruteArt.ts`, primitives de `SkeletonArt`, défaut A10) : silhouette opposée aux
  deux squelettes — **triangle inversé** : épaules haussées plus hautes que la base du cou (omoplates sombres qui
  donnent la masse du haussement), crâne enfoncé entre une épaulière de fer à gauche et une grappe de crânes à droite,
  cage en tonneau qui s'affine vers le bassin, bras qui pendent jusqu'aux genoux, jambes courtes et arquées. Os **en
  faisceaux** : chaque humérus et chaque fémur est doublé d'un os plus fin lié par un cerclage de fer ; radius + ulna et
  tibia + fibula toujours en deux os. Cage bourrée d'ossements sombres où couve une braise de la couleur de l'ennemi
  (discrète au repos, avivée par l'armé) ; une côte brisée ; chaîne pendue au collier **sur le flanc** (le sternum reste
  visible). Côtes du bas et flanc droit plus sombres (torche en haut à gauche). Fer gris sombre (`IRON`), distinct de la
  rouille brune du squelette. Arme : fémur de géant clouté, tête fémorale en pommeau, dessiné en coordonnées de scène
  (la lumière ne tourne pas avec la massue). Coup : massue levée au-dessus du crâne (derrière lui), tête embrasée à la
  couleur de l'ennemi, puis abattue devant lui avec une **traînée** de poussière d'os en croissant effilé (premières
  images du coup seulement). Mort : genoux qui cèdent, assis, buste couché à gauche, crâne qui roule, massue à plat.
  Contrôle : `npm run visual:sheet -- --subject brute`, `npm run visual:capture -- --only dungeon-act1`.
- **Nécromancien** (`src/render/NecroArt.ts`, primitives de `SkeletonArt`, défaut A10) : seul ennemi **vêtu** de l'acte 1,
  silhouette en cône — grande capuche, robe évasée au bas déchiqueté qui effleure le sol (il flotte de quelques
  centimètres), bâton plus haut que lui à gauche. Le mort-vivant se lit dans les ouvertures : crâne au fond de la
  capuche (bord de capuche qui ombre la voûte, yeux à la couleur de l'ennemi), cage et sternum dans l'échancrure en V,
  avant-bras en deux os et mains d'os hors des manches. Manches **en cloche** : étroites à l'épaule, larges au revers, le
  bord inférieur pend en pointe (d'autant plus que le bras se lève). Robe à la teinte de l'ennemi (très sombre, éclaircie
  vers la torche), étole rouge sombre (`CLOTH`), ceinture de corde avec crâne et os en talismans ; broderie discrète
  (deux filets et glyphes espacés à l'ourlet, glyphes sur l'étole) à la couleur de l'ennemi. Signature lumineuse : la
  flamme dans la **lanterne de côtes** au sommet du bâton, toujours visible, avivée par l'armé. Coup : main droite levée,
  paume ouverte où l'énergie se rassemble (halo et trois éclats qui tournent), puis bras projeté vers la cible avec un
  anneau de lâcher ; le trait part de la paume (`necroPalm`). Canalisation : main levée haut, cercle runique au sol et
  âmes qui montent. Mort : la robe se vide et s'étale en tas d'étoffe, la capuche se ferme et bascule sur le côté, le
  crâne en sort en roulant, le bâton tombe, la flamme s'éteint. Contrôle : `npm run visual:sheet -- --subject necro`.
- **Héros** : proportions héroïques (≈ 7 têtes), visage ou heaume lisible, matériaux distincts (cuir, bronze, tissu),
  arme à l'échelle réelle, équipement porté visible (casque, armure, bouclier changent l'apparence).
  Mis en œuvre dans `src/render/HeroArt.ts` (squelette 2D articulé, vue de dos de trois quarts) ; règles :
  la **matière vient du type d'objet** (cuir, écailles de bronze, lamelles, plaques, cotte, robe), la **rareté
  n'apparaît qu'en accents** (incrustations, halo de lame) — jamais l'armure repeinte aux couleurs de rareté ;
  le métal d'un unique est **patiné vers l'acier** (sa teinte reste reconnaissable sans virer au bonbon) ;
  halos et traînées sont dessinés **hors silhouette** ; cape asymétrique sur l'épaule gauche, qui laisse lire
  l'armure du dos ; parade : bouclier levé dégagé à gauche de la tête (vu de dos, un bouclier tenu droit devant
  serait caché par le corps). Contrôle : `npm run visual:sheet` (planche poses × tenues × silhouettes).
- **Ennemis** : chaque type a une silhouette propre (gabarit, posture, arme, accessoire) — pas une recoloration.
- **Boss** : ~~2 à 2,5 × la taille du héros~~ (remplacé par D11) — ≈ 1,75 m, la tête **sous la barre du boss** ; il domine
  par la proximité (profondeur propre), la carrure, l'armure et la lumière ; élément de signature (couronne, ronces,
  trident…), phases visibles, une pose d'armé distincte par attaque.
- **Gardien des Ossuaires** (boss de l'acte 1, `src/render/WardenArt.ts`, primitives de `SkeletonArt`, défaut A9) :
  chevalier mort-vivant, même anatomie que le squelette guerrier, ≈ 1,56 fois sa taille, sous une armure funéraire
  **incomplète** de bronze patiné — reflet en bande en haut à gauche, creux qui virent au vert-de-gris (jamais en
  aplat). Pièces : heaume ouvert à nasal et couvre-joues, couronne de phalanges ; gorgerin ; cuirasse brisée sur le flanc
  gauche, la cage visible à droite où brûle une âme froide (couleur de l'ennemi) ; épaulières en coque et deux lames
  courbes — haute-pièce dressée contre le cou côté épée, petit crâne riveté de l'autre (des pointes d'os en éventail se
  lisaient comme une main levée) ; canons d'avant-bras ; braconnière et tabard rouge sombre aux os croisés, anneau de
  clés ; cuisses nues, genouillères, grèves galbées, solerets ; cape anthracite en lambeaux irréguliers. Espadon à
  garde en croix (quillons droits à boutons), poignée de cuir, pommeau à gemme d'âme ; runes de la lame embrasées à
  l'armé. Repos : épée plantée devant lui, mains sur la poignée. Armés : **taille** (parable) — lame basse et
  horizontale ramenée à droite ; **couperet** (à esquiver) — lame en travers des épaules derrière la nuque, poings à
  gauche du crâne, pointe au-delà de l'épaulière droite ; **fracas** (zone) — épée soulevée pointe en bas devant la
  poitrine, puis plantée (fissures d'âme). Rien ne monte au-dessus de la couronne. Phase 2 : flammes d'âme sur la
  couronne. Mort : genoux qui cèdent, buste qui bascule, heaume qui roule, épée à plat, tas d'armure. Contrôle :
  `npm run visual:sheet -- --subject warden`, `npm run visual:capture -- --only dungeon-boss`.
- Lisibilité de jeu : l'attaque en préparation se lit sur la **pose** avant le halo de télégraphe.

## 5. Décors

- Catacombes : colonnes, arches gothiques, niches à ossements, tombeaux, dalles usées, toiles, torches murales.
- Matériaux : pierre (anthracite, joints sombres, usure sur les arêtes), bronze terni, bois noirci, tissus déchirés.
- Composition : le couloir de combat reste dégagé et contrasté ; le décor encadre, ne concurrence pas.
- Crypte de l'arène (P2.4, `render/CryptDecor.ts`) — règles établies sur captures :
  - une **baie ogivale sombre derrière chaque couloir d'ennemis** : l'os ivoire se détache sur le noir ; jamais un
    pilier ou une colonne pleine derrière un ennemi ;
  - aucun élément de premier plan entre la caméra et les combattants (les colonnes de premier plan lisaient comme des
    dalles noires) ; le cadre vient des côtés (enfeus à sarcophage, ossuaires) ;
  - torches sur les pilastres de l'arcade, hors des cartes du HUD en 1280×720 ; suie au-dessus de la flamme ;
  - ossuaires des bords atténués (× 0,6) : décor de fond, pas de seconde lecture de crânes à côté des squelettes ;
  - ossements épars **asymétriques** (crâne penché, fémur, côtes) — jamais de « tête de mort et os croisés » ;
  - brume basse en 3 couches au pied du mur, rai de lune froid sur le couloir central (respiration lente).
- Sol de l'arène (P3.6, `render/FloorTexture.ts`, défaut A8) — dalles **peintes en code** au démarrage, pas de photo :
  - grandes dalles (≈ 0,6 × 0,8 m) en quinconce, rangées de hauteurs inégales, posées légèrement de travers ;
  - anthracite chaud, d'une dalle à l'autre ± 20 % de valeur ; marbrure, suie, salpêtre pâle ; **aucune mousse verte** ;
  - usure : arêtes arrondies, coins et bords ébréchés, fissures parfois ramifiées, piqûres ; crasse en dégradé le long
    des joints (jamais un liseré net qui dessinerait un cadre) ;
  - le relief vient d'une **carte de hauteur** dont dérivent les normales et l'occlusion des joints : la lumière des
    torches accroche les arêtes et les dalles tassées ; clarté moyenne de l'albédo ≈ 100 (sRGB), le sol reste plus
    sombre que les combattants.

## 6. Interface

- **Bois et parchemin** (lot 5.4, D26 ; remplace « anthracite et or ») : les panneaux sont des planches sombres de
  `ui-art.js` (texture 64 × 32) sous un voile brun foncé, encadrées du cadre de Marée Morte (48 × 48, tranche 16,
  `border-image`) ; l'en-tête des fenêtres est une bande de parchemin à l'encre brune ; HUD, bulles et notifications :
  liseré fin de 3 px + filet laiton. Un pixel d'art = 2 px CSS. Bulles des PNJ et du coffre : parchemin clair, encre
  #2a1a0c, toujours avec une couleur de fond de secours (l'audit et les lecteurs l'exigent).
- Typographie : **Pixelify Sans** (titres de fenêtres, onglets, étiquettes, monnaies, HUD), **Spectral** (texte),
  **Cinzel** (noms d'objets, secours). Pas d'autres familles.
- Hiérarchie : 1 action principale par écran, visible en 1 seconde ; chiffres importants en or clair.
- Lisibilité : contraste texte ≥ 4,5:1 ; cible cliquable ≥ 24 px ; lisible dès 1280×720 (pas de mobile, D10) ; rien ne masque le héros
  ni les télégraphes pendant un combat.
- Combat (P2.7) : la scène occupe le centre ; l'interface vit dans les marges. Bande du haut : plaque du joueur à
  gauche, bannière de combat au centre, ressources à droite ; colonne de droite : conseil du tutoriel ; colonne de
  gauche : notifications ; bas : barre de vie à gauche des boutons. Dans l'arène : nom de l'attaque au-dessus du nom
  de l'ennemi, consigne (PAREZ / ESQUIVEZ) à côté du héros, dans son couloir, jamais sur un ennemi.
  Combat de boss (P3.4) : la barre du boss prend la bande du haut (nom, barre, nom de l'attaque en cours), sur une
  ligne à toutes les tailles (le titre du boss s'efface sous 1440 px) ; les annonces (phase, alertes) prennent la place
  du nom dans cette barre le temps de leur lecture — le boss occupe le centre, rien n'est écrit sur lui.
- Tailles et encres (P3.9) : texte courant et actions ≥ 12 px ; libellés secondaires (compteurs, étiquettes, en-têtes
  en capitales espacées) ≥ 11 px, jamais moins ; `--ink-faint` (#8a8072) est l'encre la plus pâle admise et tient
  4,5:1 sur tous les fonds de panneau — pas de texte plus sombre.
- Navigation du hall (P3.9) : rail vertical à gauche, losange = icône seule, libellé en Cinzel 12 px à sa droite (jamais
  de texte tourné ni réduit par une mise à l'échelle) ; la rangée entière est la cible ; le rail commence sous la plaque
  du joueur dès 1280×720. Notifications : hall en bas à gauche, à droite des libellés ; carte d'expédition en bas à
  droite (carte et panneau alignés en haut) ; combat en haut à gauche (P2.7).
- Fenêtre ouverte : tout le reste devient inerte (clavier, clic, lecteur d'écran) ; une annonce du hall encore à
  l'écran s'efface en 200 ms quand une expédition commence.
- Animations d'UI : 120–260 ms, courbes `--ease-out-expo` / `--ease-out-back` ; jamais d'animation bloquante.

## 7. Animation et VFX (détail : skill `perfect-animation`)

- 12 principes : anticipation, follow-through, arcs, timing, exagération maîtrisée, poids.
- Coups : anticipation lisible (≥ 0,25 s pour un coup normal), impact (hit-stop 40–80 ms, flash, recul), retour.
- VFX à la couleur de la source (élément, rareté, télégraphe) ; durée de vie courte ; pas de bruit visuel permanent.
- Impact d'un coup du héros (P3.8) : arrêt sur image de 60 ms (90 ms sur un critique ou une compétence) qui tient l'éclair
  de l'ennemi ; éclair plafonné à 45 % puis éteint selon une courbe cubique (les os sont de nouveau lisibles à l'image qui
  suit l'arrêt) ; étincelles en traînées projetées vers le fond, jamais vers le héros ; sur un ennemi osseux, éclats d'os
  qui retombent et restent un instant au sol. Les chiffres de dégâts s'empilent, ils ne se recouvrent jamais.
- Coup reçu par le héros (P3.8) : vignette rouge sombre sur les **bords** de l'écran (centre, silhouette et télégraphes
  intacts) et éclair chaud de deux images sur le héros. Jamais de voile rouge plein écran : le rouge appartient aux
  télégraphes (§2).
- Aucun halo saturé ne doit avaler une silhouette (ni boule blanche aux pieds, ni halo de parade parfaite, ni « ampoule »
  dans la main pendant une compétence) : un reflet, une lumière portée au sol, des étincelles. La force d'un moment vient
  du mouvement (arrêt, ralenti, onde de choc, secousse), pas de la saturation.
- Ouverture d'un coffre (P3.10) : la lumière vient de la rareté. L'éclat plein écran est teinté par sa couleur (moitié
  blanc chaud), de 6 % (Commun) à 34 % (Mythique) ; jamais d'écran blanchi. Le voile posé sur la silhouette du coffre
  (clic, paliers, éclatement) est teinté et plafonné à 30 % : on lit toujours le bois et le fer. Aucune boule de lumière
  à la bouche du coffre ne cache l'objet qui sort. Chaque palier dépasse le précédent par le **nombre d'effets** (étoiles,
  orbites, pièces, ondes de choc, ralenti, extinction du Mythique), pas par la saturation. Dans le noir du Mythique,
  trois battements de cœur rouges, de plus en plus rapprochés, gardent l'image vivante.
- Titre de rareté et annonces (P3.10) : le titre « Légendaire » / « Mythique » tient entre le bord gauche et la carte
  de l'objet, au-dessus de l'objet ; les annonces (niveau, nouveauté) attendent qu'il s'efface et se placent au-dessus
  de l'objet révélé, jamais dessus.
- Frappe du héros (P2.6) : armé pendant les 0,24 s qui précèdent le coup (buste qui tourne, coude levé, lame couchée
  vers l'extérieur ; corde tirée pour l'arc, bâton qui se charge) → impact (traînée sur l'arc réel) → tenue 0,08 s
  avec léger dépassement → retour en douceur (0,3 s au total). L'armé cède devant la parade et la frappe.
- Mort d'un squelette (guerrier, archer et leurs variantes) : les os **s'effondrent** (bassin qui tombe, buste qui
  plie, membres qui se posent, crâne qui roule sur le côté) puis le tas tremble et s'immobilise en 1,6 s, avec une
  bouffée de poussière à l'atterrissage ; pas d'enfoncement dans le sol. Les autres silhouettes s'enfoncent (0,9 s).
- Mort du héros : genoux à terre, arme qui pend pointe au sol, cape posée, tête basse ; la figure s'assombrit
  **sans quitter son couloir** (pas de bascule hors du cadre).

## 8. Contrôle

Toute modification visuelle : captures `npm run visual:capture` (1600×900 et 1280×720 ; pas de mobile, D10), séquences
`npm run visual:anim`, revue `art-director` puis `critic`. Une critique cite des captures précises et ce document.
Références autorisées : genres et techniques ; **interdit** : reproduire personnages, logos ou décors d'un jeu existant.
