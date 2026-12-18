# Les Coffres de la Marée Morte (anciennement LOOT RUSH) — Game Design

> Propriétaire : agent `game-designer`. Les valeurs chiffrées vivent dans `src/config/gameConfig.ts`
> et `src/combat/content.ts` : ce document en donne l'intention et les règles, le code fait foi pour les nombres.
> Décisions structurantes : voir `PROJECT_STATUS.md` §6 (D1…D8).

## 1. Piliers

1. **L'excitation du butin** : chaque coffre est un petit spectacle ; la rareté se *voit* et s'*entend* avant d'être lue.
2. **La maîtrise du combat** : lire un télégraphe, choisir parer / esquiver / changer de couloir / punir.
3. **La progression honnête** : taux affichés = taux réels, aucune manipulation cachée.
4. **La rivalité** : comparer son équipement, se mesurer en duel, grimper au classement (D1 : jamais de coop).

## 2. Boucle de jeu

Coffre ordinaire (gratuit, infini) → objet → équiper / recycler / améliorer → puissance ↑ → donjon de la zone
→ butin, clés, sceaux → coffres supérieurs → zone suivante → duels classés avec son meilleur équipement.

## 3. Raretés et coffres

| Rareté | Couleur | Affixes | Poids cible coffre ordinaire | Probabilité réelle affichée |
|---|---|---|---|---|
| Commun | `#cfc6b4` | 0–1 | 75 | 74,9925 % |
| Inhabituel | `#4fe07a` | 1–2 | 17 | 16,9983 % |
| Rare | `#3d8cff` | 2–3 | 6 | 5,9994 % |
| Épique | `#b552ff` | 3–4 | 1,5 | 1,49985 % |
| Légendaire | `#ffb21e` | 4–5 | 0,5 | 0,49995 % |
| Mythique | `#ff2d55` | 5–6 | 0,01 | 0,0099990 % |

