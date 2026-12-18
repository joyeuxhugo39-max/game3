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

import { claimWeekly, syncWeekly, WEEKLY_COUNT, weekKey, weeklyDaysLeft, weeklyStatus, weekStart } from '../src/game/ProgressionSystem';
import { deserializeProfile as deserialize, serializeProfile as serialize } from '../src/game/state';

describe('lot 5.2 : défis de la semaine', () => {
  const WED = Date.UTC(2026, 11, 16, 12); // mercredi 16/12/2026
  it('semaine ISO (UTC) et lundi 0 h', () => {
    expect(weekKey(WED)).toBe('2026-W51');
    expect(new Date(weekStart(WED)).toISOString()).toBe('2026-12-14T00:00:00.000Z');
    expect(weekKey(Date.UTC(2027, 0, 1))).toBe('2026-W53');
    expect(weekKey(Date.UTC(2027, 0, 4))).toBe('2027-W01');
    expect(weeklyDaysLeft(WED)).toBe(5);
  });
  it('tirage déterministe, compté depuis le lundi, réclamé une seule fois', () => {
    const p = newProfile(0);
    expect(syncWeekly(p, WED)).toBe(true);
    expect(syncWeekly(p, WED + 3600_000)).toBe(false);
    expect(p.weekly.ids).toHaveLength(WEEKLY_COUNT);
    const q = newProfile(0);
    syncWeekly(q, WED);
    expect(q.weekly.ids).toEqual(p.weekly.ids);
    // les défis verrouillés (donjon, forge) ne sont pas tirés pour un débutant
    expect(p.weekly.ids.every((id) => ['w_open', 'w_gold', 'w_rare'].includes(id))).toBe(true);
    const open = weeklyStatus(p).find((w) => w.def.id === 'w_open');
    if (open) {
      p.stats.opened += 39;
      expect(weeklyStatus(p).find((w) => w.def.id === 'w_open')!.done).toBe(false);
      expect(claimWeekly(p, 'w_open')).toBeNull();
      p.stats.opened += 1;
      const gold = p.currencies.gold;
      expect(claimWeekly(p, 'w_open')).not.toBeNull();
      expect(p.currencies.gold).toBe(gold + 250);
      expect(claimWeekly(p, 'w_open')).toBeNull();
    }
  });
  it('nouvelle semaine : nouveaux défis, rien de perdu ni de pénalité', () => {
    const p = newProfile(0);
    p.unlocks.dungeon = p.unlocks.forge = p.unlocks.salvage = true;
    syncWeekly(p, WED);
    const gold = p.currencies.gold;
    syncWeekly(p, WED + 7 * 86_400_000);
    expect(p.weekly.key).toBe('2026-W52');
    expect(p.weekly.claimed).toEqual([]);
    expect(p.currencies.gold).toBe(gold);
    expect(weeklyStatus(p).every((w) => w.cur === 0)).toBe(true);
  });
  it('sauvegarde : relue et validée', () => {
    const p = newProfile(0);
    syncWeekly(p, WED);
    p.weekly.claimed.push(p.weekly.ids[0]);
    const r = deserialize(serialize(p));
    expect(r.weekly).toEqual(p.weekly);
    const bad = JSON.parse(serialize(p));
    bad.weekly = { key: 42, ids: 'x' };
    expect(deserialize(JSON.stringify(bad)).weekly.key).toBe('');
  });
});

describe('lot 5 : collection des ensembles et apparence', () => {
  it('une pièce d’ensemble est notée une fois, par catégorie', async () => {
    const { recordSetPiece, setCollection, SET_PIECES_TOTAL } = await import('../src/game/collection');
    const p = newProfile(0);
    expect(recordSetPiece(p, { setId: 'morgane', category: 'boots' })).toBe(true);
    expect(recordSetPiece(p, { setId: 'morgane', category: 'boots' })).toBe(false);
    expect(recordSetPiece(p, { setId: 'morgane', category: 'ring' })).toBe(false); // hors ensemble
    expect(recordSetPiece(p, { category: 'helmet' })).toBe(false);
    const m = setCollection(p).find((s) => s.id === 'morgane')!;
    expect(m.count).toBe(1);
    expect(m.found).toEqual([false, false, false, true]);
    expect(SET_PIECES_TOTAL).toBe(16);
  });
  it('apparence et collection survivent à la sauvegarde ; valeurs invalides corrigées', async () => {
    const { serializeProfile, deserializeProfile } = await import('../src/game/state');
    const p = newProfile(0);
    p.codexSets = { kraken: 5 };
    p.appearance = { skin: 3, hair: 6, hairStyle: 'long', beard: 0 };
    const back = deserializeProfile(serializeProfile(p));
    expect(back.codexSets.kraken).toBe(5);
    expect(back.appearance).toEqual({ skin: 3, hair: 6, hairStyle: 'long', beard: 0 });
    const raw = JSON.parse(serializeProfile(p));
    raw.appearance = { skin: 9, hair: -1, hairStyle: 'mohawk', beard: 1.5 };
    raw.codexSets = { kraken: 99, inconnu: 1 };
    const bad = deserializeProfile(JSON.stringify(raw));
    expect(bad.appearance).toEqual({ skin: 1, hair: 1, hairStyle: 'queue', beard: 1 });
    expect(bad.codexSets.kraken).toBeUndefined();
    expect('inconnu' in bad.codexSets).toBe(false);
  });
});
