/**
 * Outil (pas un test) : planche de personnage — skill `perfect-animation`, agent `art-director`.
 *   npm run visual:sheet -- [--subject hero] [--scale 240] [--name nom]
 *
 * Rend le personnage hors combat, en grand, sur fond neutre sombre :
 *  - ligne 1 : une même tenue dans toutes les poses (repos, impact, retour de frappe, parade, coup reçu, déplacements) ;
 *  - ligne 2 : 8 tenues différentes au repos (l'équipement doit changer la silhouette) ;
 *  - ligne 3 : les mêmes en aplat noir — test de lecture de silhouette (ART_DIRECTION §4).
 * Sortie : artifacts/sheet/<nom>.png. Module chargé directement depuis le serveur Vite (dev).
 */
import { test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootGame } from '../harness';

const subject = process.env.LR_SUBJECT ?? 'hero';
const scale = Number(process.env.LR_SCALE ?? 240);
const name = process.env.LR_NAME || subject;

test.setTimeout(180_000);

test(`planche ${subject}`, async ({ page }) => {
  await bootGame(page, {});
  const dataUrl = await page.evaluate(
    async ({ scale }) => {
      const url = '/src/render/HeroArt.ts';
      const mod = (await import(/* @vite-ignore */ url)) as typeof import('../../src/render/HeroArt');
      const R = { c: 0, u: 1, r: 2, e: 3, l: 4, m: 5 } as const;
      type L = Record<string, [string, number] | null>;
      const it = (spec: [string, number] | null) => (spec ? { baseId: spec[0], rarity: spec[1] } : null);
      const loadouts: [string, L, boolean][] = [
        ['départ', { weapon: ['sword_short', R.c], armor: ['armor_leather', R.c] }, false],
        ['écailles', { weapon: ['sword_rune', R.r], offhand: ['shield_heater', R.r], helmet: ['helm_crested', R.e], armor: ['armor_scale', R.r], gloves: ['gloves_leather', R.u], boots: ['boots_boots', R.u] }, false],
        ['chevalier', { weapon: ['sword_bastard', R.l], offhand: ['shield_pavise', R.e], helmet: ['helm_heavy', R.l], armor: ['armor_plate', R.l], gloves: ['gloves_gauntlet', R.e], boots: ['boots_sabatons', R.l] }, false],
        ['barbare', { weapon: ['axe_battle', R.e], helmet: ['helm_horned', R.r], armor: ['armor_lamellar', R.r], gloves: ['gloves_mailed', R.u], boots: ['boots_greaves', R.r] }, false],
        ['rôdeur', { weapon: ['bow_hunter', R.r], helmet: ['helm_hood', R.u], armor: ['armor_leather', R.r], gloves: ['gloves_leather', R.c], boots: ['boots_boots', R.c] }, true],
        ['mage', { weapon: ['staff_crystal', R.m], helmet: ['helm_pointy', R.e], gloves: ['gloves_wool', R.c], boots: ['boots_sandal', R.c] }, true],
        ['lame-vive', { weapon: ['dagger_kris', R.e], offhand: ['shield_round', R.c], helmet: ['helm_barbute', R.u], armor: ['armor_breast', R.r], gloves: ['gloves_wool', R.u], boots: ['boots_sandal', R.u] }, false],
        ['flamboyant', { weapon: ['sword_flamberge', R.m], offhand: ['shield_spiked', R.l], helmet: ['helm_visored', R.m], armor: ['armor_plate', R.m], gloves: ['gloves_gauntlet', R.m], boots: ['boots_greaves', R.l] }, false],
      ];
      const gearOf = (l: L) => mod.gearOf(Object.fromEntries(Object.entries(l).map(([k, v]) => [k, it(v)])));
      const base = { t: 0.35, swing: 0, parry: 0, perfect: 0, hurt: 0, lean: 0, down: 0, rooted: false, invuln: false, potion: 0, skill: 0, ranged: false };
      const poses: [string, Partial<typeof base>][] = [
        ['repos', {}],
        ['repos +0,8 s', { t: 1.15 }],
        // le combat place l'impact d'un coup (swing = 1) puis ramène le bras vers 0
        ['impact', { swing: 1 }],
        ['retour', { swing: 0.45 }],
        ['parade', { parry: 1 }],
        ['coup reçu', { hurt: 0.9 }],
        ['pas ←', { lean: -1 }],
        ['pas →', { lean: 1 }],
      ];
      const cw = Math.round(scale * 0.95);
      const ch = Math.round(scale * 1.35);
      const cols = 8;
      const head = 34;
      const W = cw * cols;
      const H = head + (ch + head) * 3;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      g.fillStyle = '#0b0a0d';
      g.fillRect(0, 0, W, H);
      const tmp = document.createElement('canvas');
      tmp.width = cw;
      tmp.height = ch;
      const tg = tmp.getContext('2d')!;
      const cell = (col: number, row: number, label: string, draw: (ctx: CanvasRenderingContext2D, x: number, y: number) => void, silhouette = false) => {
        const x0 = col * cw;
        const y0 = head + row * (ch + head);
        const bg = g.createLinearGradient(0, y0, 0, y0 + ch);
        bg.addColorStop(0, '#2a2530');
        bg.addColorStop(1, '#15121a');
        g.fillStyle = silhouette ? '#cfc6b4' : bg;
        g.fillRect(x0 + 2, y0, cw - 4, ch);
        tg.setTransform(1, 0, 0, 1, 0, 0);
        tg.clearRect(0, 0, cw, ch);
        draw(tg, cw / 2, ch - scale * 0.12);
        if (silhouette) {
          // aplat : seuil d'opacité à 50 % — les halos additifs et l'ombre douce ne comptent pas
          const id = tg.getImageData(0, 0, cw, ch);
          const d = id.data;
          for (let i = 0; i < d.length; i += 4) {
            const on = d[i + 3] >= 128;
            d[i] = d[i + 1] = d[i + 2] = 0;
            d[i + 3] = on ? 255 : 0;
          }
          tg.putImageData(id, 0, 0);
        }
        g.drawImage(tmp, x0, y0);
        g.fillStyle = '#d6a44c';
        g.font = '600 15px Cinzel, serif';
        g.textAlign = 'center';
        g.fillText(label, x0 + cw / 2, y0 + ch + 22);
      };
      g.fillStyle = '#f6dc98';
      g.font = '700 18px Cinzel, serif';
      g.textAlign = 'left';
      g.fillText('Héros — poses (tenue « écailles »), tenues au repos, test de silhouette', 12, 24);
      const ref = loadouts[1];
      poses.forEach(([label, over], i) => cell(i, 0, label, (ctx, x, y) => mod.drawHero(ctx, x, y, scale, { ...base, ...over, ranged: ref[2] }, gearOf(ref[1]), '#d6a44c')));
      loadouts.forEach(([label, l, ranged], i) => cell(i, 1, label, (ctx, x, y) => mod.drawHero(ctx, x, y, scale, { ...base, ranged }, gearOf(l), '#d6a44c')));
      loadouts.forEach(([label, l, ranged], i) => cell(i, 2, label, (ctx, x, y) => mod.drawHero(ctx, x, y, scale, { ...base, ranged }, gearOf(l), '#d6a44c'), true));
      return c.toDataURL('image/png');
    },
    { scale },
  );
  const out = join('artifacts', 'sheet');
  mkdirSync(out, { recursive: true });
  const file = join(out, `${name}.png`);
  writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(`→ ${file}`);
});
