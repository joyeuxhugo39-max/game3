// Utilitaires partagés des hooks du studio LOOT RUSH.
// Aucun hook ne supprime ni ne réécrit de fichier du projet : ils lisent, vérifient,
// et répondent à Claude Code (autoriser / demander / refuser / signaler).
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const ROOT = process.env.CLAUDE_PROJECT_DIR || process.cwd();
export const CACHE = path.join(ROOT, 'node_modules', '.cache', 'lr-hooks');

/** Lit l'entrée JSON du hook sur stdin (objet vide si absente ou invalide). */
export function readInput() {
  try {
    const raw = readFileSync(0, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Chemin relatif à la racine du projet, en séparateurs « / » ; null si hors projet. */
export function relToRoot(file) {
  if (!file) return null;
  const rel = path.relative(ROOT, path.resolve(ROOT, file)).split(path.sep).join('/');
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel;
}

/** Journal d'audit (dans node_modules/.cache, jamais versionné) : prouve qu'un hook a tourné. */
export function log(hook, msg) {
  try {
    mkdirSync(CACHE, { recursive: true });
    const file = path.join(CACHE, 'hooks.log');
    appendFileSync(file, `${new Date().toISOString()} [${hook}] ${msg}\n`);
    const lines = readFileSync(file, 'utf8').split('\n');
    if (lines.length > 400) writeFileSync(file, lines.slice(-300).join('\n'));
  } catch {
    /* le journal est facultatif */
  }
}

export function readState(name) {
  try {
    return JSON.parse(readFileSync(path.join(CACHE, name), 'utf8'));
  } catch {
    return {};
  }
}

export function writeState(name, data) {
  try {
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(path.join(CACHE, name), JSON.stringify(data));
  } catch {
    /* facultatif */
  }
}

/** Exécute une commande dans le projet (sans shell) ; renvoie { ok, out, ms, missing }. */
export function run(cmd, args, timeoutMs = 120_000) {
  const t0 = Date.now();
  const env = { ...process.env, CI: '1', NO_COLOR: '1' };
  delete env.FORCE_COLOR;
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', timeout: timeoutMs, env });
  // eslint-disable-next-line no-control-regex
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '');
  return { ok: r.status === 0, out, ms: Date.now() - t0, missing: r.error?.code === 'ENOENT', timedOut: r.error?.code === 'ETIMEDOUT' };
}

export const bin = (name) => path.join(ROOT, 'node_modules', '.bin', name);
export const hasDeps = () => existsSync(bin('tsc')) && existsSync(bin('vitest'));

/** Vérification TypeScript incrémentale (≈ 2 s à chaud). */
export function typecheck() {
  const r = run(bin('tsc'), ['--noEmit', '--incremental', '--tsBuildInfoFile', path.join(CACHE, 'tsc.tsbuildinfo'), '-p', 'tsconfig.json'], 120_000);
  const errors = r.out.split('\n').filter((l) => /error TS\d+/.test(l));
  return { ...r, errors };
}

/** Tests unitaires (Vitest, ≈ 3 s). */
export function unitTests() {
  const r = run(bin('vitest'), ['run', '--reporter=dot'], 180_000);
  const lines = r.out.trim().split('\n');
  const failures = lines.filter((l) => /\bFAIL\b|AssertionError|Error:|Expected|Received/.test(l)).slice(0, 15);
  const tail = [...failures, ...lines.slice(-6)].join('\n');
  return { ...r, tail };
}

export const clip = (s, n = 2500) => (s.length > n ? `${s.slice(0, n)}\n… (tronqué)` : s);

/** Réponse JSON à Claude Code puis sortie 0. */
export function respond(obj) {
  process.stdout.write(JSON.stringify(obj));
  process.exit(0);
}
