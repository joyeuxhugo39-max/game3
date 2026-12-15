import { describe, expect, test } from 'vitest';
import { ACTS, Rarity } from '../src/config/gameConfig';
import { Rng } from '../src/core/rng';
import { ACT_COMBAT, buildEncounter, ENEMIES } from '../src/combat/content';
import { CombatSim, HeroInit, LANES } from '../src/combat/CombatSim';
import { applyBlessing, BLESSINGS, computeReward, generateMap, NODE_INFO, newRun, reachable, rewardItems } from '../src/combat/DungeonRun';
import { ICON_PATHS } from '../src/assets/iconPaths';
import { computeStats, Equipment } from '../src/game/stats';
import { createItem, verifyItem } from '../src/loot/LootEngine';
import { UNIQUES } from '../src/loot/uniques';

const ENTRY = [
  { lvl: 7, ilvl: 7 },
  { lvl: 17, ilvl: 18 },
  { lvl: 31, ilvl: 34 },
  { lvl: 46, ilvl: 50 },
];

/** Héros de référence d'un palier : équipement Inhabituel/Rare au niveau de l'acte. */
function refHero(act: number, seed: number, rarity = Rarity.Rare, extra?: string): HeroInit {
  const { lvl, ilvl } = ENTRY[act - 1];
  const cats: Record<string, string> = { weapon: 'sword', helmet: 'helmet', armor: 'armor', gloves: 'gloves', boots: 'boots', ring1: 'ring', ring2: 'ring', amulet: 'amulet', offhand: 'shield' };
  const eq: Equipment = {};
  let k = 0;
  for (const [slot, cat] of Object.entries(cats)) {
    const r = k % 2 === 0 ? rarity : Math.max(Rarity.Uncommon, rarity - 1);
    (eq as Record<string, unknown>)[slot] = createItem({ seed: seed * 31 + k++, rarity: r, ilvl, source: 'ordinary', act, category: cat as never });
  }
  if (extra) {
    const u = UNIQUES.find((x) => x.id === extra)!;
    const it = createItem({ seed: seed + 7, rarity: u.rarity, ilvl: Math.max(ilvl, u.minIlvl), source: 'boss', act: u.bossAct ?? act, uniqueId: u.id });
    const slot = { sword: 'weapon', dagger: 'weapon', axe: 'weapon', bow: 'weapon', staff: 'weapon', helmet: 'helmet', armor: 'armor', gloves: 'gloves', boots: 'boots', ring: 'ring1', amulet: 'amulet', shield: 'offhand' }[it.category]!;
    (eq as Record<string, unknown>)[slot] = it;
    if (slot === 'weapon' && (it.category === 'bow' || it.category === 'staff')) delete (eq as Record<string, unknown>).offhand;
  }
  return { id: 'p' + seed, name: 'Bot', stats: computeStats(lvl, eq), style: 'melee' };
}

type BotKind = 'skilled' | 'passive';

/** Bot : réagit aux télégraphes avec un temps de réaction humain. */
function runBot(sim: CombatSim, kind: BotKind, maxTime = 400): void {
  const reaction = 0.3;
  while (sim.outcome === 'running' && sim.time < maxTime) {
    const v = sim.view();
    for (const h of v.heroes) {
      if (!h.alive) continue;
      if (h.hp < h.hpMax * 0.4 && h.potions > 0) sim.command(h.id, { t: 'potion' });
      if (kind === 'passive') {
        if (h.skillLeft <= 0) sim.command(h.id, { t: 'skill' });
        continue;
      }
      // priorité : interrompre une canalisation / briser un bouclier
      const channel = v.enemies.find((e) => e.alive && e.cast?.channel);
      if (h.skillLeft <= 0) {
        if (channel) sim.command(h.id, { t: 'target', uid: channel.uid });
        sim.command(h.id, { t: 'skill' });
      }
      const hazards = new Set(v.hazards.filter((z) => z.left > 0.5).map((z) => z.lane));
      for (const e of v.enemies) {
        const c = e.cast;
        if (!e.alive || !c || c.channel || !c.lanes.includes(h.lane)) continue;
        const left = c.dur - c.t;
        if (c.t < reaction) continue;
        if (c.parry && !c.punish) {
          if (left <= 0.16 && h.parryLeft <= 0) sim.command(h.id, { t: 'parry' });
        } else if (!c.all) {
          const safe = [0, 1, 2].filter((l) => !c.lanes.includes(l) && !hazards.has(l));
          const pool = safe.length ? safe : [0, 1, 2].filter((l) => !c.lanes.includes(l));
          if (pool.length) {
            const best = pool.sort((a, b) => Math.abs(a - h.lane) - Math.abs(b - h.lane))[0];
            sim.command(h.id, { t: 'goto', lane: best });
          }
        }
      }
      if (hazards.has(h.lane)) {
        const free = [0, 1, 2].filter((l) => !hazards.has(l));
        if (free.length) sim.command(h.id, { t: 'goto', lane: free.sort((a, b) => Math.abs(a - h.lane) - Math.abs(b - h.lane))[0] });
      }
    }
    sim.tick();
  }
}

