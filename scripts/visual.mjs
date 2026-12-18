#!/usr/bin/env node
/**
 * Point d'entrée des outils visuels (multi-plateforme, sans dépendance).
 *
 *   node scripts/visual.mjs capture [--only a,b] [--label nom] [--size 1600x900] [--clip x,y,l,h] [--mobile]
 *   node scripts/visual.mjs anim --scene chest|carousel|idle|combat|boss [--rarity legendary]
 *                              [--fps 15] [--duration 5] [--act 1] [--name nom] [--size 1280x720] [--tips]
 *                              [--boss-hp 0.61]   (scène boss : vie du gardien en fraction, pour voir un changement de phase)
 *   node scripts/visual.mjs perf [--scenes hall,chest,combat,boss] [--frames 240] [--label nom] [--size 1280x720]
 *   node scripts/visual.mjs ui-audit [--only hall,panel-forge] [--mobile] [--label nom] [--strict]
 *   node scripts/visual.mjs stability [--only hall,reveal-mythic] [--shots 10] [--args "--flag-chromium"]
 *   node scripts/visual.mjs sheet [--subject hero|skeleton|archer|brute|necro|warden] [--scale 240] [--name nom]
 *   node scripts/visual.mjs list      (scènes disponibles)
 *
 * Les fichiers sont écrits dans artifacts/ (ignoré par git).
 */
import { spawnSync } from 'node:child_process';

const [cmd = 'help', ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (!a.startsWith('--')) continue;
  const key = a.slice(2);
  const val = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : '1';
  args[key] = val;
}

const env = { ...process.env };
const set = (k, v) => v !== undefined && (env[k] = String(v));
let spec;
switch (cmd) {
  case 'capture':
    spec = 'e2e/tools/capture.spec.ts';
    set('LR_ONLY', args.only);
    set('LR_LABEL', args.label);
    set('LR_SIZE', args.size);
    set('LR_CLIP', args.clip);
    set('LR_MOBILE', args.mobile);
    break;
  case 'anim':
    spec = 'e2e/tools/anim.spec.ts';
    set('LR_SCENE', args.scene);
    set('LR_RARITY', args.rarity);
    set('LR_FPS', args.fps);
    set('LR_DURATION', args.duration);
    set('LR_ACT', args.act);
    set('LR_KEYS', args.keys);
    set('LR_TIPS', args.tips);
    set('LR_BOSS_HP', args['boss-hp']);
    set('LR_NAME', args.name);
    set('LR_SIZE', args.size);
    break;
  case 'perf':
    spec = 'e2e/tools/perf.spec.ts';
    set('LR_SCENES', args.scenes);
    set('LR_FRAMES', args.frames);
    set('LR_LABEL', args.label);
    set('LR_SIZE', args.size);
    break;
  case 'ui-audit':
    spec = 'e2e/tools/ui-audit.spec.ts';
    set('LR_ONLY', args.only);
    set('LR_MOBILE', args.mobile);
    set('LR_LABEL', args.label);
    set('LR_STRICT', args.strict);
    break;
  case 'stability':
    spec = 'e2e/tools/stability.spec.ts';
    set('LR_ONLY', args.only);
    set('LR_SHOTS', args.shots);
    set('LR_ARGS', args.args);
    break;
  case 'sheet':
    spec = 'e2e/tools/sheet.spec.ts';
    set('LR_SUBJECT', args.subject);
    set('LR_SCALE', args.scale);
    set('LR_NAME', args.name);
    break;
  case 'list':
    console.log('Scènes de capture : hall, hall-fresh, reveal-common … reveal-mythic, panel-inventory, panel-character, panel-forge, panel-codex, panel-rates, panel-dungeon, dungeon-map, dungeon-combat, dungeon-boss, dungeon-act1 (outil)');
    console.log('Animations : chest (--rarity common…mythic), idle, combat, boss, act1');
    process.exit(0);
  default:
    console.log('Usage : node scripts/visual.mjs capture|anim|perf|ui-audit|stability|sheet|list [options] (voir TESTING_GUIDE.md)');
    process.exit(cmd === 'help' ? 0 : 1);
}

const res = spawnSync('npx', ['playwright', 'test', '--project=tools', spec], { stdio: 'inherit', env, shell: process.platform === 'win32' });
process.exit(res.status ?? 1);
