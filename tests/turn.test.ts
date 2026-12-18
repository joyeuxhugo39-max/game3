/**
 * Combat au tour par tour (lot 3, D22) : déterminisme, règles d'action, garde, interruption, faiblesses, équilibrage.
 */
import { describe, expect, test } from 'vitest';
import { Rng } from '../src/core/rng';
import { buildEncounter, ENEMIES } from '../src/combat/content';
import { TurnCombat, TurnCommand, TURN } from '../src/combat/TurnCombat';
import { refHero } from './helpers/refHero';

type Bot = 'skilled' | 'passive';

/** Joue un tour complet selon une politique simple ; renvoie quand c'est à nouveau au joueur (ou fin). */
function playTurn(sim: TurnCombat, bot: Bot): void {
  const id = sim.heroes[0].id;
  const go = (c: TurnCommand) => {
    const ok = sim.command(id, c);
    sim.flush();
    return ok;
  };
  let guardN = 0;
  for (let safety = 0; safety < 12 && sim.phase === 'player' && sim.outcome === 'running'; safety++) {
    const v = sim.view();
    const h = sim.heroes[0];
    const alive = v.enemies.filter((e) => e.alive);
    if (bot === 'passive') {
      if (!go({ t: 'strike' })) go({ t: 'end' });
      continue;
    }
    const intents = alive.flatMap((e) => sim.intentsOf(e.uid).map((i) => ({ e, i })));
    const incoming = intents.filter((x) => x.i.kind !== 'stunned').reduce((s, x) => s + x.i.dmg, 0);
    const danger = intents.filter((x) => x.i.interrupt && x.i.kind !== 'stunned').sort((a, b) => b.i.dmg - a.i.dmg)[0];
    const parables = intents.filter((x) => x.i.parry && x.i.kind !== 'stunned').sort((a, b) => b.i.dmg - a.i.dmg);
    if (h.hp < h.hpMax * 0.35 && sim.canAct('potion')) {
      go({ t: 'potion' });
      continue;
    }
    if (danger && sim.canAct('break') && (danger.i.dmg > h.hpMax * 0.12 || danger.i.kind === 'channel')) {
      go({ t: 'target', uid: danger.e.uid });
      go({ t: 'break' });
      continue;
    }
    if (alive.length >= 3 && sim.canAct('skill')) {
      go({ t: 'skill' });
      continue;
    }
    if (incoming > h.hp * 0.45 && parables[guardN] && parables[guardN].i.dmg > h.hpMax * 0.08 && sim.canAct('guard')) {
      guardN++;
      go({ t: 'guard' });
      continue;
    }
    const weakest = [...alive].sort((a, b) => a.hp - b.hp)[0];
    if (weakest) go({ t: 'target', uid: weakest.uid });
    if (!go({ t: 'strike' })) go({ t: 'end' });
  }
  if (sim.phase === 'player') go({ t: 'end' });
  sim.flush();
}

function fight(act: number, kind: 'fight' | 'elite' | 'boss', seed: number, bot: Bot, depth = 1) {
  const rng = new Rng(seed);
  const sim = new TurnCombat({ seed, act, encounter: buildEncounter(act, kind, depth, () => rng.next()), heroes: [refHero(act, seed)], depthScale: 1 });
  while (sim.outcome === 'running' && sim.turn < 40) playTurn(sim, bot);
  return { win: sim.outcome === 'victory', turns: sim.turn, hp: sim.heroes[0].hp / sim.heroes[0].hpMax };
}

