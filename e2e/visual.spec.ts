/**
 * Régression visuelle : chaque scène clé est comparée à sa référence
 * (e2e/__screenshots__/<plateforme>/). Une différence > 1 % des pixels échoue.
 *
 * Mettre à jour les références UNIQUEMENT après validation visuelle d'un
 * changement voulu : `npm run test:visual:update` (voir TESTING_GUIDE.md).
 */
import { expect, test } from '@playwright/test';
import { bootGame, SCENES } from './harness';

const REGRESSION_SCENES = ['hall', 'reveal-common', 'reveal-rare', 'reveal-legendary', 'reveal-mythic', 'panel-inventory', 'panel-forge', 'panel-rates', 'panel-dungeon', 'dungeon-map', 'dungeon-combat', 'dungeon-boss'];

for (const name of REGRESSION_SCENES) {
  test(`scène ${name}`, async ({ page }) => {
    const { errors } = await bootGame(page);
    await SCENES[name](page);
    await expect(page).toHaveScreenshot(`${name}.png`);
    expect(errors).toEqual([]);
  });
}
