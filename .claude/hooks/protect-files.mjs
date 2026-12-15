#!/usr/bin/env node
// PreToolUse (Edit|Write|MultiEdit|NotebookEdit) — protection des fichiers critiques.
//  - refus : secrets, dépôt git, fichiers générés (lockfile, baselines visuelles, build) ;
//  - confirmation humaine : garde-fous du studio (.claude/settings.json, .claude/hooks/).
// Les chemins hors du projet ne sont pas concernés (le bac à sable du runtime s'en charge).
import { log, readInput, relToRoot, respond } from './lib.mjs';

const input = readInput();
const ti = input.tool_input ?? {};
const file = ti.file_path ?? ti.notebook_path ?? ti.path;
const rel = relToRoot(file);
if (!rel) process.exit(0);
const base = rel.split('/').pop();

const DENY = [
  [/^\.env(\..+)?$/.test(base) && base !== '.env.example', 'fichier de secrets (.env) : jamais écrit par un agent ; les secrets restent hors du dépôt (wrangler secret, variables CI).'],
  [base === '.dev.vars', 'secrets locaux du Worker Cloudflare : à saisir à la main, jamais par un agent.'],
  [/\.(pem|key|p12|pfx|keystore)$/i.test(base) || /^id_(rsa|ed25519|ecdsa)/.test(base), 'clé privée ou certificat : interdit dans le dépôt.'],
  [rel === '.git' || rel.startsWith('.git/'), 'répertoire interne de git : utiliser les commandes git.'],
  [rel === 'package-lock.json', 'lockfile généré : modifier package.json puis lancer « npm install » (dépendance justifiée dans TECHNICAL_ARCHITECTURE.md).'],
  [rel.startsWith('e2e/__screenshots__/'), 'images de référence visuelles : uniquement via « npm run test:visual:update » après validation visuelle (voir TESTING_GUIDE.md).'],
  [rel.startsWith('node_modules/') || rel.startsWith('dist/'), 'dossier généré : ne pas éditer à la main.'],
];
const ASK = [
  [rel === '.claude/settings.json' || rel.startsWith('.claude/hooks/'), 'modification des garde-fous du studio (hooks) : confirmation humaine requise.'],
];

for (const [hit, why] of DENY) {
  if (hit) {
    log('protect-files', `DENY ${input.tool_name} ${rel}`);
    respond({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `Fichier protégé « ${rel} » — ${why}` } });
  }
}
for (const [hit, why] of ASK) {
  if (hit) {
    log('protect-files', `ASK ${input.tool_name} ${rel}`);
    respond({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: `« ${rel} » — ${why}` } });
  }
}
process.exit(0);
