#!/usr/bin/env node
// PreToolUse (Bash) — deux rôles :
//  1. Garde git : commandes destructrices ou poussées hors branche de travail → confirmation humaine.
//  2. Porte pré-commit : « git commit » → tsc + Vitest + recherche de secrets / identifiants de
//     modèle / fichiers interdits ; refus du commit si un contrôle échoue.
// Garde-fou contre les accidents, pas contre un adversaire : le texte entre guillemets et les
// heredocs (messages de commit) est ignoré pour éviter les faux positifs.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { clip, hasDeps, log, readInput, respond, ROOT, run, typecheck, unitTests, writeState } from './lib.mjs';

const input = readInput();
const raw = String(input.tool_input?.command ?? '');
if (!/\bgit\b|\brm\b/.test(raw)) process.exit(0);

const cmd = raw
  .replace(/<<-?\s*['"]?(\w+)['"]?[^\n]*\n[\s\S]*?\n\s*\1\b/g, ' ')
  .replace(/'[^']*'/g, "''")
  .replace(/"(?:[^"\\]|\\.)*"/g, '""');

// ---------------------------------------------------------------- 1. garde git
const G = String.raw`(?:^|[;&|(\s])git(?:\s+-[cC]\s+\S+)*\s+`;
const NOSEP = String.raw`[^;&|\n]*`;
const DANGER = [
  [new RegExp(`${G}push\\b${NOSEP}\\s(?:--force(?:-with-lease)?\\b|-f\\b|--mirror\\b|--delete\\b|-d\\b|\\+\\S)`), 'poussée forcée ou suppression de branche distante'],
  [new RegExp(`${G}push\\b${NOSEP}\\s\\S*:\\S+`), 'poussée avec réécriture de référence (src:dst)'],
  [new RegExp(`${G}push\\b${NOSEP}\\s(?:origin\\s+)?(?:main|master)\\b`), 'poussée directe sur main/master (travailler sur la branche de développement)'],
  [new RegExp(`${G}reset\\b${NOSEP}--hard\\b`), 'reset --hard : perte des modifications non commitées'],
  [new RegExp(`${G}clean\\b${NOSEP}\\s-[a-zA-Z]*f`), 'git clean -f : suppression de fichiers non suivis'],
  [new RegExp(`${G}checkout\\s+(?:-f\\b|(?:--\\s+)?\\.(?:\\s|$))`), 'checkout . / -f : abandon de toutes les modifications'],
  [new RegExp(`${G}restore\\b(?!${NOSEP}--staged)${NOSEP}\\s\\.(?:\\s|$)`), 'restore . : abandon de toutes les modifications'],
  [new RegExp(`${G}branch\\b${NOSEP}\\s-D\\b`), 'suppression forcée de branche'],
  [new RegExp(`${G}stash\\s+(?:drop|clear)\\b`), 'suppression de remises (stash)'],
  [new RegExp(`${G}(?:filter-branch|filter-repo|update-ref\\s+-d|reflog\\s+expire)\\b`), 'réécriture / purge de l’historique'],
  [new RegExp(`${G}rebase\\b`), 'rebase : réécriture d’historique'],
  [/(?:^|[;&|(\s])rm\s+-[a-zA-Z]*[rR][a-zA-Z]*\s+(?:[^;&|\n]*\s)?(?:\.\/)?(?:src|e2e|tests|docs|scripts|public|worker|\.claude|\.git|\.|\*)\/?(?:\s|$|[;&|])/, 'suppression récursive d’un dossier source du projet'],
];
for (const [re, why] of DANGER) {
  if (re.test(cmd)) {
    log('bash-guard', `ASK ${why} :: ${raw.slice(0, 160).replace(/\s+/g, ' ')}`);
    respond({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: `Commande sensible (${why}). Confirmation humaine requise.` } });
  }
}

// ---------------------------------------------------------------- 2. porte pré-commit
if (!new RegExp(`${G}commit\\b`).test(cmd)) process.exit(0);

const deny = (reason) => {
  log('bash-guard', `COMMIT DENY ${reason.split('\n')[0]}`);
  writeState('last-commit-gate.json', { at: new Date().toISOString(), ok: false, reason: reason.slice(0, 400) });
  respond({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `Porte pré-commit — commit refusé.\n${clip(reason)}` } });
};