function fight(act: number, kind: 'fight' | 'elite' | 'boss', seed: number, bot: BotKind, rarity = Rarity.Rare, depth = 1) {
  const rng = new Rng(seed);
  const enc = buildEncounter(act, kind, depth, () => rng.next());
  const sim = new CombatSim({ seed, act, encounter: enc, heroes: [refHero(act, seed, rarity)] });
  runBot(sim, bot);
  return sim;
}

describe('contenu', () => {
  test('tous les ennemis ont des motifs valides et chaque acte a son boss', () => {
    for (const e of Object.values(ENEMIES)) {
      expect(e.patterns.length).toBeGreaterThan(0);
      for (const p of e.patterns) {
        expect(p.windup).toBeGreaterThan(0);
        if (p.then) expect(e.patterns.some((x) => x.id === p.then)).toBe(true);
      }
      if (e.boss) for (const ph of e.boss.phases) if (ph.cast) expect(e.patterns.some((x) => x.id === ph.cast)).toBe(true);
    }
    for (const a of ACTS) expect(ENEMIES[a.bossId]).toBeTruthy();
  });
  test('icônes des salles', () => {
    for (const n of Object.values(NODE_INFO)) expect(ICON_PATHS[n.icon], n.icon).toBeTruthy();
  });
});

describe('simulation', () => {
  test('déterministe : même graine → même déroulé', () => {
    const a = fight(1, 'fight', 42, 'skilled');
    const b = fight(1, 'fight', 42, 'skilled');
    expect(a.time).toBe(b.time);
    expect(a.summary()).toEqual(b.summary());
  });

  test('commandes invalides refusées', () => {
    const sim = new CombatSim({ seed: 1, act: 1, encounter: buildEncounter(1, 'fight', 0, () => 0.3), heroes: [refHero(1, 1)] });
    const id = sim.heroes[0].id;
    expect(sim.command(id, { t: 'goto', lane: 7 })).toBe(false);
    expect(sim.command(id, { t: 'goto', lane: 1.5 })).toBe(false);
    expect(sim.command('inconnu', { t: 'parry' })).toBe(false);
    expect(sim.command(id, { t: 'target', uid: 999 })).toBe(false);
    expect(sim.command(id, { t: 'potion' })).toBe(false); // PV pleins
    expect(sim.command(id, { t: 'parry' })).toBe(true);
    expect(sim.command(id, { t: 'parry' })).toBe(false); // recharge
    expect(sim.heroes[0].lane).toBeLessThan(LANES);
  });

  test('parade parfaite : aucun dégât et l’ennemi vacille', () => {
    const sim = new CombatSim({ seed: 3, act: 1, encounter: { kind: 'fight', spawns: [{ id: 'a1_skel', lane: 1, row: 0 }] }, heroes: [refHero(1, 3)] });
    const h = sim.heroes[0];
    h.lane = 1;
    sim.enemies[0].hp = sim.enemies[0].hpMax = 1e7;
    let parried = 0;
    let hurt = 0;
    for (let i = 0; i < 30 * 30 && sim.outcome === 'running'; i++) {
      const e = sim.enemies[0];
      if (e.cast && e.cast.end - sim.time <= 0.1 && e.cast.end - sim.time > 0.05) sim.command(h.id, { t: 'parry' });
      sim.tick();
      for (const ev of sim.drainEvents()) {
        if (ev.k === 'parry' && ev.perfect) parried++;
        if (ev.k === 'hurt') hurt++;
      }
    }
    expect(parried).toBeGreaterThan(0);
    expect(hurt).toBe(0);
  });

  test('compensation de latence : un joueur distant peut encore parer', () => {
    const sim = new CombatSim({ seed: 5, act: 1, encounter: { kind: 'fight', spawns: [{ id: 'a1_skel', lane: 1, row: 0 }] }, heroes: [refHero(1, 5)] });
    const h = sim.heroes[0];
    h.lane = 1;
    sim.enemies[0].hp = sim.enemies[0].hpMax = 1e7;
    sim.setLag(h.id, 0.15);
    let perfect = 0;
    let pressAt = -1;
    for (let i = 0; i < 30 * 20 && sim.outcome === 'running'; i++) {
      const e = sim.enemies[0];
      // le client voit l'impact avec 75 ms de retard, sa commande arrive 75 ms plus tard :
      // la parade atteint l'hôte ~0,1 s APRÈS l'impact réel
      if (e.cast) pressAt = e.cast.end + 0.1;
      if (pressAt > 0 && sim.time >= pressAt) {
        sim.command(h.id, { t: 'parry' });
        pressAt = -1;
      }
      sim.tick();
      for (const ev of sim.drainEvents()) if (ev.k === 'parry' && ev.perfect) perfect++;
    }
    expect(perfect).toBeGreaterThan(0);
  });

  test('tous les pouvoirs uniques fonctionnent en combat', () => {
    for (const u of UNIQUES) {
      const rng = new Rng(9);
      const sim = new CombatSim({ seed: 9, act: 2, encounter: buildEncounter(2, 'fight', 1, () => rng.next()), heroes: [refHero(2, 9, Rarity.Rare, u.id)] });
      runBot(sim, 'skilled', 120);
      expect(sim.outcome, u.id).not.toBe('running');
    }
  });
});

