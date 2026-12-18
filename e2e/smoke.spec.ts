/**
 * Tests d'interaction : le jeu se lance, réagit aux clics et au clavier,
 * sauvegarde, et la boucle d'expédition est praticable. Aucune comparaison
 * d'image ici (voir visual.spec.ts).
 */
import { expect, test } from '@playwright/test';
import { advance, advanceUntil, applyPreset, bootGame, enterDungeon, openChestAndSettle, openPanel, R, startFirstFight } from './harness';

const game = (p: import('@playwright/test').Page) => p.evaluate(() => {
  const g = (window as any).__test.game;
  return { opened: g.profile.stats.opened as number, inv: g.profile.inventory.length as number, power: g.stats.power as number, level: g.profile.level as number };
});

test('démarrage : écran titre, WebGL, aucune erreur', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('.boot .logo')).toHaveText(/Coffres de la Marée Morte/i);
  await page.locator('.boot .btn.primary').click();
  await expect(page.locator('.boot')).toHaveCount(0, { timeout: 5000 });
  const gl = await page.evaluate(() => !!document.querySelector('#stage canvas'));
  expect(gl).toBe(true);
  expect(errors).toEqual([]);
});

test('premier coffre : clic sur OUVRIR → révélation → objet au sac', async ({ page }) => {
  const { errors } = await bootGame(page);
  const before = await game(page);
  await page.locator('.open-btn').click();
  await advanceUntil(page, () => (window as any).__test.chest.phase === 'revealed', 20, 'révélation');
  await advance(page, 1);
  await expect(page.locator('.reveal-box')).not.toBeEmpty();
  const after = await game(page);
  expect(after.opened).toBe(before.opened + 1);
  expect(after.inv).toBe(before.inv + 1);
  expect(errors).toEqual([]);
});

test('clavier : Espace ouvre le coffre suivant', async ({ page }) => {
  await bootGame(page);
  const before = await game(page);
  await page.keyboard.press('Space');
  await advance(page, 0.2);
  const phase = await page.evaluate(() => (window as any).__test.chest.phase);
  expect(['opening', 'revealed']).toContain(phase);
  await advanceUntil(page, () => (window as any).__test.chest.phase === 'revealed', 20, 'révélation');
  expect((await game(page)).opened).toBe(before.opened + 1);
});

test('carrousel : ← → et clic sur un coffre voisin changent de coffre', async ({ page }) => {
  const { errors } = await bootGame(page, { preset: 'midgame' });
  const sel = () => page.evaluate(() => (window as any).__test.ui.selectedChest as string);
  await page.evaluate(() => (window as any).__test.ui.selectChest('ordinary'));
  await advance(page, 1.5);
  await page.keyboard.press('ArrowRight');
  await advance(page, 0.6);
  expect(await sel()).toBe('reinforced');
  // le voisin de gauche (rareté inférieure) se clique
  const pos = await page.evaluate(() => {
    const t = (window as any).__test;
    const a = t.scene.carousel.anchor(-1);
    return t.renderer.toScreen(a.x, a.y + 60);
  });
  await page.mouse.click(pos.x, pos.y);
  await advance(page, 0.6);
  expect(await sel()).toBe('ordinary');
  // au bout de la rangée, ← ne fait rien
  await page.keyboard.press('ArrowLeft');
  await advance(page, 0.6);
  expect(await sel()).toBe('ordinary');
  expect(errors).toEqual([]);
});

