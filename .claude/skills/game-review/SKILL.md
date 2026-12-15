---
name: game-review
description: Revue critique notée d'un résultat de LOOT RUSH sur preuves réelles (captures, séquences, mesures, tests) — grille de 8 axes notés sur 10, verdict VALIDÉ / NON VALIDÉ. À utiliser à l'étape CRITIQUE du cycle, après toute livraison visible (art, animation, UI, gameplay, réseau), et par l'agent critic.
---

# game-review — juger ce qui est à l'écran, pas ce qui est annoncé

La revue porte sur le **résultat observé**. Une affirmation sans preuve (capture, planche, mesure, sortie de
test) ne compte pas. Référentiels : `CLAUDE.md`, `docs/ART_DIRECTION.md`, `docs/GAME_DESIGN.md`,
`docs/PROJECT_STATUS.md` (journal D1…, défauts connus).

## Procédure

1. **Périmètre** — lister ce qui a changé (`git status`, `git diff --stat`) et la demande d'origine.
2. **Produire ses propres preuves** (ne pas réutiliser celles de l'auteur) :
   ```
   npm run check
   npm run visual:capture -- --only <scènes touchées> --label revue --size 1600x900
   npm run visual:capture -- --only <scènes touchées> --label revue-1280 --size 1280x720
   npm run visual:anim -- --scene <chest|idle|combat|boss> --name revue      # si mouvement
   npm run ui:audit -- --only <scènes> --label revue                         # si UI
   npm run perf -- --scenes <scènes> --label revue                           # si rendu/particules
   npm run loot:report                                                       # si butin
   ```
3. **Regarder** chaque image avec Read. Pour chaque axe, noter des constats **localisés** (fichier + zone ou
   instant), puis la note.
4. **Comparer** aux documents : palette et couleurs réservées, anatomie (ART_DIRECTION §4 : un squelette doit
   ressembler à un squelette détaillé), règles D1–D8, critères de la skill du domaine.
5. **Rédiger** le rapport (format ci-dessous) ; proposer pour chaque défaut une correction concrète et l'agent
   responsable.

## Grille (note /10, justifiée par au moins un constat)

| Axe | Ce qu'on regarde |
|---|---|
| Lisibilité | silhouettes, contrastes, télégraphes, information utile visible en 1 s |
| Direction artistique | palette 70/25/5, lumière, matières, cohérence Dark Fantasy, aucune copie d'un jeu existant |
| Animation | poids, anticipation, arcs, timing, fin propre (planches) |
| Game feel | impact, réponse aux commandes, récompense du butin, rythme |
| UI/UX | hiérarchie, accessibilité (audit), lisibilité en 1280×720, français correct (pas de mobile, D10) |
| Cohérence documentaire | conforme aux documents ; documents à jour |
| Robustesse technique | tests verts, pas d'erreur console, performance non dégradée, sauvegarde intacte |
| Règles du projet | pas de coopération (D1), validation serveur (D3), taux honnêtes (D6), aucun secret, licences (D7) |

Barème : 10 = référence du genre ; 8 = livrable premium sans défaut visible ; 6 = correct mais générique ;
≤ 4 = défaut bloquant. Une note ≥ 9 exige de nommer ce qui la rend exceptionnelle.

## Format du rapport

```
## Revue — <objet> — <date>
Preuves : <liste des fichiers artifacts/… regardés, commandes lancées et résultat>
| Axe | Note | Constats (localisés) |
Défauts bloquants : …   (chacun : preuve → correction proposée → agent)
Défauts mineurs : …
Verdict : VALIDÉ | NON VALIDÉ
```

## Conditions de validation

- **VALIDÉ** seulement si : tous les axes concernés ≥ 8, aucun défaut bloquant, `npm run check` vert, et les
  preuves ont été produites pendant la revue.
- Sinon **NON VALIDÉ** avec la liste des corrections ; après correction, nouvelle revue complète (pas de
  validation « sur parole »).
- Les défauts non corrigés tout de suite sont ajoutés à `docs/PROJECT_STATUS.md` §3.
