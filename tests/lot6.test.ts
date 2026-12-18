import { describe, expect, it } from 'vitest';
import { ACTS } from '../src/config/gameConfig';
import { ACT_COMBAT, ACT_ROSTER, BOSS_IDS, buildEncounter, ENEMIES } from '../src/combat/content';
import { TurnCombat } from '../src/combat/TurnCombat';
import { Rng } from '../src/core/rng';
import { deserializeProfile, newProfile, serializeProfile } from '../src/game/state';
import { UNIQUES } from '../src/loot/uniques';
import { refHero } from './helpers/refHero';

describe('lot 6 : Volcan et Ys la Noyée', () => {
  it('cinq zones, cinq gardiens, au moins 15 types d’ennemis distincts', () => {
    expect(ACTS.length).toBe(5);
    expect(ACT_ROSTER.length).toBe(ACTS.length);
    expect(ACT_COMBAT.length).toBe(ACTS.length);
    expect(BOSS_IDS.length).toBe(ACTS.length);
    ACTS.forEach((a, i) => expect(a.bossId).toBe(BOSS_IDS[i]));
    const kinds = new Set(ACT_ROSTER.flat());
    expect(kinds.size).toBeGreaterThanOrEqual(15);
    for (const id of [...kinds, ...BOSS_IDS]) expect(ENEMIES[id], id).toBeDefined();
    // chaque gardien a des phases et une faiblesse annoncée
    for (const id of BOSS_IDS) expect(ENEMIES[id].boss?.phases.length, id).toBeGreaterThan(0);
  });

  it('le Volcan frappe par le feu, Ys par la malédiction', () => {
    const types = (ids: string[]) => new Set(ids.flatMap((id) => ENEMIES[id].patterns.map((p) => p.type)));
    expect(types([...ACT_ROSTER[3], 'velzhar']).has('void')).toBe(false);
    expect(types([...ACT_ROSTER[3], 'velzhar']).has('fire')).toBe(true);
    expect(types([...ACT_ROSTER[4], 'ysking']).has('void')).toBe(true);
  });

  it('les rencontres d’Ys n’utilisent que son bestiaire', () => {
    const rng = new Rng(5);
    for (let i = 0; i < 60; i++) {
      const enc = buildEncounter(5, i % 7 === 0 ? 'elite' : 'fight', i % 4, () => rng.next());
      for (const s of enc.spawns) expect(ACT_ROSTER[4]).toContain(s.id);
    }
    expect(buildEncounter(5, 'boss', 4, () => rng.next()).spawns[0].id).toBe('ysking');
  });

  it('une sauvegarde en zone 5 se recharge telle quelle', () => {
    const p = newProfile(0);
    p.act = 5;
    p.currentAct = 5;
    p.bossChests.push(5);
    p.endlessBest[5] = 3;
    const q = deserializeProfile(serializeProfile(p));
    expect(q.act).toBe(5);
    expect(q.currentAct).toBe(5);
    expect(q.bossChests).toContain(5);
    expect(q.endlessBest[5]).toBe(3);
    // une zone qui n'existe pas est refusée
    const bad = JSON.parse(serializeProfile(p));
    bad.act = 6;
    expect(deserializeProfile(JSON.stringify(bad)).act).toBe(1);
  });

  it('Targe-cloche d’Ys : exclusive au Roi d’Ys ; une parade frappe tous les ennemis', () => {
    const u = UNIQUES.find((x) => x.id === 'ysCrown');
    expect(u?.bossAct).toBe(5);
    const sim = new TurnCombat({
      seed: 21,
      act: 5,
      encounter: { kind: 'fight', spawns: [{ id: 'a5_drowned', lane: 1, row: 0 }, { id: 'a5_crab', lane: 0, row: 0 }, { id: 'a5_guard', lane: 2, row: 0 }] },
      heroes: [refHero(5, 21, undefined, 'ysCrown')],
    });
    const h = sim.heroes[0];
    expect(h.powers.has('ysBell')).toBe(true);
    const parryable = () => sim.enemies.some((e) => e.alive && sim.intentsOf(e.uid).some((x) => x.parry));
    for (let i = 0; i < 8 && !parryable(); i++) {
      sim.command(h.id, { t: 'end' });
      sim.flush();
    }
    const before = sim.enemies.map((e) => e.hp);
    sim.command(h.id, { t: 'guard' });
    sim.flush();
    sim.command(h.id, { t: 'end' });
    sim.flush();
    expect(h.perfects).toBeGreaterThan(0);
    // sans avoir frappé, chaque ennemi a perdu des PV (le glas touche tout le monde)
    sim.enemies.forEach((e, i) => expect(e.hp, e.def.id).toBeLessThan(before[i]));
  });
});