test('sac : « Tout vendre » en deux clics, objets verrouillés conservés', async ({ page }) => {
  const { errors } = await bootGame(page, { preset: 'midgame' });
  const keep = await page.evaluate(() => {
    const g = (window as any).__test.game;
    const it = g.profile.inventory[0];
    g.toggleLock(it.id);
    (window as any).__test.ui.openPanel('inventory');
    return { id: it.id, gold: g.profile.currencies.gold, eq: Object.keys(g.profile.equipped).length };
  });
  await advance(page, 0.5);
  const btn = page.locator('.inv-actions button', { hasText: 'Tout vendre' });
  await expect(btn).toBeVisible();
  await btn.click();
  const confirm = page.locator('.inv-actions button.sell-armed');
  await expect(confirm).toContainText('Confirmer');
  await confirm.click();
  const after = await page.evaluate(() => {
    const g = (window as any).__test.game;
    return { ids: g.profile.inventory.map((x: any) => x.id), gold: g.profile.currencies.gold, eq: Object.keys(g.profile.equipped).length };
  });
  expect(after.ids).toEqual([keep.id]);
  expect(after.gold).toBeGreaterThan(keep.gold);
  expect(after.eq).toBe(keep.eq);
  expect(errors).toEqual([]);
});

test('chaque rareté se révèle sans erreur', async ({ page }) => {
  const { errors } = await bootGame(page);
  for (const r of [R.common, R.uncommon, R.rare, R.epic, R.legendary, R.mythic]) {
    await openChestAndSettle(page, r);
    const rarity = await page.evaluate(() => (window as any).__test.last.item.rarity);
    expect(rarity).toBe(r);
  }
  expect(errors).toEqual([]);
});

test('inventaire : équiper un objet modifie la puissance', async ({ page }) => {
  await bootGame(page, { preset: 'midgame' });
  await openPanel(page, 'inventory');
  await expect(page.locator('.inv-grid .tile').first()).toBeVisible();
  const changed = await page.evaluate(() => {
    const g = (window as any).__test.game;
    const before = g.stats.power;
    const eq = g.profile.equipped.weapon;
    const other = g.profile.inventory.find((it: any) => ['sword', 'dagger', 'axe', 'bow', 'staff'].includes(it.category) && it.id !== eq?.id && it.reqLevel <= g.profile.level);
    if (!other) return null;
    g.equip(other.id);
    return { before, after: g.stats.power };
  });
  expect(changed).not.toBeNull();
  expect(changed!.after).not.toBe(changed!.before);
});

test('sauvegarde : la progression survit au rechargement', async ({ page }) => {
  await bootGame(page, { preset: 'midgame' });
  const before = await game(page);
  await page.evaluate(() => (window as any).__test.game.save.flush());
  await page.clock.resume();
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__test);
  const after = await game(page);
  expect(after.opened).toBe(before.opened);
  expect(after.level).toBe(before.level);
});

