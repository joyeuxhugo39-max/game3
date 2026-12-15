import { describe, expect, it } from 'vitest';
import { BASE_RARITY_WEIGHTS, CHESTS, CHEST_ORDER, PITY, Rarity } from '../src/config/gameConfig';
import { Rng } from '../src/core/rng';
import { applyPity, buildRarityTable, chanceAtLeastOne, formatPercent, rollRarity } from '../src/loot/RaritySystem';

/** Générateur u32 déterministe pour des tests reproductibles. */
function u32Source(seed: number) {
  const rng = new Rng(seed);
  return () => Math.floor(rng.next() * 4294967296) >>> 0;
}

describe('RaritySystem', () => {
  it('normalise précisément les poids (somme 100,01 %)', () => {
    const t = buildRarityTable(BASE_RARITY_WEIGHTS);
    const sum = t.probabilities.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 12);
    expect(t.probabilities[Rarity.Common]).toBeCloseTo(75 / 100.01, 12);
    expect(t.probabilities[Rarity.Mythic]).toBeCloseTo(0.01 / 100.01, 12);
  });

  it('chaque table de coffre est valide et normalisée', () => {
    for (const id of CHEST_ORDER) {
      const t = buildRarityTable(CHESTS[id].weights);
      expect(t.probabilities.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      expect(t.probabilities.every((p) => p >= 0)).toBe(true);
    }
  });

  it('100 000 tirages respectent les probabilités (test du χ² + intervalles à 5σ)', () => {
    const N = 100_000;
    const counts = [0, 0, 0, 0, 0, 0];
    const src = u32Source(12345);
    for (let i = 0; i < N; i++) counts[rollRarity(BASE_RARITY_WEIGHTS, src)]++;
    const probs = buildRarityTable(BASE_RARITY_WEIGHTS).probabilities;
    for (let r = 0; r < 6; r++) {
      const exp = probs[r] * N;
      const sigma = Math.sqrt(N * probs[r] * (1 - probs[r]));
      expect(Math.abs(counts[r] - exp)).toBeLessThanOrEqual(5 * sigma + 1);
    }
    // χ² sur les 5 premières classes (la mythique a une espérance de 10).
    let chi2 = 0;
    for (let r = 0; r < 6; r++) chi2 += (counts[r] - probs[r] * N) ** 2 / (probs[r] * N);
    // 5 degrés de liberté : seuil 99,9 % ≈ 20,5
    expect(chi2).toBeLessThan(20.5);
  });

  it('tirages indépendants : pas d’autocorrélation entre tirages successifs', () => {
    const N = 100_000;
    const src = u32Source(777);
    let prevRare = false;
    let rareAfterRare = 0;
    let rareCount = 0;
    let rareTotal = 0;
    for (let i = 0; i < N; i++) {
      const r = rollRarity(BASE_RARITY_WEIGHTS, src) >= Rarity.Rare;
      if (r) rareTotal++;
      if (prevRare) {
        rareCount++;
        if (r) rareAfterRare++;
      }
      prevRare = r;
    }
    const pRare = rareTotal / N;
    const pCond = rareAfterRare / rareCount;
    const sigma = Math.sqrt(pRare * (1 - pRare) / rareCount);
    expect(Math.abs(pCond - pRare)).toBeLessThan(5 * sigma);
  });

  it('Protection du Destin : promotion uniquement au rang Rare, jamais au-delà', () => {
    const pity = { enabled: true, counter: 0 };
    let promoted = 0;
    for (let i = 0; i < PITY.threshold - 1; i++) expect(applyPity(Rarity.Common, pity).promoted).toBe(false);
    const r = applyPity(Rarity.Common, pity);
    expect(r.promoted).toBe(true);
    expect(r.rarity).toBe(Rarity.Rare);
    expect(pity.counter).toBe(0);
    // Un tirage Rare+ naturel remet le compteur à zéro
    for (let i = 0; i < 10; i++) applyPity(Rarity.Uncommon, pity);
    applyPity(Rarity.Epic, pity);
    expect(pity.counter).toBe(0);
    // Désactivée : jamais de promotion
    const off = { enabled: false, counter: 0 };
    for (let i = 0; i < 500; i++) if (applyPity(Rarity.Common, off).promoted) promoted++;
    expect(promoted).toBe(0);
  });

  it('avec Protection du Destin, la part Épique+ reste inchangée sur 100 000 tirages', () => {
    const N = 100_000;
    const src = u32Source(99);
    const pity = { enabled: true, counter: 0 };
    let epicPlus = 0;
    let rarePlus = 0;
    for (let i = 0; i < N; i++) {
      const r = applyPity(rollRarity(BASE_RARITY_WEIGHTS, src), pity).rarity;
      if (r >= Rarity.Epic) epicPlus++;
      if (r >= Rarity.Rare) rarePlus++;
    }
    const probs = buildRarityTable(BASE_RARITY_WEIGHTS).probabilities;
    const pEpic = probs[3] + probs[4] + probs[5];
    const sigma = Math.sqrt(N * pEpic * (1 - pEpic));
    expect(Math.abs(epicPlus - pEpic * N)).toBeLessThan(5 * sigma);
    // la protection augmente la part Rare+ (≥ valeur de base)
    expect(rarePlus / N).toBeGreaterThan(probs[2] + pEpic);
  });

  it('probabilité cumulée : 0,5 % sur 200 ouvertures n’est PAS une garantie', () => {
    const p = chanceAtLeastOne(BASE_RARITY_WEIGHTS, Rarity.Legendary, 200);
    expect(p).toBeGreaterThan(0.6);
    expect(p).toBeLessThan(0.7);
  });

  it('formatage français des pourcentages', () => {
    expect(formatPercent(0.75 / 1.0001)).toBe('74,99 %');
    expect(formatPercent(0.0001 / 1.0001)).toBe('0,0100 %');
  });
});
