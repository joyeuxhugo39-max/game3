/**
 * Outil (pas un test) : planche de personnage — skill `perfect-animation`, agent `art-director`.
 *   npm run visual:sheet -- [--subject hero|skeleton|archer|brute|necro|warden] [--scale 240] [--name nom]
 *
 * Rend le personnage hors combat, en grand, sur fond neutre sombre.
 * hero :
 *  - ligne 1 : une même tenue dans toutes les poses (repos, impact, retour de frappe, parade, coup reçu, déplacements) ;
 *  - ligne 2 : 8 tenues différentes au repos (l'équipement doit changer la silhouette) ;
 *  - ligne 3 : les mêmes en aplat noir — test de lecture de silhouette (ART_DIRECTION §4).
 * skeleton :
 *  - ligne 1 : le squelette de la crypte dans toutes les poses (repos, armé, frappe, coup reçu, étourdi) ;
 *  - ligne 2 : ses variantes (goule, noyé) à côté des autres ennemis courants (distinction des silhouettes) ;
 *  - ligne 3 : les mêmes en aplat noir.
 * archer :
 *  - ligne 1 : le cycle de tir (repos, carquois, encoche, traction, pleine traction, lâcher, salve, coup reçu) ;
 *  - ligne 2 : retour, étourdi, orientation vers la droite, demi-tour, variantes de teinte, guerrier pour comparaison ;
 *  - ligne 3 : la ligne 2 en aplat noir.
 * Sortie : artifacts/sheet/<nom>.png. Module chargé directement depuis le serveur Vite (dev).
 * Mesure aussi le coût CPU de dessin d'un personnage à l'échelle du jeu (300 dessins, médiane par lot de 30).
 */
import { test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootGame } from '../harness';

const subject = process.env.LR_SUBJECT ?? 'hero';
const tall = subject === 'skeleton' || subject === 'archer' || subject === 'brute' || subject === 'necro' || subject === 'warden';
const scale = Number(process.env.LR_SCALE ?? (tall ? 200 : 240));
const name = process.env.LR_NAME || subject;

test.setTimeout(180_000);