describe('combat au tour par tour', () => {
  test('déterministe : même graine et mêmes commandes → même combat', () => {
    const run = () => {
      const r = fight(2, 'fight', 42, 'skilled');
      return JSON.stringify(r);
    };
    expect(run()).toBe(run());
  });

  test('points d’action : coût, refus sans PA, fin de tour automatique', () => {
    const sim = new TurnCombat({ seed: 3, act: 1, encounter: { kind: 'fight', spawns: [{ id: 'a1_brute', lane: 1, row: 0 }] }, heroes: [refHero(1, 3)] });
    const id = sim.heroes[0].id;
    expect(sim.command(id, { t: 'break' })).toBe(true);
    sim.flush();
    expect(sim.heroes[0].ap).toBe(TURN.ap - 2);
    expect(sim.canAct('skill')).toBe(false); // 2 PA, il en reste 1
    expect(sim.command(id, { t: 'strike' })).toBe(true);
    sim.flush();
    expect(sim.turn).toBe(2); // plus de PA : le tour ennemi s'est joué
    expect(sim.phase).toBe('player');
  });

  test('garde : une attaque parable est entièrement parée', () => {
    const sim = new TurnCombat({ seed: 5, act: 1, encounter: { kind: 'fight', spawns: [{ id: 'a1_skel', lane: 1, row: 0 }] }, heroes: [refHero(1, 5)] });
    const e = sim.enemies[0];
    const strike = ENEMIES.a1_skel.patterns.find((p) => p.id === 'strike')!;
    e.intents = [{ p: strike, stunned: false }];
    const id = sim.heroes[0].id;
    const hp = sim.heroes[0].hp;
    sim.command(id, { t: 'guard' });
    sim.flush();
    sim.command(id, { t: 'end' });
    sim.flush();
    expect(sim.heroes[0].hp).toBe(hp);
    expect(sim.heroes[0].perfects).toBe(1);
  });

  test('Briser interrompt une attaque lourde ; garder contre le Regard est puni', () => {
    const sim = new TurnCombat({ seed: 6, act: 1, encounter: { kind: 'fight', spawns: [{ id: 'a1_brute', lane: 1, row: 0 }] }, heroes: [refHero(1, 6)] });
    const e = sim.enemies[0];
    e.intents = [{ p: ENEMIES.a1_brute.patterns.find((p) => p.id === 'heavy')!, stunned: false }];
    const id = sim.heroes[0].id;
    const hp = sim.heroes[0].hp;
    sim.command(id, { t: 'break' });
    sim.flush();
    expect(sim.intentsOf(e.uid)[0].kind).toBe('stunned');
    sim.command(id, { t: 'end' });
    sim.flush();
    expect(sim.heroes[0].hp).toBe(hp);
    expect(sim.heroes[0].interrupts).toBe(1);

    const g = new TurnCombat({ seed: 7, act: 4, encounter: { kind: 'fight', spawns: [{ id: 'a4_eye', lane: 1, row: 0 }] }, heroes: [refHero(4, 7)] });
    const gaze = ENEMIES.a4_eye.patterns.find((p) => p.id === 'gaze')!;
    const est = g.intentView(g.enemies[0], { p: gaze, stunned: false }).dmg;
    g.enemies[0].intents = [{ p: gaze, stunned: false }];
    const hp4 = g.heroes[0].hp;
    g.command(g.heroes[0].id, { t: 'guard' });
    g.flush();
    g.command(g.heroes[0].id, { t: 'end' });
    g.flush();
    expect(hp4 - g.heroes[0].hp).toBeGreaterThan(est * 1.3);
  });

  test('faiblesse : révélée au premier coup qui la touche, ×1,5', () => {
    const sim = new TurnCombat({ seed: 8, act: 1, encounter: { kind: 'fight', spawns: [{ id: 'a1_archer', lane: 1, row: 0 }] }, heroes: [refHero(1, 8)] });
    expect(sim.view().enemies[0].weak).toBeNull();
    sim.command(sim.heroes[0].id, { t: 'strike' });
    sim.flush();
    expect(sim.view().enemies[0].weak).toBe('physique'); // l'arquebusier craint le physique, arme de référence physique
    expect(sim.revealed.has('a1_archer')).toBe(true);
  });

  test('équilibrage : difficile mais rapide (héros de référence de chaque zone)', () => {
    const lines: string[] = [];
    const res: { f: { win: number; turns: number }; fp: { win: number }; b: { win: number; turns: number }; bp: { win: number } }[] = [];
    for (let act = 1; act <= 4; act++) {
      const N = 40;
      const stat = (kind: 'fight' | 'elite' | 'boss', bot: Bot) => {
        let w = 0;
        let t = 0;
        let hp = 0;
        for (let s = 1; s <= N; s++) {
          const r = fight(act, kind, act * 1000 + s, bot);
          if (r.win) {
            w++;
            t += r.turns;
            hp += r.hp;
          }
        }
        return { win: w / N, turns: w ? t / w : 0, hp: w ? hp / w : 0 };
      };
      const f = stat('fight', 'skilled');
      const fp = stat('fight', 'passive');
      const el = stat('elite', 'skilled');
      const b = stat('boss', 'skilled');
      const bp = stat('boss', 'passive');
      res.push({ f, fp, b, bp });
      lines.push(`acte ${act} : combat ${Math.round(f.win * 100)} % en ${f.turns.toFixed(1)} tours (PV ${Math.round(f.hp * 100)} %) · passif ${Math.round(fp.win * 100)} % · élite ${Math.round(el.win * 100)} % en ${el.turns.toFixed(1)} · boss ${Math.round(b.win * 100)} % en ${b.turns.toFixed(1)} (PV ${Math.round(b.hp * 100)} %) · boss passif ${Math.round(bp.win * 100)} %`);
    }
    console.log(lines.join('\n'));
    for (const { f, b, bp } of res) {
      // un joueur attentif gagne presque toujours un combat normal, vite
      expect(f.win).toBeGreaterThanOrEqual(0.9);
      expect(f.turns).toBeLessThanOrEqual(7);
      expect(f.turns).toBeGreaterThanOrEqual(2.5);
      // jouer sans réfléchir coûte cher face au boss
      expect(bp.win).toBeLessThan(b.win);
      expect(b.win).toBeGreaterThanOrEqual(0.5);
      expect(b.turns).toBeLessThanOrEqual(14);
    }
  });
});

describe('pouvoirs uniques au tour par tour', () => {
  test('Pas du vent : la première Garde du tour est gratuite', () => {
    const sim = new TurnCombat({ seed: 11, act: 1, encounter: { kind: 'fight', spawns: [{ id: 'a1_skel', lane: 1, row: 0 }] }, heroes: [refHero(1, 11, undefined, 'palewind')] });
    const id = sim.heroes[0].id;
    sim.command(id, { t: 'guard' });
    sim.flush();
    expect(sim.view().ap).toBe(TURN.ap);
    sim.command(id, { t: 'guard' });
    sim.flush();
    expect(sim.view().ap).toBe(TURN.ap - 1);
  });
  test('Ressac : un coup paré arme une frappe ×3', () => {
    const sim = new TurnCombat({ seed: 12, act: 1, encounter: { kind: 'fight', spawns: [{ id: 'a1_skel', lane: 1, row: 0 }] }, heroes: [refHero(1, 12, undefined, 'tideHelm')] });
    const h = sim.heroes[0];
    // attendre une intention parable, garder, laisser l'ennemi agir
    for (let i = 0; i < 6 && !sim.intentsOf(sim.enemies[0].uid).some((x) => x.parry); i++) {
      sim.command(h.id, { t: 'end' });
      sim.flush();
    }
    sim.command(h.id, { t: 'guard' });
    sim.flush();
    sim.command(h.id, { t: 'end' });
    sim.flush();
    expect(h.perfects).toBeGreaterThan(0);
    expect(h.ambush).toBe(true);
    sim.command(h.id, { t: 'strike' });
    sim.flush();
    expect(h.ambush).toBe(false);
  });
});
