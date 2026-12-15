#!/usr/bin/env node
// PostToolUse (Edit|Write|MultiEdit) — contrôle TypeScript après chaque édition d'un .ts.
// Erreurs → code 2 : le résumé est renvoyé à Claude, qui doit corriger (l'édition reste faite).
// Rappels ciblés : réglages de loot / combat → skill loot-balance ; scène / UI → contrôle visuel.
import { hasDeps, log, readInput, relToRoot, respond, typecheck } from './lib.mjs';

const input = readInput();
const ti = input.tool_input ?? {};
const rel = relToRoot(ti.file_path ?? input.tool_response?.filePath);
if (!rel || !/\.(ts|tsx|mts|cts)$/.test(rel) || rel.startsWith('node_modules/')) process.exit(0);
if (!hasDeps()) {
  respond({ systemMessage: 'Hook typecheck : dépendances absentes (lancer « npm ci ») — contrôle TypeScript non effectué.' });
}

const notes = [];
if (rel === 'src/config/gameConfig.ts' || rel.startsWith('src/loot/')) {
  notes.push('Réglages de loot modifiés : appliquer la skill loot-balance (simulation 100 000 tirages, taux affichés = taux réels, aucune garantie déguisée).');
}
if (rel.startsWith('src/combat/')) {
  notes.push('Simulation de combat modifiée : relancer « npx vitest run tests/combat.test.ts » et vérifier l’équilibrage par acte.');
}
if (/^src\/(render|ui|modes)\//.test(rel)) {
  notes.push('Rendu / interface modifié : la tâche n’est terminée qu’après inspection visuelle (npm run visual:capture) et, si l’image change volontairement, mise à jour des références (npm run test:visual:update).');
}

const r = typecheck();
if (r.timedOut) respond({ systemMessage: 'Hook typecheck : délai dépassé, contrôle TypeScript non conclu.' });
if (r.errors.length) {
  log('typecheck', `FAIL ${rel} (${r.errors.length} erreurs, ${r.ms} ms)`);
  const shown = r.errors.slice(0, 15).join('\n');
  const more = r.errors.length > 15 ? `\n… ${r.errors.length - 15} autres erreurs` : '';
  process.stderr.write(`tsc : ${r.errors.length} erreur(s) après l’édition de ${rel}.\n${shown}${more}\n` +
    `Corriger avant de poursuivre (si un remaniement multi-fichiers est en cours, terminer puis revérifier).\n` +
    (notes.length ? `\n${notes.join('\n')}\n` : ''));
  process.exit(2);
}
log('typecheck', `OK ${rel} (${r.ms} ms)`);
if (notes.length) respond({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: notes.join('\n') } });
process.exit(0);