test(`planche ${subject}`, async ({ page }) => {
  // temps réel : la mesure de coût a besoin d'une horloge qui avance (les poses ont leur propre t)
  await bootGame(page, { realTime: true });
  const dataUrl = await page.evaluate(
    async ({ scale, subject, tall }) => {
      const url = '/src/render/HeroArt.ts';
      const mod = (await import(/* @vite-ignore */ url)) as typeof import('../../src/render/HeroArt');
      const actorUrl = '/src/render/ActorArt.ts';
      const actors = (await import(/* @vite-ignore */ actorUrl)) as typeof import('../../src/render/ActorArt');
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
      const base = { t: 0.35, swing: 0, windup: 0, parry: 0, perfect: 0, hurt: 0, lean: 0, down: 0, rooted: false, invuln: false, potion: 0, skill: 0, ranged: false };
      const poses: [string, Partial<typeof base>][] = [
        ['repos', {}],
        // armé : les 0,24 s avant l'attaque automatique (N1)
        ['armé 50 %', { windup: 0.5 }],
        ['armé', { windup: 1 }],
        // le combat place l'impact d'un coup (swing = 1) puis ramène le bras vers 0
        ['impact', { swing: 1 }],
        ['retour', { swing: 0.45 }],
        ['parade', { parry: 1 }],
        ['coup reçu', { hurt: 0.9 }],
        ['pas ←', { lean: -1 }],
        ['à terre 35 %', { down: 0.35 }],
        ['à terre', { down: 1 }],
      ];
      // coût CPU d'un dessin à l'échelle du jeu (~200 px de haut), médiane de 10 lots de 30
      const bench = (draw: (ctx: CanvasRenderingContext2D, i: number) => void) => {
        const bc = document.createElement('canvas');
        bc.width = 400;
        bc.height = 400;
        const bx = bc.getContext('2d')!;
        for (let i = 0; i < 30; i++) draw(bx, i);
        const lots: number[] = [];
        for (let k = 0; k < 10; k++) {
          const t0 = performance.now();
          for (let i = 0; i < 30; i++) {
            bx.clearRect(0, 0, 400, 400);
            draw(bx, k * 30 + i);
          }
          bx.getImageData(0, 0, 1, 1); // force l'exécution des commandes
          lots.push((performance.now() - t0) / 30);
        }
        lots.sort((a, b) => a - b);
        return lots[5];
      };
      // la brute (massue, bras écartés), le nécromancien (bâton, cercle runique) et le Gardien (espadon) sont plus larges
      const cw = Math.round(scale * (subject === 'brute' ? 1.35 : subject === 'necro' ? 1.15 : subject === 'warden' ? 1.5 : 0.95));
      const ch = Math.round(scale * (tall ? 1.75 : 1.35));
      const cols = subject === 'hero' ? 10 : 8;
      const head = 34;
      const W = cw * cols;
      // ennemis : 4e rangée = mort (effondrement des os), image par image en temps de jeu
      const H = head + (ch + head) * (subject === 'hero' ? 3 : 4);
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
      // mort : instants en secondes depuis le coup fatal (p.dead = t / durée de la mort du look)
      const deathRow = (look: string, size: number, ep: Parameters<typeof actors.drawEnemy>[6]) => {
        const dur = actors.deathDuration(look);
        [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.95, 1.35].forEach((ts, i) =>
          cell(i, 3, `mort ${ts.toFixed(2).replace('.', ',')} s`, (ctx, x, y) =>
            actors.drawEnemy(ctx, look, x, y, scale, size, { ...ep, dead: ts / dur, hurt: Math.max(0, 0.9 - ts * 4) }),
          ),
        );
      };
      g.fillStyle = '#f6dc98';
      g.font = '700 18px Cinzel, serif';
      g.textAlign = 'left';
      if (subject === 'skeleton') {
        g.fillText('Squelette — poses (crypte), variantes et autres ennemis, test de silhouette', 12, 24);
        const ep = { t: 0.35, windup: 0, attack: 0, hurt: 0, stun: false, dead: 0, spawn: 1, channel: false, accent: '#7fd3ff', tint: '#d8d0bc', phase: 0 };
        const sposes: [string, Partial<typeof ep>][] = [
          ['repos', {}],
          ['repos +0,8 s', { t: 1.15 }],
          // l'arène passe windup = progression² du télégraphe
          ['armé 50 %', { windup: 0.25 }],
          ['armé 100 %', { windup: 1 }],
          ['frappe', { attack: 1 }],
          ['retour', { attack: 0.45 }],
          ['coup reçu', { hurt: 0.9 }],
          ['étourdi', { stun: true, t: 0.6 }],
        ];
        const others: [string, string, Partial<typeof ep>][] = [
          ['squelette', 'skeleton', {}],
          ['goule', 'skeleton', { tint: '#6b6a55', accent: '#c9ff6a' }],
          ['noyé', 'skeleton', { tint: '#55707a', accent: '#4fd2ff' }],
          ['archer', 'archer', { tint: '#cfc6b0' }],
          ['brute', 'brute', { tint: '#bfb39a', accent: '#ffb347' }],
          ['nécromancien', 'caster', { tint: '#2a2433', accent: '#9d7bff' }],
          ['rejeton', 'shade', { tint: '#1a1020', accent: '#ff2d55' }],
          ['gardien (×0,5)', 'warden', { tint: '#cfc6b0' }],
        ];
        const sz = (look: string) => (look === 'warden' ? 1.05 : look === 'brute' ? 1.35 * 0.8 : 1);
        sposes.forEach(([label, over], i) => cell(i, 0, label, (ctx, x, y) => actors.drawEnemy(ctx, 'skeleton', x, y, scale, 1, { ...ep, ...over })));
        others.forEach(([label, look, over], i) => cell(i, 1, label, (ctx, x, y) => actors.drawEnemy(ctx, look, x, y, scale, sz(look), { ...ep, ...over })));
        others.forEach(([label, look, over], i) => cell(i, 2, label, (ctx, x, y) => actors.drawEnemy(ctx, look, x, y, scale, sz(look), { ...ep, ...over }), true));
        deathRow('skeleton', 1, ep);
        return { img: c.toDataURL('image/png'), bench: bench((ctx, i) => actors.drawEnemy(ctx, 'skeleton', 200, 330, 190, 1, { ...ep, t: i * 0.016, windup: (i % 60) / 60, rim: { a: 0.45, x: 0.6 } })) };
      }
      if (subject === 'brute') {
        g.fillText('Brute d’ossuaire — poses, variantes des actes 2-4, échelle, test de silhouette (taille 1)', 12, 24);
        const ep = { t: 0.35, windup: 0, attack: 0, hurt: 0, stun: false, dead: 0, spawn: 1, channel: false, accent: '#ffb347', tint: '#bfb39a', phase: 0 } as Parameters<typeof actors.drawEnemy>[6];
        const bposes: [string, Partial<typeof ep>][] = [
          ['repos', {}],
          ['repos +0,8 s', { t: 1.15 }],
          // l'arène passe windup = progression² du télégraphe
          ['armé 50 %', { windup: 0.25 }],
          ['armé 100 %', { windup: 1 }],
          ['frappe', { attack: 1 }],
          ['retour', { attack: 0.45 }],
          ['coup reçu', { hurt: 0.9 }],
          ['étourdi', { stun: true, t: 0.6 }],
        ];
        // squelette à l'échelle relative du bestiaire (1 contre 1,35)
        const row2: [string, string, number, Partial<typeof ep>][] = [
          ['brute', 'brute', 1, {}],
          ['sylvain (acte 2)', 'brute', 1, { tint: '#3d3a2a', accent: '#d4ff4a' }],
          ['colosse (acte 3)', 'brute', 1, { tint: '#5a4a48', accent: '#66e0ff' }],
          ['dévoreur (acte 4)', 'brute', 1, { tint: '#24141f', accent: '#ff2d55' }],
          ['squelette (échelle)', 'skeleton', 1 / 1.35, { tint: '#d8d0bc', accent: '#7fd3ff' }],
          ['armé 75 %', 'brute', 1, { windup: 0.56 }],
          ['frappe 0,8', 'brute', 1, { attack: 0.8 }],
          ['contre-jour', 'brute', 1, { rim: { a: 0.45, x: 0.6 } }],
        ];
        bposes.forEach(([label, over], i) => cell(i, 0, label, (ctx, x, y) => actors.drawEnemy(ctx, 'brute', x, y, scale, 1, { ...ep, ...over })));
        row2.forEach(([label, look, size, over], i) => cell(i, 1, label, (ctx, x, y) => actors.drawEnemy(ctx, look, x, y, scale, size, { ...ep, ...over })));
        row2.forEach(([label, look, size, over], i) => cell(i, 2, label, (ctx, x, y) => actors.drawEnemy(ctx, look, x, y, scale, size, { ...ep, ...over }), true));
        deathRow('brute', 1, ep);
        return { img: c.toDataURL('image/png'), bench: bench((ctx, i) => actors.drawEnemy(ctx, 'brute', 200, 330, 190 * 1.35, 1, { ...ep, t: i * 0.016, windup: (i % 60) / 60, rim: { a: 0.45, x: 0.6 } })) };
      }
      if (subject === 'necro') {
        g.fillText('Nécromancien — poses, canalisation, variantes des actes 2-4, échelle, test de silhouette (taille 1,05)', 12, 24);
        const ep = { t: 0.35, windup: 0, attack: 0, hurt: 0, stun: false, dead: 0, spawn: 1, channel: false, accent: '#9d7bff', tint: '#2a2433', phase: 0 } as Parameters<typeof actors.drawEnemy>[6];
        const npos: [string, Partial<typeof ep>][] = [
          ['repos', {}],
          ['repos +0,8 s', { t: 1.15 }],
          // l'arène passe windup = progression² du télégraphe
          ['armé 50 %', { windup: 0.25 }],
          ['armé 100 %', { windup: 1 }],
          // le trait quitte la paume ENEMY_FLIGHT avant l'impact (loose)
          ['lâcher', { windup: 0.92, loose: 0.35 }],
          ['canalisation', { channel: true, windup: 0.5, t: 0.9 }],
          ['coup reçu', { hurt: 0.9 }],
          ['étourdi', { stun: true, t: 0.6 }],
        ];
        // squelette et archer à l'échelle relative du bestiaire (1 contre 1,05)
        const row2: [string, string, number, Partial<typeof ep>][] = [
          ['nécromancien', 'caster', 1.05, {}],
          ['druide (acte 2)', 'caster', 1.05, { tint: '#2a3020', accent: '#a6ff3d' }],
          ['prêtre (acte 3)', 'caster', 1.05, { tint: '#1d2a33', accent: '#5fe8ff' }],
          ['voix (acte 4)', 'caster', 1.05, { tint: '#150b18', accent: '#ff3d6e' }],
          ['squelette (échelle)', 'skeleton', 1, { tint: '#d8d0bc', accent: '#7fd3ff' }],
          ['archer (échelle)', 'archer', 1, { tint: '#cfc6b0', accent: '#7fd3ff' }],
          ['canalisation +0,5 s', 'caster', 1.05, { channel: true, windup: 0.8, t: 1.4 }],
          ['contre-jour', 'caster', 1.05, { rim: { a: 0.45, x: 0.6 } }],
        ];
        npos.forEach(([label, over], i) => cell(i, 0, label, (ctx, x, y) => actors.drawEnemy(ctx, 'caster', x, y, scale, 1.05, { ...ep, ...over })));
        row2.forEach(([label, look, size, over], i) => cell(i, 1, label, (ctx, x, y) => actors.drawEnemy(ctx, look, x, y, scale, size, { ...ep, ...over })));
        row2.forEach(([label, look, size, over], i) => cell(i, 2, label, (ctx, x, y) => actors.drawEnemy(ctx, look, x, y, scale, size, { ...ep, ...over }), true));
        deathRow('caster', 1.05, ep);
        return { img: c.toDataURL('image/png'), bench: bench((ctx, i) => actors.drawEnemy(ctx, 'caster', 200, 330, 190 * 1.05, 1, { ...ep, t: i * 0.016, windup: (i % 60) / 60, rim: { a: 0.45, x: 0.6 } })) };
      }
      if (subject === 'warden') {
        g.fillText('Le Gardien des Ossuaires — repos, trois attaques (armé / frappe), phases, échelle, silhouette (taille 1)', 12, 24);
        const ep = { t: 0.35, windup: 0, attack: 0, hurt: 0, stun: false, dead: 0, spawn: 1, channel: false, accent: '#7fd3ff', tint: '#cfc6b0', phase: 0, move: 0 } as Parameters<typeof actors.drawEnemy>[6];
        // move : 0 = taille (parable), 1 = couperet (coup lourd), 2 = fracas (zone) ; windup = progression²
        const wpos: [string, Partial<typeof ep>][] = [
          ['repos', {}],
          ['taille armée', { move: 0, windup: 1 }],
          ['taille', { move: 0, attack: 1 }],
          ['couperet armé', { move: 1, windup: 1 }],
          ['couperet', { move: 1, attack: 1 }],
          ['fracas armé', { move: 2, windup: 1 }],
          ['fracas', { move: 2, attack: 1 }],
          ['étourdi', { stun: true, t: 0.6 }],
        ];
        // le squelette qu'il invoque, à l'échelle du bestiaire (1 contre 1,56)
        const row2: [string, string, number, Partial<typeof ep>][] = [
          ['repos +0,8 s', 'warden', 1, { t: 1.15 }],
          ['couperet 50 %', 'warden', 1, { move: 1, windup: 0.25 }],
          ['taille, retour', 'warden', 1, { move: 0, attack: 0.45 }],
          ['coup reçu', 'warden', 1, { hurt: 0.9 }],
          ['phase 2', 'warden', 1, { phase: 1, t: 0.9 }],
          ['fracas 50 %', 'warden', 1, { move: 2, windup: 0.25 }],
          ['squelette (échelle)', 'skeleton', 1 / 1.56, { tint: '#d8d0bc' }],
          ['contre-jour', 'warden', 1, { rim: { a: 0.45, x: 0.6 } }],
        ];
        wpos.forEach(([label, over], i) => cell(i, 0, label, (ctx, x, y) => actors.drawEnemy(ctx, 'warden', x, y, scale, 1, { ...ep, ...over })));
        row2.forEach(([label, look, size, over], i) => cell(i, 1, label, (ctx, x, y) => actors.drawEnemy(ctx, look, x, y, scale, size, { ...ep, ...over })));
        // silhouettes des poses d'attaque : chaque armé doit se lire sans couleur
        wpos.forEach(([label, over], i) => cell(i, 2, label, (ctx, x, y) => actors.drawEnemy(ctx, 'warden', x, y, scale, 1, { ...ep, ...over }), true));
        deathRow('warden', 1, ep);
        return { img: c.toDataURL('image/png'), bench: bench((ctx, i) => actors.drawEnemy(ctx, 'warden', 200, 330, 190 * 1.56, 1, { ...ep, t: i * 0.016, move: (i / 60) % 3 | 0, windup: (i % 60) / 60, rim: { a: 0.45, x: 0.6 } })) };
      }
      if (subject === 'archer') {
        g.fillText('Archer squelette — cycle de tir, orientations, variantes, test de silhouette', 12, 24);
        const ep = { t: 0.35, windup: 0, attack: 0, hurt: 0, stun: false, dead: 0, spawn: 1, channel: false, accent: '#7fd3ff', tint: '#cfc6b0', phase: 0 } as Parameters<typeof actors.drawEnemy>[6];
        // l'arène passe draw = traction jusqu'au lâcher, loose = vol de la flèche, windup = progression²
        const cyc: [string, Partial<typeof ep>][] = [
          ['repos', {}],
          ['carquois', { draw: 0.12, windup: 0.01 }],
          ['encoche', { draw: 0.27, windup: 0.07 }],
          ['traction 50 %', { draw: 0.42, windup: 0.16 }],
          ['pleine traction', { draw: 1, windup: 0.52 }],
          ['lâcher', { draw: 1, loose: 0.35, windup: 0.75, t: 0.37 }],
          ['salve (2)', { draw: 1, windup: 0.52, shots: 2 }],
          ['coup reçu', { hurt: 0.9 }],
        ];
        const row2: [string, string, Partial<typeof ep>][] = [
          ['retour', 'archer', { attack: 0.4 }],
          ['étourdi', 'archer', { stun: true, t: 0.6 }],
          ['vers la droite', 'archer', { face: 1 }],
          ['droite, traction', 'archer', { face: 1, draw: 1, windup: 0.52 }],
          ['demi-tour', 'archer', { face: 0.35 }],
          ['épineux', 'archer', { tint: '#4b5a34', accent: '#c9ff6a', draw: 0.7, windup: 0.35 }],
          ['arbalétrier noyé', 'archer', { tint: '#3e5660', accent: '#4fd2ff' }],
          ['guerrier', 'skeleton', { tint: '#d8d0bc' }],
        ];
        const sz = (look: string) => (look === 'archer' ? 0.95 : 1);
        cyc.forEach(([label, over], i) => cell(i, 0, label, (ctx, x, y) => actors.drawEnemy(ctx, 'archer', x, y, scale, 0.95, { ...ep, ...over })));
        row2.forEach(([label, look, over], i) => cell(i, 1, label, (ctx, x, y) => actors.drawEnemy(ctx, look, x, y, scale, sz(look), { ...ep, ...over })));
        row2.forEach(([label, look, over], i) => cell(i, 2, label, (ctx, x, y) => actors.drawEnemy(ctx, look, x, y, scale, sz(look), { ...ep, ...over }), true));
        deathRow('archer', 0.95, ep);
        return { img: c.toDataURL('image/png'), bench: bench((ctx, i) => actors.drawEnemy(ctx, 'archer', 200, 330, 190, 0.95, { ...ep, t: i * 0.016, draw: (i % 60) / 60, windup: ((i % 60) / 60) ** 2, rim: { a: 0.45, x: -0.6 } })) };
      }
      g.fillText('Héros — poses (tenue « écailles »), tenues au repos, test de silhouette', 12, 24);
      const ref = loadouts[1];
      poses.forEach(([label, over], i) => cell(i, 0, label, (ctx, x, y) => mod.drawHero(ctx, x, y, scale, { ...base, ...over, ranged: ref[2] }, gearOf(ref[1]), '#d6a44c')));
      loadouts.forEach(([label, l, ranged], i) => cell(i, 1, label, (ctx, x, y) => mod.drawHero(ctx, x, y, scale, { ...base, ranged }, gearOf(l), '#d6a44c')));
      loadouts.forEach(([label, l, ranged], i) => cell(i, 2, label, (ctx, x, y) => mod.drawHero(ctx, x, y, scale, { ...base, ranged }, gearOf(l), '#d6a44c'), true));
      return { img: c.toDataURL('image/png'), bench: bench((ctx, i) => mod.drawHero(ctx, 200, 330, 150, { ...base, t: i * 0.016, swing: i % 40 < 8 ? 1 - (i % 40) / 8 : 0 }, gearOf(ref[1]), '#d6a44c')) };
    },
    { scale, subject, tall },
  );
  const out = join('artifacts', 'sheet');
  mkdirSync(out, { recursive: true });
  const file = join(out, `${name}.png`);
  writeFileSync(file, Buffer.from(dataUrl.img.split(',')[1], 'base64'));
  console.log(`→ ${file}`);
  console.log(`coût CPU d'un dessin de ${subject} à l'échelle du jeu : ${dataUrl.bench.toFixed(3)} ms (médiane de 10 lots de 30)`);
});
