/**
 * Outil (pas un test) : capture des scènes nommées dans artifacts/captures/<label>/.
 * Lancer via `npm run visual:capture -- [--only hall,reveal-mythic] [--label avant]
 * [--size 1600x900] [--clip x,y,l,h] [--mobile]`.
 * `--clip` : ne garde que ce rectangle (pixels de la fenêtre) — image plus petite à regarder (D13).
 */
import { test } from '@playwright/test';
import { bootGame, SCENES } from '../harness';

const only = (process.env.LR_ONLY ?? '').split(',').filter(Boolean);
const label = process.env.LR_LABEL || 'latest';
const [w, h] = (process.env.LR_SIZE ?? '1600x900').split('x').map(Number);
const mobile = process.env.LR_MOBILE === '1';
const clipVals = (process.env.LR_CLIP ?? '').split(',').filter(Boolean).map(Number);
if (clipVals.length && (clipVals.length !== 4 || clipVals.some((v) => !Number.isFinite(v) || v < 0))) {
  throw new Error(`--clip attend « x,y,largeur,hauteur » en pixels positifs, reçu « ${process.env.LR_CLIP} »`);
}
const clip = clipVals.length === 4 ? { x: clipVals[0], y: clipVals[1], width: clipVals[2], height: clipVals[3] } : undefined;
const names = Object.keys(SCENES).filter((n) => !only.length || only.includes(n));

test.use(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: w, height: h } });

for (const name of names) {
  test(`capture ${name}`, async ({ page }) => {
    const { errors } = await bootGame(page);
    await SCENES[name](page);
    await page.waitForTimeout(400); // animations DOM d'apparition
    await page.screenshot({ path: `artifacts/captures/${label}/${name}${mobile ? '-mobile' : ''}.png`, clip });
    if (errors.length) console.warn(`[${name}] erreurs :\n${errors.join('\n')}`);
  });
}
