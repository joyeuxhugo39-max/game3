# LOOT RUSH

**ARPG de loot Dark Fantasy, jouable directement dans le navigateur.**
Ouvrez des coffres, équipez-vous, forgez, descendez dans les catacombes et affrontez leurs gardiens.

▶ **Jouer : https://joyeuxhugo39-max.github.io/game3/**

![Révélation d'un objet légendaire](docs/media/reveal-legendary.jpg)

| Combat dans la crypte | Révélation mythique |
|---|---|
| ![Combat contre des squelettes](docs/media/dungeon-combat.jpg) | ![Révélation d'un objet mythique](docs/media/reveal-mythic.jpg) |

---

## Le jeu

- **Coffres** : chaque ouverture est une petite mise en scène en dix temps (saut, tension, escalade de couleur,
  bris du cadenas, éclatement, révélation). La rareté se voit et s'entend avant d'être lue.
- **6 raretés, 6 coffres** : du coffre ordinaire, gratuit et infini, au coffre légendaire.
- **Objets** : 12 catégories, affixes, plus de 20 objets uniques à effet propre, codex de collection.
- **Équipement, forge et recyclage** : améliorer, recycler en matériaux, comparer avant d'équiper.
- **Donjons** : cinq zones, du cimetière de Port-Lanterne à Ys la Noyée sous la mer, chacune avec son décor, sa météo, ses sons et son gardien ; carte d'expédition, combats au tour par tour rapides et exigeants (intentions annoncées, garde, interruption, faiblesses), élites, boss à phases ; **coffre d'expédition** qui grossit à chaque salle (rentrer ou continuer ? il est perdu si vous tombez), malédictions volontaires, surprises (Mimique, marchand, autel, Capitaine Barbe-Cendre) et **profondeurs sans fin** avec record.
- **Personnages** : Isa Main-de-Fer tient la forge et brise les sceaux (les 3 premiers sont offerts) ; Bartholomé, le
  tavernier, vous glisse ce qui presse. La cave garde les têtes des gardiens vaincus, les pavillons des zones
  explorées et votre plus rare relique sous cloche.
- **Progression** : niveaux, fonctions qui se débloquent au fil du jeu, exploits, quêtes d'Isa et de Bartholomé,
  **3 défis par semaine** (rien n'est perdu si vous ne jouez pas), collection des ensembles, apparence du héros.
- **Sauvegarde** locale et automatique dans le navigateur.
- **Audio** entièrement procédural : ni fichier son ni musique téléchargés.

### Des taux honnêtes

Les probabilités affichées en jeu (panneau « Probabilités ») sont calculées à partir des mêmes tables que le tirage.
Elles sont normalisées et vérifiées par des tests de 100 000 tirages. Il n'y a aucune garantie cachée.

| Coffre ordinaire | Commun | Inhabituel | Rare | Épique | Légendaire | Mythique |
|---|---|---|---|---|---|---|
| Probabilité | 74,99 % | 17,00 % | 6,00 % | 1,50 % | 0,50 % | 0,01 % |

La *Protection du Destin*, affichée en jeu, promeut un tirage au rang **Rare** après 40 coffres sans Rare ou mieux.
Elle ne garantit jamais d'Épique, de Légendaire ni de Mythique.

### Commandes

Le jeu se joue au clavier et à la souris.

| Dans la salle des coffres | |
|---|---|
| Clic sur le coffre, `Espace` ou `Entrée` | ouvrir ; pendant l'ouverture : accélérer ; après : garder et continuer |
| Clic sur un coffre voisin, `←` `→` | choisir le coffre (rareté inférieure à gauche, supérieure à droite) ; survol : taux et Protection du Destin |
| `E` / `R` / `V` | équiper / recycler / vendre l'objet révélé |
| `I` `C` `F` `D` `K` | sac, héros, forge, donjons, codex |
| Sac › « Tout vendre » | vendre d'un coup tous les objets du sac sauf les verrouillés (deux clics pour confirmer) ; l'équipement porté n'est pas touché |
| Forge › Améliorer, Sertir, Transmuter 3 → 1 | améliorer, briser le sceau d'un objet Épique ou plus, tailler et sertir des gemmes, échanger trois objets contre un de la catégorie choisie |
| `Échap` | fermer une fenêtre |

| En combat (tour par tour, 3 points d'action par tour) | |
|---|---|
| `1` | frapper la cible (1 PA) |
| `2` | garde (1 PA) : pare une attaque **dorée**, retient la moitié des autres |
| `3` | briser (2 PA) : interrompt une attaque rouge ou une canalisation, brise l'armure |
| `4` | tempête (2 PA) : frappe tous les ennemis, recharge 3 tours |
| `5` | potion (1 PA) |
| `Espace` ou `Entrée` | finir le tour |
| `V` ou bouton ×1 / ×2 | vitesse des animations de combat (les règles ne changent pas) |
| `Tab`, `←` `→` ou clic | changer de cible |

Au-dessus de chaque ennemi s'affiche ce qu'il fera à son tour, avec les dégâts prévus :
- **or** : coup parable, gardez ;
- **rouge** : coup lourd, brisez-le ou encaissez la moitié avec une garde ;
- **violet** : coup de zone ;
- **bleu** : regard, ne gardez pas (dégâts +50 %) ;
- **cyan** : canalisation (invocation, soin, bouclier), brisez-la.

Chaque ennemi a une faiblesse élémentaire (×1,5) ; une fois découverte, elle reste au bestiaire.

### Configuration

- Navigateur récent pour ordinateur, avec WebGL2 : Chrome, Edge, Firefox ou Safari récents.
- Fenêtre de 1280×720 à 1920×1080.
- Pas de version mobile.

## État du projet

Le projet avance par phases :

| Phase | Contenu | État |
|---|---|---|
| 1. Audit et plan | | fait |
| 2. Scène de référence | | validée |
| 3. Polissage | héros, bestiaire de la crypte, décor, lumière, effets de combat, interface, ouverture des coffres | en cours : reste la cohérence d'ensemble |
| 4. Contenu | 5 zones (Cimetière, Mangrove, Marais des pendus, Volcan, Ys la Noyée), 20 types d'ennemis, 5 gardiens | fait |
| 5. Multijoueur compétitif | profils publics, comparateur d'équipement, duels 1v1 amicaux et classés, classement par saisons (Fer → Légende) | à venir |

Il n'y aura **pas de mode coopératif**. Les duels seront validés par un serveur : le jeu ne s'attribue jamais une
victoire ni des points de classement.

Le suivi détaillé (plan, défauts connus, journal des décisions) est dans [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

## Développement

Prérequis : Node.js 20 ou plus récent.

```bash
npm ci
```

```bash
npm run dev
```

Le serveur de développement écoute sur http://localhost:5173.

| Commande | Rôle |
|---|---|
| `npm run build` | build de production dans `dist/` (chemins relatifs, prêt pour GitHub Pages) |
| `npm run check` | vérification des types et tests unitaires Vitest (≈ 5 s) |
| `npm run test:smoke` | parcours d'interaction Playwright |
| `npm run test:visual` | régression visuelle au pixel près (12 scènes) |
| `npm run loot:report` | taux affichés et taux observés sur 100 000 tirages par coffre |
| `npm run perf` | coût d'image, cadence, mémoire |
| `npm run visual:capture`, `npm run visual:anim` | captures et séquences image par image pour l'inspection visuelle |

Technique :
- TypeScript strict et Vite, sans moteur de jeu ;
- rendu Canvas 2D composité au-dessus d'une salle en WebGL2, avec post-traitement (lumière, bloom, vignette) ;
- simulation de combat déterministe (graine et entrées), qui préparera la validation des duels côté serveur.

Documentation :

| Document | Contenu |
|---|---|
| [GAME_DESIGN](docs/GAME_DESIGN.md) | règles du jeu |
| [ART_DIRECTION](docs/ART_DIRECTION.md) | direction artistique |
| [TECHNICAL_ARCHITECTURE](docs/TECHNICAL_ARCHITECTURE.md) | architecture |
| [TESTING_GUIDE](docs/TESTING_GUIDE.md) | tests |

## Mise en ligne

Le workflow `.github/workflows/deploy.yml` publie le jeu sur GitHub Pages à chaque push sur la branche par défaut du dépôt
(`claude/focused-ramanujan-yesr6w`), ou à la demande depuis l'onglet Actions.
Il vérifie d'abord les types et lance les tests unitaires, puis construit `dist/` et le déploie.
Le build ne contient aucun secret ; les outils de test (`window.__test`, `?manual`, `?force`) n'existent qu'en
développement.

## Crédits

- **Icônes** : [game-icons.net](https://game-icons.net) — Lorc, Delapouite, sbed — licence
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
- **Textures** des murs : [ambientCG](https://ambientcg.com) — CC0.
- **Polices** : Cinzel et Spectral — SIL Open Font License, incluses dans le dépôt (aucun appel à un service externe).
- **Sons et musique** : générés procéduralement dans le navigateur.

Ces crédits sont aussi affichés en jeu.

Aucune licence n'a encore été choisie pour le code du jeu.
