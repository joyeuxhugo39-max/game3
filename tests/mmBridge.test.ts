import { describe, expect, it } from 'vitest';
import { withRng } from '../src/audio/mmBridge';
import { integerScale } from '../src/render/pixel/pixel';
import { STYLES } from '../src/audio/mm/client/music.js';
import { SFX_NAMES } from '../src/audio/mm/client/audio.js';

describe('pont vers Marée Morte (D13)', () => {
  it('withRng prête un générateur au code copié puis rend Math.random, même en cas d’erreur', () => {
    const original = Math.random;
    let n = 0;
    const rng = () => (n++ % 10) / 10;
    expect(withRng(rng, () => [Math.random(), Math.random()])).toEqual([0, 0.1]);
    expect(Math.random).toBe(original);
    expect(() =>
      withRng(rng, () => {
        throw new Error('x');
      }),
    ).toThrow('x');
    expect(Math.random).toBe(original);
  });

  it('les thèmes et bruitages utilisés par le jeu existent dans Marée Morte', () => {
    for (const t of ['sea', 'naval', 'epic', 'boss', 'day', 'fete', 'cite', 'night', 'swamp']) expect(STYLES[t], t).toBeDefined();
    for (const s of ['slash', 'hit', 'crit', 'shot', 'coin', 'chest', 'unlock', 'creak', 'forge', 'victory', 'roar', 'splash', 'paper', 'click'])
      expect(SFX_NAMES.has(s), s).toBe(true);
  });

  it('échelle entière des pixels d’art', () => {
    expect(integerScale(0.7)).toBe(1);
    expect(integerScale(1.4)).toBe(1);
    expect(integerScale(2.4)).toBe(2);
    expect(integerScale(3.6)).toBe(4);
    expect(integerScale(Number.NaN)).toBe(1);
  });
});
