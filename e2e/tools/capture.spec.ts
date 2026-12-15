/**
 * Outil (pas un test) : capture des scènes nommées dans artifacts/captures/<label>/.
 * Lancer via `npm run visual:capture -- [--only hall,reveal-mythic] [--label avant]
 * [--size 1600x900] [--mobile]`.
 */
import { test } from '@playwright/test';
import { bootGame, SCENES } from '../harness';

const only = (process.env.LR_ONLY ?? '').split(',').filter(Boolean);
const label = process.env.LR_LABEL || 'latest';
const [w, h] = (process.env.LR_SIZE ?? '1600x900').split('x').map(Number);
const mobile = process.env.LR_MOBILE === '1';
const names = Object.keys(SCENES).filter((n) => !only.length || only.includes(n));

test.use(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: w, height: h } });

for (const name of names) {
  test(`capture ${name}`, async ({ page }) => {
    const { errors } = await bootGame(page);
    await SCENES[name](page);
    await page.waitForTimeout(400); // animations DOM d'apparition
    await page.screenshot({ path: `artifacts/captures/${label}/${name}${mobile ? '-mobile' : ''}.png` });
    if (errors.length) console.warn(`[${name}] erreurs :\n${errors.join('\n')}`);
  });
}
