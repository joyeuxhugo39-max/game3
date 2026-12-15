/**
 * Sonde de stabilité du rendu : une scène figée doit donner des captures identiques.
 * Sert à diagnostiquer une régression visuelle « instable » (bruit de rastérisation)
 * avant de soupçonner le code du jeu.
 *
 *   npm run visual:stability -- --only hall,reveal-mythic [--shots 10] [--args "--flag"]
 *
 * --args ajoute des options Chromium à celles de playwright.config.ts (essais de diagnostic).
 */
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import config from '../../playwright.config';
import { bootGame, SCENES } from '../harness';

const only = (process.env.LR_ONLY ?? 'hall,reveal-mythic,panel-forge,dungeon-combat').split(',').map((s) => s.trim()).filter(Boolean);
const shots = Number(process.env.LR_SHOTS ?? 10);
const extra = (process.env.LR_ARGS ?? '').split(' ').filter(Boolean);
const style = readFileSync('e2e/screenshot.css', 'utf8');
const baseArgs = config.use?.launchOptions?.args ?? [];
if (extra.length) test.use({ launchOptions: { args: [...baseArgs, ...extra] } });

for (const name of only) {
  test(`stabilité ${name}`, async ({ page }) => {
    const scene = SCENES[name];
    expect(scene, `scène inconnue : ${name}`).toBeTruthy();
    await bootGame(page, {});
    await scene(page);
    const hashes: string[] = [];
    for (let i = 0; i < shots; i++) {
      const png = await page.screenshot({ animations: 'disabled', caret: 'hide', style });
      hashes.push(createHash('sha1').update(png).digest('hex').slice(0, 8));
    }
    const variants = new Set(hashes).size;
    console.log(`[${name}] ${variants} variante(s) sur ${shots} captures${extra.length ? ` (options : ${extra.join(' ')})` : ''} — ${hashes.join(' ')}`);
    expect(variants, `${name} : rendu instable d'une capture à l'autre`).toBe(1);
  });
}