Total des poids cibles : 100,01 % → normalisation exacte (D6). Les autres coffres : renforcé (60 or),
rare (clé d'ombre, jamais Commun), maudit (sceau maudit, objets maudits à purifier), boss (butin de boss),
légendaire (sceau légendaire, Rare minimum). Leurs tables sont visibles en jeu (panneau « Probabilités »).

**Règles intangibles** (skill `loot-balance`) :
- les taux affichés sont calculés à partir des mêmes tables que le tirage ;
- un taux de 0,5 % n'est jamais une garantie après 200 coffres ;
- la Protection du Destin (optionnelle, affichée) promeut au plus au **Rare** après 40 coffres éligibles sans Rare+ ;
- toute modification de table → simulation 100 000 tirages, écart ≤ 3 σ, mise à jour de ce document.
- **Chance de trouvaille** (D20) : affixe des casques, bottes, anneaux et amulettes (+5 à +17 %) et bonus de
  l'ensemble du Contrebandier. Plafond **50 %**. Elle multiplie les poids **Rare et au-delà** par (1 + f/100) ;
  la table est renormalisée et le panneau « Probabilités » comme l'info-bulle du coffre affichent la table
  modifiée, celle du tirage. Exemple coffre ordinaire à 50 % : Rare 8,65 %, Légendaire 0,72 %.

## 4. Objets

- 12 catégories : épée, dague, hache, arc, bâton, casque, armure, gants, bottes, anneau, amulette, bouclier.
- 9 emplacements (2 anneaux). Bases par palier d'ilvl, implicites, affixes tirés selon la qualité de rareté.
- 25 objets uniques à effet nommé (20 Légendaires dont 4 exclusifs aux boss, 5 Mythiques — `loot/uniques.ts`). Niveau max 60, ilvl max 75.
- Forge : amélioration +1 à +10 (échecs possibles à partir de +6, perte d'un niveau à partir de +9),
  recyclage en matériaux par rareté, purification des malédictions.
- **Ensembles** (D20) : 4 ensembles de 4 pièces ; 12 % des objets Inhabituels à Épiques non uniques en sont une pièce
  (étiquette sur la carte). Deux anneaux du même ensemble comptent pour une pièce.

  | Ensemble | Pièces | 2 pièces | 4 pièces |
  |---|---|---|---|
  | Atours de la capitaine Morgane | casque, armure, gants, bottes | +20 % dégâts critiques | +5 % critique, +15 % dégâts physiques |
  | Écailles du Kraken | armure, bouclier, bottes, amulette | +10 % vie | +40 épines, +20 % défense |
  | Butin du Contrebandier | casque, anneau, amulette, bottes | +25 % or | +15 % Chance de trouvaille |
  | Reliques du Bokor | bâton, gants, anneau, amulette | +15 % dégâts élémentaires | +25 % élémentaires, +10 % récupération |
- **Armes évolutives** (D20) : chaque ennemi vaincu avec l'arme portée compte ; paliers 25 « Aguerrie », 100
  « Redoutée », 300 « Mythe des mers », +6 % de dégâts de base par palier (+18 % au plus). Le compteur est sauvegardé.
- **Objets scellés** (D21) : un objet Épique ou plus trouvé (coffre, donjon) arrive scellé : propriétés cachées, ne
  s'équipe pas. Briser le sceau (forge ou carte de l'objet) coûte 25 × (1 + ilvl/10) × (rareté − 2) doublons ;
  **les 3 premières identifications sont offertes par Isa** (D27, U20 : une première Épique s'utilise tout de suite).
- **Gemmes** (D21) : Rubis (+8 % dégâts physiques), Saphir (+6 % vie), Émeraude (+3 % critique), Améthyste (+8 %
  élémentaires), Ambre (+10 % doublons). Taille à prix fixe (120 doublons + 3 Sel de lune), sertissage gratuit,
  retrait 60 doublons. Châsses : 1 (Rare, Épique), 2 (Légendaire, Mythique). Vente ou recyclage : les gemmes reviennent.
- **Transmutation 3 → 1** (D21) : trois objets de même rareté (Commun à Épique, ni uniques, ni verrouillés, ni sertis)
  → un objet de la même rareté, catégorie choisie, ilvl moyen. La rareté ne monte jamais : aucun taux caché (D6).
- **Vente groupée** (D21) : « Tout vendre » vend le sac sauf les objets verrouillés (deux clics), jamais l'équipement.
- **Version de génération** (D20) : chaque objet garde la version de son tirage (`gv`). Les objets d'avant le lot 2.3
  (version 1) se régénèrent à l'identique : ni ensemble ni Chance de trouvaille.

## 5. Combat (solo, base du PvP) — tour par tour (D15, D22)

- **3 points d'action (PA) par tour.** Frapper (1 PA, `1`), Garde (1 PA, `2`, 3 charges au plus), Briser (2 PA, `3`),
  Tempête (2 PA, `4`, tous les ennemis, recharge 3 tours), Potion (1 PA, `5`, +40 % des PV), fin du tour (`Espace`).
  À 0 PA le tour se termine seul. Cible : clic, `Tab` ou `←` `→`. Une action dure ≈ 0,4 s, un tour ennemi ≈ 1 s.
- **Intentions annoncées** au-dessus de chaque ennemi pour son prochain tour, avec les dégâts prévus (après défense) :
  **or** = coup parable (une charge de Garde le pare entièrement) ; **rouge** = coup lourd (la Garde n'en retient que
  la moitié, Briser l'interrompt) ; **violet** = zone ; **bleu** = Regard (garder contre lui augmente ses dégâts de
  50 %) ; **cyan** = canalisation (invocation, soin, bouclier : Briser l'interrompt) ; gris = étourdi.
- **Briser** : interrompt un coup lourd ou une canalisation, brise l'armure d'une élite Blindée, ×3 contre un bouclier.
- **Faiblesses** : chaque ennemi a une faiblesse élémentaire (×1,5) et souvent une résistance (×0,6). Elles se
  découvrent en touchant l'ennemi avec le bon élément ou en le vainquant, et restent au **bestiaire** (Codex).
- Effets sur la durée (poison, feu, ombre) et régénération comptés **par tour**. Enracinement : −1 PA au tour suivant.
- Élites : Blindé, Vampirique, Frénétique, Maudit. Gardiens à phases (invocation, hâte : deux actions par tour dont
  une rapide à 60 %, obscurité, sort forcé).
- **Calibrage** (`TURN` dans `src/combat/TurnCombat.ts`, mesuré par `tests/turn.test.ts`, héros de référence par zone,
  40 graines) : combat ordinaire gagné ≥ 90 % en 2,5 à 7 tours ; gardien gagné ≥ 50 % par un joueur attentif, ≤ 14
  tours, nettement moins par un joueur qui ne fait que frapper.
- **Récompenses** : les élites donnent 1 fragment de clé, les gardiens 2 ; 3 fragments forment une Clé rouillée.
- Pouvoirs uniques : leurs effets et leurs textes sont exprimés en tours et en PA (D22).
- Simulation déterministe (graine + commandes journalisées) : condition nécessaire à la validation serveur des duels
  (D3). L'ancien moteur en temps réel (`CombatSim`) reste pour les tests de référence.

### 5.6 Risque et récompense de l'expédition (D23)

- **Coffre d'expédition** : il naît Commun à l'entrée et prend des points à chaque salle franchie (combat 1, élite 2,
  trésor 1, gardien 3 ; Mimique +2 et Capitaine +3 en plus). Paliers affichés : Commun 0, Inhabituel 2, Rare 4,
  Épique 6, Légendaire 9, Mythique 13. Rapporté, il donne **un objet de sa rareté** (niveau du donjon + 2) et
  30 × (rareté + 1)² doublons × multiplicateur d'or de la zone. Meilleure route d'une expédition : Légendaire ; le
  Mythique demande des malédictions ou les profondeurs.
- Après chaque salle : **« Rentrer avec le coffre »** (fin de l'expédition, rien n'est perdu) ou **« Continuer »**.
  Si le héros tombe, ou abandonne pendant un combat, le coffre est perdu (le butin des salles reste acquis). Le gardien
  vaincu rapporte le coffre avec son butin.
- **Gain contre risque** (`pushYourLuck`, `tests/lot4.test.ts`, objet de niveau 14) : continuer une salle qui fait
  passer un palier est rentable si la chance d'y survivre dépasse **28 %** (Commun → Inhabituel), **43 %**
  (→ Rare), **49 %** (→ Épique), **49 %** (→ Légendaire), **42 %** (→ Mythique). Une salle qui ne fait pas passer de
  palier ne vaut que par son propre butin : c'est en fin de route, PV bas, que le choix se joue.
- **Malédictions volontaires** (avant la première salle, +1 point chacune, retirables jusque-là) : Os de verre
  (+20 % de dégâts subis), Lame rouillée (−15 % de dégâts infligés), Gourde vide (deux potions de moins).
- **Surprises** d'une salle de combat (taux affichés sur la carte, tirés une fois par la graine de la carte) :
  Mimique 4 % (ennemi coriace, objet du Coffre cerclé de fer), Marchand des brumes 3 % (trois objets aux raretés du
  Coffre cerclé de fer, prix 40 × 2^rareté × or de la zone), Autel du pacte 3 % (30 % des PV contre 2 points ; refusé
  sous 35 % de PV), Capitaine Barbe-Cendre 1 % (gardien errant, objet du Coffre de capitaine, Sceau légendaire 50 %).
- **Profondeurs sans fin** (après le gardien de la zone) : chaque gardien vaincu ouvre une nouvelle carte 5 étages plus
  bas (difficulté +7 % par étage, sans plafond) ; un Coffre de capitaine par gardien ; record d'étages franchis par
  zone, sauvegardé.

### 5.7 Vie du jeu : PNJ, défis de la semaine, collection (D25, D27)

- **Isa Main-de-Fer** (forge) commente l'onglet choisi, réagit à l'identification (selon la rareté révélée), à l'échec
  d'une amélioration et aux améliorations à +8 et plus ; clic ou Entrée : réplique suivante. **Bartholomé** (cave) parle
  d'abord de ce qui presse (coffre de capitaine en attente, donjon pas encore ouvert, gardien, fragments de clé, défis,
  coffre d'expédition, record sans fin), puis de ses répliques de Marée Morte.
- **Quêtes** : les objectifs existants portent le portrait de qui les donne (Isa : forge et recyclage ; Bartholomé :
  donjon, gardiens, coffres renforcés).
- **Défis de la semaine** (D25) : 3 par semaine ISO UTC, tirés de façon déterministe parmi ceux que le joueur peut
  accomplir. Réserve : ouvrir 40 coffres ; recycler 25 objets ; 8 améliorations ; vaincre 60 ennemis ; 6 élites ;
  3 expéditions ; 2 gardiens ; 5 objets Rare ou mieux ; gagner 3 000 doublons. Récompenses en monnaies (doublons,
  Ferraille, Sel de lune, Braise de rhum, Clé rouillée, Sceau maudit, Sceau royal pour les gardiens). Rien ne se perd
  si l'on ne joue pas (D16).
- **La cave raconte la partie** : un écu par gardien (sa tête s'il a été vaincu), un pavillon par zone explorée, la
  relique la plus rare sous cloche (clic : Codex).
- **Collection** (D27) : Codex › Ensembles, 16 pièces (une pièce compte dès sa trouvaille, même scellée) ;
  **apparence** du héros (4 peaux, 7 couleurs de cheveux, 5 coiffures, 3 barbes), purement visuelle.
- **Coffre verrouillé** (U18) : au bout du carrousel, le prochain coffre encore inaccessible s'affiche cadenassé ; son
  survol dit comment l'obtenir.
- **Vitesse de combat ×2** (D26) : bouton dans le HUD ou touche V ; les règles ne changent pas, seule l'animation
  accélère.

## 6. Zones (cible D2) et bestiaire

| Zone (cible) | Thème | Existant à migrer |
|---|---|---|
| 1. Catacombes oubliées | crypte gothique, ossuaires, nécromancie | acte 1 « Crypte des Oubliés », boss Gardien des Ossuaires |
| 2. Forêt maudite | ronces, poison, sève corrompue | acte 2 « Forêt Cendrée », boss Mère-Ronce |
| 3. Mines abandonnées | galeries, wagonnets, cristaux, mineurs damnés | nouveau |
| 4. Citadelle infernale | feu, chaînes, démons | à partir de l'acte 3/4 |
| 5. Sanctuaire antique | ruines sacrées, gardiens de pierre, Néant | à partir de l'acte 4 (Vel'Zhar) |

Bestiaire : **au moins 15 types d'ennemis visuellement distincts** (silhouette, anatomie, arme, animation),
pas seulement recolorés. Existant : 16 définitions sur 5 silhouettes (défaut A3/G2). Chaque type : rôle
tactique clair (mêlée, distance, lourd, lanceur, invocateur…), 2–3 attaques télégraphiées lisibles.

## 7. Multijoueur compétitif (D1, D3)

- **Profil** public : pseudonyme, niveau, équipement, puissance, rang, historique de duels.
- **Comparateur d'équipement** : deux profils côte à côte, différences de statistiques par emplacement.
- **Duel 1v1 en temps réel** : réutilise `CombatSim` (mêmes règles, télégraphes, couloirs) ; amical ou classé.
- **Classement mondial** et **rangs** : Fer, Bronze, Argent, Or, Platine, Diamant, Maître, Légende.
- **MMR** type Elo (K dégressif selon le nombre de duels), **saisons** avec réinitialisation douce, récompenses cosmétiques.
- **Matchmaking** : fourchette de MMR qui s'élargit avec l'attente ; normalisation de puissance en classé (à définir en phase 5).
- Anti-triche : le serveur rejoue le duel ; le client n'écrit jamais victoire, MMR ou rang.
- **Exclu** : coop, loot partagé, échanges, guildes, raids, monde ouvert.

## 8. Refonte au thème de Marée Morte — correspondances (D17, D18 ; inventaire du lot 0.1, 18/12/2026)

Les **identifiants** (`sword`, `a1_skel`, `warden`, clés de sauvegarde…) ne changent pas : seuls les noms affichés
et l'apparence changent. Les chiffres (poids, taux, dégâts) restent identiques tant qu'un lot ne les modifie pas
(contrôle : `loot:report` identique avant/après le renommage). Source : MM = Marée Morte (même auteur, code copié
tel quel, D13) ; « à dessiner » = dessiné dans le style de MM avec `pixel.js` ; ressource libre = D19.

### 8.1 Catégories d'objets

| Id | Avant | Après | Dessin (lot 2) |
|---|---|---|---|
| sword | Épée | Sabre | MM `weapons.js` (lames à garde) |
| dagger | Dague | Coutelas | MM `weapons.js` |
| axe | Hache | Hache d'abordage | MM `weapons.js` (hache) |
| bow | Arc | Pistolet | MM `weapons.js` (armes à feu) |
| staff | Bâton | Bâton vaudou | MM `weapons.js` (bâton) |
| helmet | Casque | Tricorne | MM `sprites-items.js` / chapeaux de `sprites-chars.js` |
| armor | Armure | Manteau | MM hauts (`manteau`, `capitaine`, `vareuse`…) |
| gloves | Gants | Gants | à dessiner (MM n'en a pas) |
| boots | Bottes | Bottes | MM |
| ring | Anneau | Bague | MM icônes de bijoux |
| amulet | Amulette | Talisman | MM icônes (`trinket`) |
| shield | Bouclier | Targe | à dessiner |

Éléments (ids inchangés) : physique ; feu ; `frost` → **Marée** ; poison ; `void` → **Malédiction**.

### 8.2 Zones et boss (remplace la liste de D2)

| Acte (id) | Avant | Après | Boss (id inchangé → apparence MM `MOB_LOOKS`) | Lot |
|---|---|---|---|---|
| 1 | Crypte des Oubliés | **Cimetière de Port-Lanterne** | `warden` → **Roi squelette** (`roi_squelette`) | 4 |
| 2 | Forêt Cendrée | **Mangrove** | `briarmother` → **Reine de la mangrove** (`reine_mangrove`) | 4 |
| 3 | Citadelle Engloutie | **Marais des pendus** | `drownedking` → **Docteur Corbeau** (`docteur_corbeau`) | 4 |
| 4 | Abîme du Néant | **Volcan** | `velzhar` → **Golem de lave** (`golem_lave`) | 6 |
| 5 | (nouvelle) | **Ys la Noyée** | **Roi d'Ys** (`roi_ys`) | 6 |

Boss rare (≈ 1 %, lot 4) : Capitaine Barbe-Cendre (`boss`). Élites, boss rares et donjon infini : Amiral englouti,
Reine des sirènes, Général des os, Capitaine noyé, Comte Vespère, Bourreau, Frère Fer / Frère Rouille.

Paliers (D28) : Début, Intermédiaire, Avancé, **Expert** (Volcan, niveaux d'objet 40–60), **Ultime** (Ys, 60–75).
Le Volcan frappe par le feu (résistance au feu conseillée, faible au givre) ; Ys par la malédiction (résistance aux
malédictions conseillée, Roi d'Ys faible au feu). Roi d'Ys : Grand glas (zone, parable), Regard du Roi noyé (ne pas
garder), Trident, Ressac (sol), Marée engloutissante (phase 2) ; à 50 % il appelle deux Noyés, à 20 % il se hâte.
Exclusif de son coffre : **Targe-cloche d'Ys** (Glas d'Ys : chaque parade frappe tous les ennemis à 40 %).

### 8.3 Bestiaire (rôle conservé : mêlée, tireur, brute, lanceur)

| Id | Avant | Après | Apparence MM |
|---|---|---|---|
| a1_skel | Squelette | Squelette légionnaire | `legionnaire` |
| a1_archer | Archer squelette | Arquebusier squelette | `skelgun` |
| a1_brute | Brute d'ossuaire | Bourreau | `bourreau` |
| a1_necro | Nécromancien | Sorcière du cimetière | `sorciere` |
| a2_ghoul | Goule des cendres | Goule | `ghoul` |
| a2_thorn | Épineux | Contrebandier mort | `contrebandier` |
| a2_sylvan | Sylvain corrompu | Goule alpha | `goule_alpha` |
| a2_druid | Druidesse cendrée | Sirène de mangrove | `sirene` |
| a3_drowned | Noyé | Pendu | `pendu` |
| a3_xbow | Arbalétrier noyé | Arquebusier damné | `arquebusier_damne` |
| a3_colossus | Colosse de corail | Molosse damné | `molosse_damne` |
| a3_priest | Prêtre de la flamme froide | Médecin de peste | `medecin_peste` |
| a4_spawn | Rejeton du Néant | Calciné | `calcine` |
| a4_eye | Œil errant | Flibustier calciné | `flibustier` |
| a4_devourer | Dévoreur | Brasier | `brasier` |
| a4_voice | Voix du Néant | Damné | `damne` |
| a5_drowned | (lot 6) | Noyé d'Ys | `drowned` |
| a5_guard | (lot 6) | Garde maudit d'Ys | `garde_maudit` |
| a5_crab | (lot 6) | Crabe de corail | `crabe_corail` |
| a5_bell | (lot 6) | Sonneur d'Ys (le Capitaine noyé de MM, en grand format, écrasait le Roi d'Ys) | `naufrageur` |

Total : 20 types distincts et 5 gardiens (≥ 15 visés ; atteint au lot 6, D28).

### 8.4 Coffres, monnaies, lieux, PNJ

| Id | Avant | Après |
|---|---|---|
| ordinary | Coffre ordinaire | Coffre de matelot |
| reinforced | Coffre renforcé | Coffre cerclé de fer |
| rare | Coffre rare | Coffre du quartier-maître |
| cursed | Coffre maudit | Coffre maudit |
| boss | Coffre de boss | Coffre de capitaine |
| legendary | Coffre légendaire | Coffre royal |
| gold / iron / essence / ember / voidshard | Or / Fer brut / Essence arcanique / Braise d'âme / Fragment du Néant | Doublons / Ferraille / Sel de lune / Braise de rhum / Perle noire |
| shadowKey / cursedSigil / legendSeal | Clé d'ombre / Sceau maudit / Sceau légendaire | Clé rouillée / Sceau maudit / Sceau royal |

Lieux : salle des coffres = **cave de La Sirène Borgne** (Port-Lanterne) ; forge d'Isa ; taverne de Bartholomé.
PNJ (MM `townsfolk.js`, `townsfolk-lines.js`, lot 5) : Capitaine Morgane, Isa la forgeronne (forge, identification
des objets scellés), Bartholomé le tavernier, le vieux Gaspard, Léon le mousse, Coco le perroquet (`parrotSheet`).
