---
name: release-check
description: Liste de contrôle bloquante avant de publier une version de LOOT RUSH (GitHub Pages) ou de clore une phase — tests complets, build, absence de code de debug et de secret dans dist/, documents à jour, revue critique, vérification du parcours joueur réel. À utiliser avant tout déploiement, toute fusion vers la branche principale, ou la clôture d'une phase du plan.
---

# release-check — rien ne sort sans preuve

Une version n'est publiable que si **chaque** point ci-dessous est vérifié dans la session, sortie de commande à
l'appui. Un point non vérifié = version non publiable (on le dit, on ne le suppose pas).

## Procédure

1. **Arbre propre** — `git status` : rien d'inattendu ; branche de travail correcte (voir CLAUDE.md).
2. **Tests** :
   ```
   npm run check          # tsc + vitest
   npm run test:smoke     # parcours d'interaction
   npm run test:visual    # régression visuelle, tolérance 0
   npm run loot:report    # taux affichés = taux observés (D6)
   ```
3. **Build de production** — `npm run build` ; noter la taille de `dist/assets/*`.
4. **Inspection du build** (aucun outil de debug ni secret ne doit partir en ligne) :
   ```
   grep -rl "__test" dist/ --include=*.js --include=*.html && echo "ÉCHEC : crochet de test dans le build"
   grep -rlE "AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{20,}|xox[abpr]-" dist/ && echo "ÉCHEC : secret"
   grep -oE '(src|href)="[^"]*"' dist/index.html     # chemins relatifs (./assets/…) pour Pages
   ```
   Les cartes de source (`*.js.map`) contiennent tout le source, branches de développement comprises : c'est
   attendu (le dépôt est la source) ; elles ne doivent contenir aucun secret (3ᵉ commande, qui les inclut).
   Les paramètres de debug `?manual` et `?force=` sont gardés par `import.meta.env.DEV` (inertes en production) ;
   `?autostart` est actif partout (équivaut à cliquer « Commencer / Continuer »). Tout nouveau paramètre de debug doit être
   gardé de la même façon.
5. **Parcours réel** — `npx vite preview --port 4180` puis un parcours dans le navigateur de la session (script
   Playwright ou `npm run visual:capture` pointé sur le build si disponible) : premier lancement, ouverture de
   coffre, équipement, donjon, rechargement (sauvegarde conservée). Aucune erreur console.
6. **Licences** — tout nouvel asset est listé avec sa licence dans les crédits (`src/ui/panels.ts`) et dans
   TECHNICAL_ARCHITECTURE (D7).
7. **Documents** — `docs/PROJECT_STATUS.md` (phase, défauts, journal), et le document du domaine touché, à jour ;
   aucune contradiction avec le journal.
8. **Revue** — skill `game-review` (ou agent `critic`) sur l'état final : verdict **VALIDÉ** requis.
9. **Publication** — seulement après les points 1 à 8, et sur instruction de l'utilisateur. Le déploiement Pages et
   le Worker Cloudflare (`wrangler`, secrets via `wrangler secret`) se font hors de la session (voir
   TECHNICAL_ARCHITECTURE §5).

## Critères de qualité

- Tous les tests verts du premier coup (une relance qui « passe » signale un test instable : le corriger).
- Build sans avertissement nouveau ; bundle conforme à la skill `performance`.
- Zéro occurrence de `__test`, de secret ou d'identifiant de modèle d'IA dans `dist/` et dans le dépôt.
- Aucune fonctionnalité exclue (coopération, échange, guildes, raids — D1) visible dans l'interface.

## Conditions de validation

Compte rendu « release-check » listant les 9 points avec, pour chacun : commande, résultat, ✓ / ✗.
**Publiable** seulement si les 9 sont ✓. Sinon : liste des blocages, ajoutés à `docs/PROJECT_STATUS.md` §3.
