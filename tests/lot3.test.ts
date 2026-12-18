/**
 * Lot 3 : fragments de clé, bestiaire (D22).
 */
import { describe, expect, it } from 'vitest';
import { computeReward } from '../src/combat/DungeonRun';
import { Game, KEY_SHARDS } from '../src/game/Game';
import { deserializeProfile, serializeProfile } from '../src/game/state';
import { MemoryStore, SaveSystem } from '../src/game/SaveSystem';

const ctx = (kind: 'fight' | 'elite' | 'boss') => {
  let s = 7;
  return { act: 1, floor: 2, kind, playerLevel: 10, lootMult: 1, goldFind: 0, firstKill: false, u32: () => (s = (s * 1664525 + 1013904223) >>> 0) };
};

describe('fragments de clé', () => {
  it('une élite donne 1 fragment (plus de clé entière), un gardien 2, un combat 0', () => {
    const e = computeReward(ctx('elite'));
    expect(e.shards).toBe(1);
    expect(e.currencies.shadowKey).toBeUndefined();
    expect(computeReward(ctx('boss')).shards).toBe(2);
    expect(computeReward(ctx('fight')).shards).toBe(0);
  });
  it(`${KEY_SHARDS} fragments forment une Clé rouillée ; le reste est conservé`, () => {
    const g = new Game(new SaveSystem(new MemoryStore()));
    const k0 = g.profile.currencies.shadowKey;
    expect(g.addKeyShards(1)).toEqual({ keys: 0, shards: 1 });
    expect(g.addKeyShards(2)).toEqual({ keys: 1, shards: 0 });
    expect(g.addKeyShards(2)).toEqual({ keys: 0, shards: 2 });
    expect(g.addKeyShards(2)).toEqual({ keys: 1, shards: 1 });
    expect(g.profile.currencies.shadowKey).toBe(k0 + 2);
  });
});

describe('bestiaire', () => {
  it('compte les ennemis vaincus, retient les faiblesses, survit à la sauvegarde', () => {
    const g = new Game(new SaveSystem(new MemoryStore()));
    g.recordBestiary(['a1_skel', 'a1_skel', 'a1_archer'], ['a1_archer']);
    g.recordBestiary(['a1_skel'], ['a1_archer']);
    expect(g.profile.bestiary).toEqual({ a1_skel: 3, a1_archer: 1 });
    expect(g.profile.weakKnown).toEqual(['a1_archer']);
    g.profile.keyShards = 2;
    const p = deserializeProfile(serializeProfile(g.profile));
    expect(p.bestiary).toEqual({ a1_skel: 3, a1_archer: 1 });
    expect(p.weakKnown).toEqual(['a1_archer']);
    expect(p.keyShards).toBe(2);
  });
  it('rejette des données de bestiaire invalides', () => {
    const g = new Game(new SaveSystem(new MemoryStore()));
    const raw = JSON.parse(serializeProfile(g.profile));
    raw.bestiary = { a1_skel: -4, ok: 2, bad: 'x' };
    raw.weakKnown = ['a1_skel', 5, 'a1_skel'];
    raw.keyShards = 'trois';
    const p = deserializeProfile(JSON.stringify(raw));
    expect(p.bestiary).toEqual({ ok: 2 });
    expect(p.weakKnown).toEqual(['a1_skel']);
    expect(p.keyShards).toBe(0);
  });
});
