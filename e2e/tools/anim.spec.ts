/**
 * Outil (pas un test) : décompose une animation image par image.
 * Produit dans artifacts/anim/<nom>/ :
 *   - frame_000.png … (une image tous les 1/fps s de temps de jeu),
 *   - sheet.png : planche contact annotée (temps de chaque image),
 *   - anim.mp4 et anim.gif si ffmpeg est installé.
 *
 * Lancer via `npm run visual:anim -- --scene chest --rarity legendary --fps 15 --duration 5`.
 * Scènes : chest (ouverture d'un coffre), idle (coffre au repos), combat, boss, act1 (combat contre les
 * quatre ennemis de l'acte 1, voir `ACT1_ROSTER`).
 * Le temps du jeu et les animations DOM avancent ensemble (advanceSynced).
 */
import { test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ACT1_ROSTER, advance, advanceSynced, applyPreset, bootGame, enterDungeon, jumpToBoss, R, RarityName, stageFight, startFirstFight } from '../harness';

const scene = process.env.LR_SCENE ?? 'chest';
const rarity = (process.env.LR_RARITY ?? 'legendary') as RarityName;
const fps = Number(process.env.LR_FPS ?? 15);
const duration = Number(process.env.LR_DURATION ?? 5);
const name = process.env.LR_NAME || (scene === 'chest' ? `chest-${rarity}` : scene);
const outDir = join('artifacts', 'anim', name);
const [w, h] = (process.env.LR_SIZE ?? '1280x720').split('x').map(Number);
// Touches à presser pendant la séquence : « 0.3:KeyE,1.2:Space » (secondes de temps de jeu : code de touche)
const keys = (process.env.LR_KEYS ?? '')
  .split(',')
  .filter(Boolean)
  .map((s) => {
    const [t, code] = s.split(':');
    if (!code || Number.isNaN(Number(t))) throw new Error(`LR_KEYS invalide : ${s}`);
    return { t: Number(t), code };
  });

test.use({ viewport: { width: w, height: h } });
test.setTimeout(600_000);

test(`animation ${name}`, async ({ page, browser }) => {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const { errors } = await bootGame(page);
  // Mise en place de la scène (avant la première image)
  if (scene === 'chest') {
    if (!(rarity in R)) throw new Error(`rareté inconnue : ${rarity}`);
    await page.evaluate((r) => (window as any).__test.openChest(r), R[rarity]);
  } else if (scene === 'carousel') {
    // carrousel des coffres : --keys 0.3:ArrowRight,1.2:ArrowLeft…
    await applyPreset(page, 'midgame');
    await page.evaluate(() => (window as any).__test.ui.selectChest('ordinary'));
    await advance(page, 1.5);
  } else if (scene === 'combat' || scene === 'boss' || scene === 'act1') {
    await applyPreset(page, scene === 'boss' ? 'veteran' : 'midgame');
    // --tips : conseils du tutoriel réactivés (le préréglage les marque comme vus)
    if (process.env.LR_TIPS) await page.evaluate(() => ((window as any).__test.game.profile.tips = []));
    await enterDungeon(page, Number(process.env.LR_ACT ?? 1));
    if (scene === 'boss') await jumpToBoss(page);
    // --boss-hp : vie du gardien ramenée juste au-dessus d'un seuil de phase (le prochain coup du héros le franchit)
    if (scene === 'boss' && process.env.LR_BOSS_HP)
      await page.evaluate((f) => {
        const e = (window as any).__test.dungeon.sim.enemies.find((x: any) => x.def.boss);
        e.hp = Math.round(e.hpMax * f);
      }, Number(process.env.LR_BOSS_HP));
    else await startFirstFight(page);
    if (scene === 'act1') await stageFight(page, ACT1_ROSTER);
    await advance(page, 0.5);
  }
  const frames: { file: string; t: number }[] = [];
  const dt = 1 / fps;
  const n = Math.max(1, Math.round(duration * fps));
  for (let i = 0; i < n; i++) {
    for (const k of keys) if (k.t >= i * dt - 1e-9 && k.t < (i + 1) * dt - 1e-9) await page.keyboard.press(k.code);
    const file = join(outDir, `frame_${String(i).padStart(3, '0')}.png`);
    await page.screenshot({ path: file });
    frames.push({ file, t: i * dt });
    await advanceSynced(page, dt);
  }
  // Planche contact (composée dans le navigateur : aucune dépendance image). Page HTML écrite à côté
  // des images et ouverte en file:// — les intégrer en base64 dépasse la taille d'un message du
  // protocole dès 48 images de 1600×900 (la page se fermait).
  const cols = 6;
  const thumbW = 300;
  const thumbH = Math.round((thumbW * h) / w);
  const cells = frames.map((f) => `<figure><img src="${basename(f.file)}"><figcaption>${f.t.toFixed(2)} s</figcaption></figure>`).join('');
  const html = join(outDir, 'sheet.html');
  writeFileSync(
    html,
    `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#0b0a0d;font:12px monospace;color:#d6a44c}
      main{display:grid;grid-template-columns:repeat(${cols},${thumbW}px);gap:6px;padding:6px}
      figure{margin:0;position:relative}img{width:${thumbW}px;height:${thumbH}px;display:block}
      figcaption{position:absolute;left:4px;top:3px;background:#000a;padding:1px 4px}
      h1{font-size:13px;margin:6px;color:#f6dc98}</style>
      <h1>${name} — ${fps} img/s de temps de jeu — ${frames.length} images</h1><main>${cells}</main>`,
  );
  const sheet = await browser.newPage({ viewport: { width: cols * (thumbW + 6) + 6, height: 200 } });
  await sheet.goto(pathToFileURL(resolve(html)).href, { waitUntil: 'load' });
  await sheet.screenshot({ path: join(outDir, 'sheet.png'), fullPage: true });
  await sheet.close();
  // Vidéo / GIF si ffmpeg est disponible
  const ff = spawnSync('ffmpeg', ['-version']);
  if (ff.status === 0) {
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(outDir, 'frame_%03d.png'), '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', join(outDir, 'anim.mp4')]);
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(outDir, 'frame_%03d.png'), '-vf', 'scale=640:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse', join(outDir, 'anim.gif')]);
  }
  if (errors.length) console.warn(errors.join('\n'));
  console.log(`→ ${outDir}/sheet.png (${frames.length} images)`);
});
