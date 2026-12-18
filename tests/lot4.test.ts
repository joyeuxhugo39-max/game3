/**
 * Lot 4.2 : coffre d'expédition, malédictions volontaires, surprises, profondeurs sans fin (D23).
 */
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/combat/content';
import {
  CHEST_TIERS, chestGold, chestValue, chestPayout, chestRarity, computeReward, descend, encounterFor, floorsCleared, merchantStock, newRun, nextChestTier,
  pushYourLuck, ROOM_POINTS, SURPRISES, surpriseFor, toggleCurse,
} from '../src/combat/DungeonRun';
import { Rarity } from '../src/config/gameConfig';
import { Game } from '../src/game/Game';
import { deserializeProfile, serializeProfile } from '../src/game/state';
import { MemoryStore, SaveSystem } from '../src/game/SaveSystem';

let s = 11;
const u32 = () => (s = (s * 1664525 + 1013904223) >>> 0);

describe('coffre d’expédition', () => {
  it('monte de palier en palier, aux seuils affichés', () => {
    expect(CHEST_TIERS).toEqual([0, 2, 4, 6, 9, 13]);
    expect(chestRarity(0)).toBe(Rarity.Common);
    expect(chestRarity(1)).toBe(Rarity.Common);
    expect(chestRarity(2)).toBe(Rarity.Uncommon);
    expect(chestRarity(6)).toBe(Rarity.Epic);
    expect(chestRarity(12)).toBe(Rarity.Legendary);
    expect(chestRarity(40)).toBe(Rarity.Mythic);
    expect(nextChestTier(5)).toEqual({ rarity: Rarity.Epic, need: 1 });
    expect(nextChestTier(13)).toBeNull();
  });
  it('le contenu rapporté a exactement la rareté du coffre ; plus de doublons à chaque palier', () => {
    for (let pts = 0; pts <= 13; pts++) {
      const r = chestPayout(2, pts, 20, u32);
      expect(r.items).toHaveLength(1);
      expect(r.items[0].rarity).toBe(chestRarity(pts));
      expect(r.currencies.gold).toBe(chestGold(2, pts));
    }
    for (let i = 1; i < CHEST_TIERS.length; i++) expect(chestGold(1, CHEST_TIERS[i])).toBeGreaterThan(chestGold(1, CHEST_TIERS[i - 1]));
  });
  it('une expédition normale atteint au mieux Légendaire ; Mythique demande les profondeurs ou des malédictions', () => {
    // meilleure route : combat, élite, élite, élite, gardien = 1 + 2 + 2 + 2 + 3
    const best = ROOM_POINTS.fight + 3 * ROOM_POINTS.elite + ROOM_POINTS.boss;
    expect(chestRarity(best)).toBe(Rarity.Legendary);
    expect(chestRarity(best + 3)).toBe(Rarity.Mythic);
  });
  it('gain contre risque : continuer vaut le coup en forme, pas à bout de souffle (simulation)', () => {
    // à un point du palier Inhabituel, une salle de combat (+1)
    const fresh = pushYourLuck(1, 1, 14, 0.95, 1);
    expect(fresh.cont).toBeGreaterThan(fresh.bank);
    const weak = pushYourLuck(1, 1, 14, 0.25, 1);
    expect(weak.cont).toBeLessThan(weak.bank);
    // seuil de survie où continuer devient rentable (GAME_DESIGN §5.6) : ≈ 28 %, 43 %, 49 %, 49 %, 42 %
    const breakEven = CHEST_TIERS.slice(0, -1).map((t, i) => chestValue(1, t, 14) / chestValue(1, CHEST_TIERS[i + 1], 14));
    expect(breakEven.map((x) => Math.round(x * 100))).toEqual([28, 43, 49, 49, 42]);
    // juste après un palier, continuer d'une salle ne change rien : il faut viser le palier suivant
    const flat = pushYourLuck(1, 4, 14, 0.95, 1);
    expect(flat.cont).toBeLessThan(flat.bank);
  });
});

