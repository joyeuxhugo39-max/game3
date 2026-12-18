import { describe, expect, it } from 'vitest';
import { bartholomeLines, isaLines, isaReveal, lineAt, NPCS } from '../src/game/npcs';
import { newProfile } from '../src/game/state';

describe('lot 5.1 : PNJ qui parlent', () => {
  it('Bartholomé parle d’abord de ce qui presse, puis de ses répliques de Marée Morte', () => {
    const p = newProfile(0);
    const l0 = bartholomeLines(p);
    expect(l0[0]).toMatch(/cimetière/);
    expect(l0.slice(-NPCS.bartholome.greet.length)).toEqual(NPCS.bartholome.greet);
    p.bossChests.push(1);
    p.unlocks.dungeon = true;
    p.bossesDefeated.push('warden');
    p.endlessBest[1] = 7;
    const l1 = bartholomeLines(p);
    expect(l1[0]).toMatch(/coffre de capitaine/);
    expect(l1.some((l) => l.includes('7 étages'))).toBe(true);
    expect(l1.some((l) => /Roi squelette/.test(l))).toBe(false);
  });
  it('Isa répond selon l’onglet de la forge et selon la rareté révélée', () => {
    expect(isaLines('sealed')[0]).toMatch(/sceau/i);
    expect(isaLines('transmute')[0]).toMatch(/Trois objets/);
    expect(isaReveal(5)).not.toBe(isaReveal(2));
  });
  it('les répliques tournent en boucle', () => {
    const l = ['a', 'b', 'c'];
    expect([0, 1, 2, 3, 4, -1].map((n) => lineAt(l, n)).join('')).toBe('abcabc');
    expect(lineAt([], 3)).toBe('');
  });
});
