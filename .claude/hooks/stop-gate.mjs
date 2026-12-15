#!/usr/bin/env node
// Stop — porte qualité de fin de tour : si du code a changé depuis le dernier contrôle réussi,
// tsc (et Vitest si src/ ou tests/ ont changé) doivent passer, sinon Claude reprend la main
// pour corriger. Une seule relance par fin de tour (stop_hook_active) : jamais de boucle.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { clip, hasDeps, log, readInput, readState, respond, ROOT, run, typecheck, unitTests, writeState } from './lib.mjs';

const input = readInput();
if (input.stop_hook_active) process.exit(0);
if (!hasDeps()) process.exit(0);

const status = run('git', ['status', '--porcelain', '--untracked-files=all'], 20_000).out;
const changed = status.split('\n').map((l) => l.slice(3).trim()).filter(Boolean)
  .map((f) => (f.includes(' -> ') ? f.split(' -> ')[1] : f))
  .filter((f) => /\.(ts|tsx|mts|js|mjs|json|css|html)$/.test(f) && /^(src|tests|e2e|scripts|index\.html|vite\.config|playwright\.config|tsconfig|package\.json)/.test(f));
if (!changed.length) process.exit(0);

// Empreinte des fichiers de code modifiés (chemin + contenu) : pas de nouveau contrôle si rien
// n'a bougé depuis le dernier succès.
const h = createHash('sha1');
for (const f of [...changed].sort()) {
  const abs = path.join(ROOT, f);
  h.update(f).update('\0').update(existsSync(abs) ? readFileSync(abs) : '<supprimé>').update('\0');
}
const fp = h.digest('hex');
if (readState('stop-gate.json').ok === fp) process.exit(0);

const problems = [];
const tc = typecheck();
if (!tc.ok && !tc.timedOut) problems.push(`tsc : ${tc.errors.length} erreur(s)\n${tc.errors.slice(0, 10).join('\n') || clip(tc.out, 1200)}`);
const needsTests = changed.some((f) => f.startsWith('src/') || f.startsWith('tests/'));
let ut = null;
if (needsTests) {
  ut = unitTests();
  if (!ut.ok && !ut.timedOut) problems.push(`Vitest en échec :\n${clip(ut.tail, 1500)}`);
}

if (problems.length) {
  log('stop-gate', `BLOCK ${problems.map((p) => p.split('\n')[0]).join(' | ')}`);
  respond({
    decision: 'block',
    reason: `Porte qualité de fin de tour : le code modifié ne passe pas les contrôles.\n${problems.join('\n\n')}\n` +
      'Corriger, ou si le travail est volontairement inachevé, le dire explicitement à l’utilisateur dans le compte rendu.',
  });
}
writeState('stop-gate.json', { ok: fp, at: new Date().toISOString() });
log('stop-gate', `OK tsc${ut ? ' + vitest' : ''} (${changed.length} fichier(s) modifié(s))`);
const visual = changed.some((f) => /^src\/(render|ui|modes)\/|^src\/.*\.css$/.test(f));
if (visual) respond({ systemMessage: 'Porte qualité : tsc/vitest ✓. Du rendu ou de l’UI a changé : inspection visuelle requise avant de déclarer la tâche terminée.' });
process.exit(0);