describe('malédictions volontaires', () => {
  it('chacune donne un point d’avance, se retire, et seulement avant la première salle', () => {
    const run = newRun(1, 1, 3);
    expect(toggleCurse(run, 'brittle')).toBe(true);
    expect(run.chestPts).toBe(1);
    expect(run.mods.taken).toBeCloseTo(1.2);
    expect(toggleCurse(run, 'rust')).toBe(true);
    expect(run.mods.dmg).toBeCloseTo(0.85);
    expect(toggleCurse(run, 'dry')).toBe(true);
    expect(run.potions).toBe(1);
    expect(run.chestPts).toBe(3);
    expect(toggleCurse(run, 'brittle')).toBe(true);
    expect(run.mods.taken).toBeCloseTo(1);
    expect(run.chestPts).toBe(2);
    run.at = 0;
    expect(toggleCurse(run, 'brittle')).toBe(false);
  });
  it('Gourde vide refusée avec moins de deux potions', () => {
    const run = newRun(1, 1, 1);
    expect(toggleCurse(run, 'dry')).toBe(false);
    expect(run.potions).toBe(1);
  });
});

describe('surprises', () => {
  it('taux observés = taux affichés (200 000 salles), seulement en salle de combat', () => {
    const counts: Record<string, number> = {};
    let fights = 0;
    for (let seed = 1; fights < 200_000; seed++) {
      const run = newRun(seed * 7919, 1 + (seed % 4));
      for (const n of run.map.nodes) {
        const x = surpriseFor(run, n);
        if (n.kind !== 'fight') {
          expect(x).toBeNull();
          continue;
        }
        fights++;
        if (x) counts[x] = (counts[x] ?? 0) + 1;
      }
    }
    for (const sp of SURPRISES) expect(Math.abs((counts[sp.id] ?? 0) / fights - sp.rate)).toBeLessThan(0.003);
  });
  it('la surprise d’une salle est fixe (revenir ne la retire pas)', () => {
    const run = newRun(42, 2);
    for (const n of run.map.nodes) expect(surpriseFor(run, n)).toBe(surpriseFor(run, n));
  });
  it('mimique et capitaine ont leur rencontre et leur butin ; le marchand vend 3 objets à prix affiché', () => {
    expect(ENEMIES.mimic).toBeTruthy();
    expect(ENEMIES.captain?.boss).toBeTruthy();
    let run = newRun(1, 1);
    let node = run.map.nodes[0];
    for (let seed = 1; ; seed++) {
      run = newRun(seed, 1);
      node = run.map.nodes.find((n) => surpriseFor(run, n) === 'captain')!;
      if (node) break;
    }
    expect(encounterFor(run, node, 5).spawns[0].id).toBe('captain');
    const base = { act: 1, floor: 1, kind: 'fight' as const, playerLevel: 10, lootMult: 1, goldFind: 0, firstKill: false, u32 };
    expect(computeReward({ ...base, surprise: 'captain' }).items).toHaveLength(1);
    expect(computeReward({ ...base, surprise: 'mimic' }).items).toHaveLength(1);
    const stock = merchantStock(run, node, 10);
    expect(stock).toHaveLength(3);
    for (const w of stock) expect(w.price).toBe(Math.round(40 * 2 ** w.rarity * 1));
  });
});

describe('profondeurs sans fin', () => {
  it('chaque gardien ouvre une carte plus bas ; le record est sauvegardé', () => {
    const run = newRun(9, 1, 3, true);
    run.at = run.map.nodes.length - 1;
    run.cleared.push(run.at);
    expect(floorsCleared(run)).toBe(5);
    descend(run);
    expect(run.depthBase).toBe(5);
    expect(run.at).toBe(-1);
    expect(floorsCleared(run)).toBe(5);
    const g = new Game(new SaveSystem(new MemoryStore()));
    expect(g.recordEndless(1, 7)).toBe(true);
    expect(g.recordEndless(1, 6)).toBe(false);
    const back = deserializeProfile(JSON.parse(JSON.stringify(serializeProfile(g.profile))));
    expect(back.endlessBest[1]).toBe(7);
  });
});
