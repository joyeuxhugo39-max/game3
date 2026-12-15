import { describe, expect, it } from 'vitest';
import { RARITIES, Rarity } from '../src/config/gameConfig';
import { Rng } from '../src/core/rng';
import { createItem, eligibleUniques, generateItem, verifyItem } from '../src/loot/LootEngine';
import { AFFIXES, CATEGORY_ORDER, ITEM_BASES } from '../src/loot/itemData';
import { UNIQUES } from '../src/loot/uniques';

describe('LootEngine', () => {
  it('génération déterministe : même spécification ⇒ même objet', () => {
    const spec = { seed: 123456, rarity: Rarity.Epic, ilvl: 20, source: 'ordinary' as const, act: 1 };
    expect(generateItem(spec)).toEqual(generateItem(spec));
  });

  it('10 000 objets : nombre d’affixes conforme à la rareté, valeurs finies, verifyItem OK', () => {
    const rng = new Rng(42);
    for (let i = 0; i < 10_000; i++) {
      const rarity = rng.int(0, 5) as Rarity;
      const item = createItem({ seed: rng.int(0, 2 ** 31), rarity, ilvl: rng.int(1, 75), source: 'ordinary', act: rng.int(1, 4) });
      if (!item.uniqueId) {
        const [lo, hi] = RARITIES[rarity].affixes;
        expect(item.affixes.length).toBeGreaterThanOrEqual(Math.min(lo, hi));
        expect(item.affixes.length).toBeLessThanOrEqual(hi);
        // pas de doublon d'affixe
        expect(new Set(item.affixes.map((a) => a.key)).size).toBe(item.affixes.length);
        for (const a of item.affixes) expect(AFFIXES[a.key].categories).toContain(item.category);
      } else {
        expect(rarity).toBeGreaterThanOrEqual(Rarity.Legendary);
      }
      for (const a of item.affixes) expect(Number.isFinite(a.value) && a.value > 0).toBe(true);
      expect(item.name.length).toBeGreaterThan(2);
      expect(item.value).toBeGreaterThan(0);
      expect(verifyItem(item)).toEqual([]);
    }
  });

  it('verifyItem détecte une falsification', () => {
    const item = createItem({ seed: 99, rarity: Rarity.Rare, ilvl: 10, source: 'ordinary', act: 1 });
    const forged = { ...item, affixes: item.affixes.map((a) => ({ ...a, value: a.value * 10 })) };
    expect(verifyItem(forged).length).toBeGreaterThan(0);
    expect(verifyItem({ ...item, upgrade: 99 })).toContain('amélioration invalide');
    expect(verifyItem({ ...item, rarity: Rarity.Mythic })).not.toEqual([]);
  });

  it('les raretés supérieures sont plus puissantes en moyenne', () => {
    const rng = new Rng(7);
    const avgAffixes = [0, 1, 2, 3].map((r) => {
      let s = 0;
      for (let i = 0; i < 2000; i++) s += generateItem({ seed: rng.int(0, 2 ** 31), rarity: r, ilvl: 30, source: 'ordinary', act: 1 }).affixes.length;
      return s / 2000;
    });
    for (let i = 1; i < avgAffixes.length; i++) expect(avgAffixes[i]).toBeGreaterThan(avgAffixes[i - 1]);
  });

  it('12 catégories, chacune avec des bases dès le niveau 1', () => {
    expect(CATEGORY_ORDER.length).toBe(12);
    for (const c of CATEGORY_ORDER) expect(ITEM_BASES.some((b) => b.category === c && b.minIlvl === 1)).toBe(true);
  });

  it('au moins 20 objets uniques, tous complets et générables', () => {
    expect(UNIQUES.length).toBeGreaterThanOrEqual(20);
    const ids = new Set<string>();
    for (const u of UNIQUES) {
      expect(ids.has(u.id)).toBe(false);
      ids.add(u.id);
      expect(u.power.text.length).toBeGreaterThan(10);
      expect(u.lore.length).toBeGreaterThan(10);
      const it = generateItem({ seed: 1, rarity: u.rarity, ilvl: Math.max(u.minIlvl, 30), source: u.bossAct ? 'boss' : 'ordinary', act: u.bossAct ?? 1, uniqueId: u.id });
      expect(it.name).toBe(u.name);
      expect(it.affixes.length).toBe(u.affixes.length);
    }
  });

  it('les exclusivités de boss ne sortent que des coffres de boss de leur acte', () => {
    const fromOrdinary = eligibleUniques(Rarity.Legendary, 75, 'ordinary', 1);
    expect(fromOrdinary.some((u) => u.bossAct !== undefined)).toBe(false);
    const fromBoss = eligibleUniques(Rarity.Legendary, 75, 'boss', 2);
    expect(fromBoss.some((u) => u.bossAct === 2)).toBe(true);
    expect(fromBoss.some((u) => u.bossAct !== undefined && u.bossAct !== 2)).toBe(false);
  });

  it('les objets maudits portent une malédiction', () => {
    const it = generateItem({ seed: 5, rarity: Rarity.Rare, ilvl: 10, source: 'cursed', act: 1 });
    expect(it.curse).toBeDefined();
    const normal = generateItem({ seed: 5, rarity: Rarity.Rare, ilvl: 10, source: 'ordinary', act: 1 });
    expect(normal.curse).toBeUndefined();
  });
});

describe('Icônes', () => {
  it('toutes les icônes référencées existent', async () => {
    const { ICON_PATHS } = await import('../src/assets/iconPaths');
    const { CURRENCIES } = await import('../src/config/gameConfig');
    const missing: string[] = [];
    for (const b of ITEM_BASES) if (!ICON_PATHS[b.icon]) missing.push(b.icon);
    for (const c of Object.values(CURRENCIES)) if (!ICON_PATHS[c.icon]) missing.push(c.icon);
    expect(missing).toEqual([]);
  });
});