test('donjon : panneau → carte → combat au tour par tour → abandon → retour au hall', async ({ page }) => {
  const { errors } = await bootGame(page);
  await applyPreset(page, 'midgame');
  await openPanel(page, 'dungeon');
  await page.locator('.modal .btn.primary.big').click();
  await expect(page.locator('.dg-map')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('body')).toHaveClass(/mode-dungeon/);
  await startFirstFight(page);
  await advance(page, 2);
  await expect(page.locator('.dg-hud')).toBeVisible();
  await expect(page.locator('.dg-btn.b-guard')).toBeVisible();
  // tour par tour : 1 = Frapper (1 PA), Espace = fin du tour → tour ennemi → tour 2
  const ap0 = await page.evaluate(() => (window as any).__test.dungeon.sim.view().ap);
  expect(ap0).toBe(3);
  await page.keyboard.press('Digit1');
  await advance(page, 1);
  expect(await page.evaluate(() => (window as any).__test.dungeon.sim.view().ap)).toBe(2);
  await page.keyboard.press('Space');
  await advanceUntil(page, () => {
    const v = (window as any).__test.dungeon.sim?.view();
    return !v || v.phase === 'over' || (v.phase === 'player' && !v.busy && v.turn === 2);
  }, 12, 'tour 2');
  // Échap → confirmation → abandon
  await page.keyboard.press('Escape');
  await page.locator('.dg-modal .btn.primary').click();
  await expect(page.locator('body')).not.toHaveClass(/mode-dungeon/, { timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('donjon : la carte se charge pour chaque acte débloqué', async ({ page }) => {
  await bootGame(page, { preset: 'veteran' });
  for (const act of [1, 2, 3, 4]) {
    await enterDungeon(page, act);
    await expect(page.locator('.dg-node.can')).not.toHaveCount(0);
    await page.evaluate(() => (window as any).__test.dungeon.leave());
    await expect(page.locator('body')).not.toHaveClass(/mode-dungeon/, { timeout: 10_000 });
  }
});

test('donjon : un combat se gagne au clavier (tour par tour) et donne sa récompense', async ({ page }) => {
  const { errors } = await bootGame(page);
  await applyPreset(page, 'midgame');
  await enterDungeon(page, 1);
  await startFirstFight(page);
  const gold = () => page.evaluate(() => (window as any).__test.game.profile.currencies.gold as number);
  const gold0 = await gold();
  for (let i = 0; i < 12; i++) {
    const st = await page.evaluate(() => {
      const d = (window as any).__test.dungeon;
      const v = d.sim?.view();
      return { phase: d.phase, tp: v?.phase, busy: v?.busy, ap: v?.ap, hp: v?.hpFrac, pot: v?.potions };
    });
    if (st.phase !== 'combat' || st.tp === 'over') break;
    if (st.tp !== 'player' || st.busy) {
      await advance(page, 0.5);
      i--;
      continue;
    }
    if (st.hp < 0.45 && st.pot > 0) await page.keyboard.press('Digit5');
    for (let k = 0; k < 3; k++) (await page.keyboard.press('Digit1'), await advance(page, 0.6));
    await page.keyboard.press('Space');
    await advance(page, 0.6);
  }
  await advanceUntil(page, () => (window as any).__test.dungeon.phase === 'modal', 10, 'écran de récompense');
  await expect(page.locator('.dg-modal')).toBeVisible();
  expect(await gold()).toBeGreaterThan(gold0);
  expect(errors).toEqual([]);
});

test('donjon : après une salle, « Rentrer avec le coffre » rapporte le coffre d’expédition', async ({ page }) => {
  const { errors } = await bootGame(page);
  await applyPreset(page, 'midgame');
  await enterDungeon(page, 1);
  await expect(page.locator('.ri-curse')).toHaveCount(3);
  await page.locator('.ri-curse').first().click();
  await expect(page.locator('.ri-curse.on')).toHaveCount(1);
  await startFirstFight(page);
  await expect(page.locator('.dg-chest')).toBeVisible();
  const before = await page.evaluate(() => (window as any).__test.game.profile.inventory.length as number);
  await advanceUntil(page, () => (window as any).__test.dungeon.sim?.view().phase === 'player', 12, 'tour du joueur');
  await page.evaluate(() => {
    const sim = (window as any).__test.dungeon.sim;
    for (const e of sim.enemies) (e.hp = 0), (e.alive = false);
    sim.outcome = 'victory';
  });
  await advanceUntil(page, () => (window as any).__test.dungeon.phase === 'modal', 10, 'choix après la salle');
  // malédiction (+1) et combat (+1) : coffre Inhabituel
  expect(await page.evaluate(() => (window as any).__test.dungeon.run.chestPts)).toBe(2);
  await page.locator('.dg-modal .btn', { hasText: 'Rentrer avec le coffre' }).click();
  await expect(page.locator('.dg-modal h2', { hasText: 'Retour avec le coffre' })).toBeVisible();
  const after = await page.evaluate(() => (window as any).__test.game.profile.inventory.length as number);
  expect(after).toBeGreaterThan(before);
  await page.locator('.dg-modal .btn', { hasText: 'Retour à la salle' }).click();
  await expect(page.locator('body')).not.toHaveClass(/mode-dungeon/, { timeout: 10_000 });
  expect(errors).toEqual([]);
});