describe('équilibrage (bots)', () => {
  const N = 24;
  const rate = (act: number, kind: 'fight' | 'elite' | 'boss', bot: BotKind, rarity = Rarity.Rare) => {
    let w = 0;
    for (let s = 0; s < N; s++) if (fight(act, kind, 1000 + s, bot, rarity).outcome === 'victory') w++;
    return w / N;
  };

  for (let act = 1; act <= 4; act++) {
    test(`acte ${act} : un joueur attentif gagne les combats, un joueur passif échoue face au boss`, () => {
      const fightsSkilled = rate(act, 'fight', 'skilled');
      const bossSkilled = rate(act, 'boss', 'skilled');
      const bossPassive = rate(act, 'boss', 'passive');
      console.log(`acte ${act} — combats ${fightsSkilled.toFixed(2)} | boss attentif ${bossSkilled.toFixed(2)} | boss passif ${bossPassive.toFixed(2)}`);
      expect(fightsSkilled).toBeGreaterThanOrEqual(0.9);
      expect(bossSkilled).toBeGreaterThanOrEqual(0.5);
      expect(bossPassive).toBeLessThanOrEqual(0.35);
      expect(bossSkilled - bossPassive).toBeGreaterThanOrEqual(0.4);
    });
  }

  test('durée des combats : ni expédiés ni interminables', () => {
    for (let act = 1; act <= 4; act++) {
      const sims = Array.from({ length: 8 }, (_, s) => fight(act, 'fight', 50 + s, 'skilled'));
      const avg = sims.reduce((a, s) => a + s.time, 0) / sims.length;
      const boss = Array.from({ length: 6 }, (_, s) => fight(act, 'boss', 80 + s, 'skilled')).filter((s) => s.outcome === 'victory');
      const bavg = boss.reduce((a, s) => a + s.time, 0) / Math.max(1, boss.length);
      console.log(`acte ${act} — combat ${avg.toFixed(1)} s, boss ${bavg.toFixed(1)} s, puissance conseillée ${ACT_COMBAT[act - 1].power}, réf ${refHero(act, 1).stats.power}`);
      expect(avg).toBeGreaterThan(8);
      expect(avg).toBeLessThan(45);
      expect(bavg).toBeGreaterThan(35);
      expect(bavg).toBeLessThan(150);
    }
  });
});

describe('expédition', () => {
  test('carte : 5 étages, boss au bout, tous les nœuds atteignables', () => {
    for (let s = 0; s < 50; s++) {
      const m = generateMap(s, 1 + (s % 4));
      expect(m.nodes.filter((n) => n.kind === 'boss').length).toBe(1);
      const seen = new Set<number>([0]);
      for (const n of m.nodes) if (seen.has(n.id)) n.next.forEach((x) => seen.add(x));
      expect(seen.size).toBe(m.nodes.length);
    }
  });
  test('progression : seuls les nœuds reliés sont accessibles', () => {
    const run = newRun(7, 1);
    expect(reachable(run).map((n) => n.floor)).toEqual([0]);
    run.at = 0;
    for (const n of reachable(run)) expect(n.floor).toBe(1);
  });
  test('sanctuaires : effets appliqués', () => {
    const run = newRun(1, 1);
    for (const b of BLESSINGS) applyBlessing(run, b.id);
    expect(run.mods.dmg).toBeGreaterThan(1);
    expect(run.lootMult).toBe(2);
    expect(run.potions).toBe(5);
  });
  test('récompenses : boss = coffre de boss, premier boss = Sceau légendaire, objets vérifiables', () => {
    const rng = new Rng(4);
    const r = computeReward({ act: 2, floor: 4, kind: 'boss', playerLevel: 20, lootMult: 1, goldFind: 0, firstKill: true, u32: () => rng.nextU32() });
    expect(r.bossChest).toBe(true);
    expect(r.currencies.legendSeal).toBe(1);
    const t = computeReward({ act: 1, floor: 2, kind: 'treasure', playerLevel: 8, lootMult: 1, goldFind: 0, firstKill: false, u32: () => rng.nextU32() });
    const items = rewardItems(t, 1);
    expect(items.length).toBe(1);
    for (const it of items) expect(verifyItem(it)).toEqual([]);
  });
});
