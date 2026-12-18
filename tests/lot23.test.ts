/**
 * Lot 2.3 : génération versionnée, Chance de trouvaille (D6), ensembles, armes évolutives.
 */
import { describe, expect, it } from 'vitest';
import { CHESTS, Rarity } from '../src/config/gameConfig';
import { Rng } from '../src/core/rng';
import { packItem, unpackItem } from '../src/game/state';
import { computeStats } from '../src/game/stats';
import { evolutionMult, evolutionStage } from '../src/loot/evolution';
import { createItem, generateItem, GEN_VERSION } from '../src/loot/LootEngine';
import { buildRarityTable, rollRarity, weightsWithFind } from '../src/loot/RaritySystem';
import { setBonuses, setCounts } from '../src/loot/sets';

const spec = (seed: number, rarity: Rarity, gv?: number) => ({ seed, rarity, ilvl: 30, source: 'ordinary' as const, act: 1, gv });

describe('génération versionnée', () => {
  it('version 1 : ni Chance de trouvaille ni pièce d’ensemble (objets d’avant le lot 2.3 inchangés)', () => {
    for (let s = 1; s <= 3000; s++) {
      const it = generateItem(spec(s, ((s % 4) + 1) as Rarity));
      expect(it.gv).toBe(1);
      expect(it.setId).toBeUndefined();
      expect(it.affixes.some((a) => a.key === 'findChance')).toBe(false);
    }
  });
  it('version 1 : même résultat avec ou sans `gv: 1` explicite', () => {
    for (let s = 1; s <= 500; s++) expect(generateItem(spec(s, Rarity.Rare, 1))).toEqual(generateItem(spec(s, Rarity.Rare)));
  });
  it('version 2 : pièces d’ensemble et Chance de trouvaille apparaissent ; les nouveaux objets sont en version 2', () => {
    let sets = 0;
    let find = 0;
    const n = 4000;
    for (let s = 1; s <= n; s++) {
      const it = generateItem(spec(s, Rarity.Rare, 2));
      if (it.setId) sets++;
      if (it.affixes.some((a) => a.key === 'findChance')) find++;
    }
    expect(sets).toBeGreaterThan(n * 0.03);
    expect(sets).toBeLessThan(n * 0.12);
    expect(find).toBeGreaterThan(0);
    expect(createItem(spec(7, Rarity.Rare)).gv).toBe(GEN_VERSION);
  });
  it('un unique n’est jamais une pièce d’ensemble', () => {
    for (let s = 1; s <= 600; s++) expect(generateItem(spec(s, Rarity.Legendary, 2)).setId).toBeUndefined();
  });
  it('sauvegarde : version et compteur d’ennemis survivent', () => {
    const it = createItem(spec(42, Rarity.Epic));
    it.kills = 137;
    const back = unpackItem(JSON.parse(JSON.stringify(packItem(it))));
    expect(back.gv).toBe(it.gv);
    expect(back.kills).toBe(137);
    expect(back.affixes).toEqual(it.affixes);
    expect(back.setId).toBe(it.setId);
  });
});

describe('Chance de trouvaille (D6)', () => {
  const w = CHESTS.ordinary.weights;
  it('0 % : la table du coffre telle quelle ; sinon même tableau pour la même entrée', () => {
    expect(weightsWithFind(w, 0)).toBe(w);
    expect(weightsWithFind(w, 30)).toBe(weightsWithFind(w, 30));
  });
  it('multiplie seulement les poids Rare et au-delà', () => {
    const f = weightsWithFind(w, 50);
    expect(f[0]).toBe(w[0]);
    expect(f[1]).toBe(w[1]);
    for (let r = 2; r < 6; r++) expect(f[r]).toBeCloseTo(w[r] * 1.5, 4);
  });
  it('taux observés sur 100 000 tirages = taux affichés (écart ≤ 3 σ)', () => {
    const f = weightsWithFind(w, 50);
    const probs = buildRarityTable(f).probabilities;
    const rng = new Rng(2026);
    const u32 = () => Math.floor(rng.next() * 2 ** 32) >>> 0;
    const N = 100_000;
    const count = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < N; i++) count[rollRarity(f, u32)]++;
    for (let r = 0; r < 6; r++) {
      const sigma = Math.sqrt(N * probs[r] * (1 - probs[r]));
      expect(Math.abs(count[r] - N * probs[r])).toBeLessThanOrEqual(3 * sigma + 1);
    }
  });
  it('plafonnée à 50 % dans la fiche', () => {
    const items: Record<string, ReturnType<typeof createItem>> = {};
    let s = 1;
    // un casque et une amulette portant l'affixe
    const stats = computeStats(60, {});
    expect(stats.findChance).toBe(0);
    for (const slot of ['helmet', 'amulet'] as const) {
      while (!items[slot]) {
        const it = generateItem({ ...spec(s++, Rarity.Epic, 2), category: slot === 'helmet' ? 'helmet' : 'amulet' });
        if (it.affixes.some((a) => a.key === 'findChance')) items[slot] = it;
      }
    }
    const st = computeStats(60, { helmet: items.helmet, amulet: items.amulet });
    expect(st.findChance).toBeGreaterThan(0);
    expect(st.findChance).toBeLessThanOrEqual(50);
  });
});

describe('ensembles', () => {
  it('deux bagues du même ensemble comptent pour une pièce ; bonus à 2 et 4 pièces', () => {
    const c = setCounts([
      { setId: 'contrebandier', category: 'ring' },
      { setId: 'contrebandier', category: 'ring' },
      { setId: 'contrebandier', category: 'helmet' },
    ]);
    expect(c.get('contrebandier')).toBe(2);
    expect(setBonuses(c)).toEqual({ goldFind: 25 });
    const c4 = setCounts(['ring', 'helmet', 'amulet', 'boots'].map((category) => ({ setId: 'contrebandier' as const, category: category as 'ring' })));
    expect(setBonuses(c4)).toEqual({ goldFind: 25, findChance: 15 });
  });
});

describe('armes évolutives', () => {
  it('paliers à 25, 100 et 300 ennemis ; +6 % de dégâts de base par palier', () => {
    expect([0, 24, 25, 99, 100, 299, 300, 5000].map(evolutionStage)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(evolutionMult(300)).toBeCloseTo(1.18, 6);
  });
  it('la fiche reflète l’évolution de l’arme portée', () => {
    const w = generateItem({ ...spec(5, Rarity.Rare, 2), category: 'sword' });
    const before = computeStats(10, { weapon: w }).dps;
    w.kills = 300;
    expect(computeStats(10, { weapon: w }).dps).toBeGreaterThan(before * 1.1);
  });
});
