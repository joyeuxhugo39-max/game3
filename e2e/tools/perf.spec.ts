/**
 * Outil (pas un test) : mesure de performance par scène — skill `performance`.
 *   npm run perf -- [--scenes hall,chest,combat,boss,act1] [--frames 240] [--label avant] [--size 1280x720]
 * act1 : combat contre les quatre ennemis de l'acte 1 (`ACT1_ROSTER`), le plus chargé en dessin d'ennemis.
 *
 * Deux mesures, en temps réel (pas d'horloge simulée) :
 *  1. coût CPU d'une image (mise à jour + dessin + envoi au GPU) : `renderer.advance(1/60)` chronométré
 *     image par image après 30 images de chauffe → médiane, p95, max, part des images > 16,7 ms ;
 *     et coût de l'image complète (même chose + `gl.finish()`, exécution GPU comprise) ;
 *  2. cadence réelle (boucle requestAnimationFrame) pendant 3 s.
 * Le Chromium de la session rend WebGL en logiciel (SwiftShader) : les valeurs absolues y sont
 * pessimistes. Comparer AVANT / APRÈS sur la même machine (--label), pas à un budget absolu.
 * Sortie : artifacts/perf/<label>/report.md et report.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from '@playwright/test';
import { ACT1_ROSTER, advance, applyPreset, bootGame, enterDungeon, jumpToBoss, R, stageFight, startFirstFight } from '../harness';

const scenes = (process.env.LR_SCENES ?? 'hall,chest,combat,boss').split(',').filter(Boolean);
const frames = Number(process.env.LR_FRAMES ?? 240);
const label = process.env.LR_LABEL || 'latest';
const [w, h] = (process.env.LR_SIZE ?? '1280x720').split('x').map(Number);
const outDir = join('artifacts', 'perf', label);

test.use({ viewport: { width: w, height: h } });
test.setTimeout(300_000);

interface Row { scene: string; p50: number; p95: number; max: number; over: number; gpu50: number; gpu95: number; fps: number; particles: number; heapMB: number; dom: number }
const WARMUP = 30; // images non comptées : compilation des shaders, envoi des textures, premier remplissage des files
const rows: Row[] = [];

for (const scene of scenes) {
  test(`performance ${scene}`, async ({ page }) => {
    const { errors } = await bootGame(page, { realTime: true });
    if (scene === 'combat' || scene === 'boss' || scene === 'act1') {
      await applyPreset(page, scene === 'boss' ? 'veteran' : 'midgame');
      await enterDungeon(page, 1);
      if (scene === 'boss') await jumpToBoss(page);
      else await startFirstFight(page);
      if (scene === 'act1') await stageFight(page, ACT1_ROSTER);
      await advance(page, 0.5);
    } else if (scene === 'volcano' || scene === 'ys') {
      // météo des zones 4 et 5 (cendre, chaleur ; bulles, rayons)
      const act = scene === 'ys' ? 5 : 4;
      await applyPreset(page, 'veteran');
      await page.evaluate((a) => ((window as any).__test.game.profile.act = a), act);
      await enterDungeon(page, act);
      await startFirstFight(page);
      await advance(page, 0.5);
    } else if (scene === 'chest') {
      await page.evaluate((r) => (window as any).__test.openChest(r), R.legendary);
    }
    const m = await page.evaluate(async ({ n, warmup }) => {
      const t = (window as any).__test;
      const r = t.renderer;
      const gl: WebGL2RenderingContext | undefined = r.compositor?.gl;
      const ts: number[] = [];
      const full: number[] = [];
      let particles = 0;
      for (let i = 0; i < warmup + n; i++) {
        const a = performance.now();
        r.advance(1 / 60);
        const b = performance.now();
        gl?.finish(); // image complète : attend aussi l'exécution GPU
        const c = performance.now();
        if (i < warmup) continue;
        ts.push(b - a);
        full.push(c - a);
        particles = Math.max(particles, r.particles?.count ?? 0);
      }
      const sorted = (xs: number[]) => [...xs].sort((x, y) => x - y);
      const qq = (xs: number[], p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
      const sts = sorted(ts);
      const sfull = sorted(full);
      const q = (p: number) => qq(sts, p);
      // cadence réelle : boucle rAF du jeu pendant 3 s
      r.manual = false;
      let count = 0;
      const t0 = performance.now();
      await new Promise<void>((done) => {
        const tick = () => {
          count++;
          if (performance.now() - t0 < 3000) requestAnimationFrame(tick);
          else done();
        };
        requestAnimationFrame(tick);
      });
      const fps = count / ((performance.now() - t0) / 1000);
      r.manual = true;
      const mem = (performance as any).memory?.usedJSHeapSize ?? 0;
      return { p50: q(0.5), p95: q(0.95), max: sts[sts.length - 1], over: ts.filter((x) => x > 1000 / 60).length / ts.length, gpu50: qq(sfull, 0.5), gpu95: qq(sfull, 0.95), fps, particles, heapMB: mem / 1048576, dom: document.getElementsByTagName('*').length };
    }, { n: frames, warmup: WARMUP });
    rows.push({ scene, ...m });
    if (errors.length) throw new Error(`erreurs pendant la mesure : ${errors.join(' | ')}`);
  });
}

test.afterAll(() => {
  mkdirSync(outDir, { recursive: true });
  const f = (x: number, d = 2) => x.toFixed(d);
  const md = [
    `# Performance — ${label} (${w}×${h}, ${frames} images/scène après ${WARMUP} images de chauffe)`,
    '',
    '| Scène | CPU/image médiane (ms) | CPU p95 | CPU max | images CPU > 16,7 ms | image complète CPU+GPU médiane (ms) | CPU+GPU p95 | cadence rAF (i/s) | particules max | tas JS (Mo) | nœuds DOM |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.scene} | ${f(r.p50)} | ${f(r.p95)} | ${f(r.max)} | ${f(r.over * 100, 1)} % | ${f(r.gpu50)} | ${f(r.gpu95)} | ${f(r.fps, 1)} | ${r.particles} | ${f(r.heapMB, 1)} | ${r.dom} |`),
    '',
    'CPU = mise à jour + dessin + envoi des commandes ; CPU+GPU = idem + gl.finish() (exécution GPU comprise).',
    'Dans la session, le GPU est logiciel (SwiftShader) : CPU+GPU et cadence rAF y sont très pessimistes ;',
    'comparer des labels entre eux sur la même machine, jamais à un budget absolu.',
  ].join('\n');
  writeFileSync(join(outDir, 'report.md'), md + '\n');
  writeFileSync(join(outDir, 'report.json'), JSON.stringify(rows, null, 2));
  console.log(`\n${md}\n→ ${outDir}/report.md`);
});