if (!hasDeps()) {
  respond({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'Porte pré-commit : dépendances absentes (npm ci), contrôles impossibles. Confirmer pour committer sans vérification.' } });
}

const git = (...a) => run('git', a, 30_000).out;
const listed = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);
const staged = listed(git('diff', '--cached', '--name-only'));
const untracked = listed(git('ls-files', '--others', '--exclude-standard'));
const candidates = [...new Set([...staged, ...untracked])];

// a) fichiers interdits
const FORBIDDEN = /(^|\/)(\.env(\.(?!example$)[^/]*)?|\.dev\.vars|[^/]+\.(pem|key|p12|pfx)|id_(rsa|ed25519|ecdsa)[^/]*)$|^(artifacts|test-results|playwright-report|dist|node_modules)\//;
const bad = candidates.filter((f) => FORBIDDEN.test(f));
if (bad.length) deny(`Fichiers interdits prêts à être commités : ${bad.join(', ')}.\nLes retirer de l’index (git restore --staged <fichier>) et les ajouter au .gitignore.`);

// b) secrets et identifiants de modèle dans les lignes ajoutées
const SECRET = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'clé privée'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'clé AWS'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}/, 'jeton GitHub'],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}/, 'clé API Anthropic'],
  [/\bsk-[A-Za-z0-9]{32,}\b/, 'clé API (sk-…)'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, 'jeton Slack'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'clé API Google'],
  [/\b(?:api[_-]?key|secret|token|passw(?:or)?d|auth[_-]?token)\b["']?\s*[:=]\s*["'](?=[A-Za-z0-9_\-/+=]*\d)(?=[A-Za-z0-9_\-/+=]*[A-Za-z])[A-Za-z0-9_\-/+=]{24,}["']/i, 'secret en dur'],
  [/\bclaude-(?:opus|sonnet|haiku|fable)-\d/i, 'identifiant de modèle (interdit dans le dépôt)'],
];
const hits = [];
const scan = (where, text) => {
  for (const line of text.split('\n')) {
    for (const [re, what] of SECRET) if (re.test(line)) hits.push(`${where} : ${what} → ${line.trim().slice(0, 100)}`);
  }
};
const added = git('diff', 'HEAD', '--unified=0', '--no-color', '--no-ext-diff', '--', '.', ':(exclude)package-lock.json')
  .split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n');
scan('diff', added);
for (const f of untracked) {
  if (/\.(png|jpe?g|gif|webp|mp4|webm|ogg|mp3|wav|woff2?|ttf|ico|zip)$/i.test(f)) continue;
  try {
    const abs = path.join(ROOT, f);
    if (statSync(abs).size > 512 * 1024) continue;
    scan(f, readFileSync(abs, 'utf8'));
  } catch { /* illisible : ignoré */ }
}
if (hits.length) deny(`Contenu sensible détecté :\n${hits.slice(0, 10).join('\n')}`);

// c) TypeScript puis tests unitaires
const tc = typecheck();
if (!tc.ok) deny(`tsc --noEmit en échec (${tc.errors.length} erreur(s)) :\n${tc.errors.slice(0, 12).join('\n') || clip(tc.out, 1500)}`);
const ut = unitTests();
if (!ut.ok) deny(`Vitest en échec :\n${clip(ut.tail, 2000)}`);

const summary = `tsc ✓ (${(tc.ms / 1000).toFixed(1)} s) · vitest ✓ (${(ut.ms / 1000).toFixed(1)} s) · secrets ✓ · fichiers ✓`;
log('bash-guard', `COMMIT OK ${summary}`);
writeState('last-commit-gate.json', { at: new Date().toISOString(), ok: true, summary });
respond({ systemMessage: `Porte pré-commit : ${summary}. Rappel : les tests Playwright (npm run test:e2e) ne sont pas lancés ici — skill release-check avant une livraison.` });
