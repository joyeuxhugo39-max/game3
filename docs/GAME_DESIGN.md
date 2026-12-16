# LOOT RUSH — Game Design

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

## 4. Objets

- 12 catégories : épée, dague, hache, arc, bâton, casque, armure, gants, bottes, anneau, amulette, bouclier.
- 9 emplacements (2 anneaux). Bases par palier d'ilvl, implicites, affixes tirés selon la qualité de rareté.
- 25 objets uniques à effet nommé (20 Légendaires dont 4 exclusifs aux boss, 5 Mythiques — `loot/uniques.ts`). Niveau max 60, ilvl max 75.
- Forge : amélioration +1 à +10 (échecs possibles à partir de +6, perte d'un niveau à partir de +9),
  recyclage en matériaux par rareté, purification des malédictions.

## 5. Combat (solo, base du PvP)

- 3 couloirs ; le héros attaque automatiquement le couloir ciblé ; compétence, potion, changement de couloir.
- Télégraphes : **or** = parable, **rouge** = esquiver / changer de couloir, **violet** = tous les couloirs
  (parade seulement si indiqué), **bleu** = fenêtre de punition. Canalisations (soin, bouclier, invocation) à interrompre.
- Élites : Blindé, Vampirique, Frénétique, Maudit. Boss à phases avec mécaniques propres.
- Simulation déterministe (graine + entrées) : condition nécessaire à la validation serveur des duels (D3).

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
