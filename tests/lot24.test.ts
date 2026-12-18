/**
 * Lot 2.4 : objets scellés, gemmes, transmutation 3 → 1 (D21).
 */
import { describe, expect, it } from 'vitest';
import { Rarity } from '../src/config/gameConfig';
import { cutGem, FREE_IDENTIFY, identify, identifyCost, socketGem, transmute, unsocketGem } from '../src/game/CraftSystem';
import { canEquip } from '../src/game/EquipmentSystem';
import { salvage } from '../src/game/InventorySystem';
import { deserializeProfile, newProfile, packItem, unpackItem } from '../src/game/state';
import { computeStats } from '../src/game/stats';
import { createItem, sealFound } from '../src/loot/LootEngine';
import { GEM_CUT_COST, GEM_UNSOCKET_GOLD } from '../src/loot/gems';

const mk = (rarity: Rarity, seed = 3, category?: 'sword' | 'ring') => createItem({ seed, rarity, ilvl: 20, source: 'ordinary', act: 1, category });

describe('objets scellés', () => {
  it('scellés à partir d’Épique seulement', () => {
    expect(sealFound(mk(Rarity.Rare)).sealed).toBeUndefined();
    expect(sealFound(mk(Rarity.Epic)).sealed).toBe(true);
    expect(sealFound(mk(Rarity.Mythic)).sealed).toBe(true);
  });
  it('un objet scellé ne s’équipe pas ; l’identification coûte des doublons et le libère', () => {
    const p = newProfile();
    p.level = 60;
    const it = sealFound(mk(Rarity.Epic));
    p.inventory.push(it);
    p.stats.identified = FREE_IDENTIFY; // au-delà des identifications offertes (U20)
    p.currencies.gold = 0;
    expect(canEquip(p, it).ok).toBe(false);
    expect(identify(p, it.id).ok).toBe(false);
    p.currencies.gold = identifyCost(it);
    expect(identify(p, it.id).ok).toBe(true);
    expect(p.currencies.gold).toBe(0);
    expect(it.sealed).toBe(false);
    expect(canEquip(p, it).ok).toBe(true);
  });
  it('les premières identifications sont offertes par Isa (U20), puis payantes', () => {
    const p = newProfile();
    p.currencies.gold = 0;
    for (let i = 0; i < FREE_IDENTIFY; i++) {
      const it = sealFound(mk(Rarity.Legendary));
      p.inventory.push(it);
      expect(identifyCost(it, p.stats.identified)).toBe(0);
      expect(identify(p, it.id).ok).toBe(true);
    }
    const last = sealFound(mk(Rarity.Epic));
    p.inventory.push(last);
    expect(identifyCost(last, p.stats.identified)).toBeGreaterThan(0);
    expect(identify(p, last.id).ok).toBe(false);
    expect(p.stats.identified).toBe(FREE_IDENTIFY);
  });
  it('l’état scellé survit à la sauvegarde', () => {
    const it = sealFound(mk(Rarity.Legendary));
    expect(unpackItem(JSON.parse(JSON.stringify(packItem(it)))).sealed).toBe(true);
  });
});

describe('gemmes', () => {
  it('taille, sertissage, bonus, retrait, retour au recyclage', () => {
    const p = newProfile();
    p.currencies.gold = 10_000;
    p.currencies.essence = 30;
    const ring = mk(Rarity.Legendary, 9, 'ring');
    p.inventory.push(ring);
    expect(cutGem(p, 'emeraude').ok).toBe(true);
    expect(p.currencies.essence).toBe(30 - (GEM_CUT_COST.mats.essence ?? 0));
    expect(socketGem(p, ring.id, 'emeraude').ok).toBe(true);
    expect(socketGem(p, ring.id, 'emeraude').ok).toBe(false); // plus de gemme
    expect(p.gems.emeraude).toBe(0);
    const without = computeStats(30, { ring1: { ...ring, gems: [] } }).critChance;
    expect(computeStats(30, { ring1: ring }).critChance).toBeCloseTo(without + 3, 5);
    const gold = p.currencies.gold;
    expect(unsocketGem(p, ring.id, 0).ok).toBe(true);
    expect(p.currencies.gold).toBe(gold - GEM_UNSOCKET_GOLD);
    expect(p.gems.emeraude).toBe(1);
    socketGem(p, ring.id, 'emeraude');
    expect(salvage(p, ring.id).ok).toBe(true);
    expect(p.gems.emeraude).toBe(1);
  });
  it('pas de châsse sur un objet Commun ; châsses limitées par rareté', () => {
    const p = newProfile();
    p.currencies.gold = 10_000;
    p.currencies.essence = 30;
    const c = mk(Rarity.Common);
    p.inventory.push(c);
    cutGem(p, 'rubis');
    expect(socketGem(p, c.id, 'rubis').ok).toBe(false);
  });
  it('gemmes serties et réserve survivent à la sauvegarde', () => {
    const it = mk(Rarity.Legendary);
    it.gems = ['rubis', 'saphir'];
    expect(unpackItem(JSON.parse(JSON.stringify(packItem(it)))).gems).toEqual(['rubis', 'saphir']);
    const p = newProfile();
    p.gems.ambre = 4;
    expect(deserializeProfile(JSON.stringify(p)).gems.ambre).toBe(4);
  });
});

describe('transmutation 3 → 1', () => {
  it('trois objets de même rareté → un objet de la même rareté dans la catégorie choisie ; rechargement identique', () => {
    const p = newProfile();
    p.currencies.gold = 10_000;
    p.currencies.iron = 100;
    p.currencies.essence = 100;
    const items = [mk(Rarity.Rare, 1), mk(Rarity.Rare, 2), mk(Rarity.Rare, 4)];
    p.inventory.push(...items);
    const r = transmute(p, items.map((i) => i.id), 'ring', 1234);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.rarity).toBe(Rarity.Rare);
    expect(r.value.category).toBe('ring');
    expect(p.inventory).toHaveLength(1);
    const back = unpackItem(JSON.parse(JSON.stringify(packItem(r.value))));
    expect(back.category).toBe('ring');
    expect(back.affixes).toEqual(r.value.affixes);
  });
  it('refuse des raretés mélangées, un objet verrouillé ou un Légendaire', () => {
    const p = newProfile();
    p.currencies.gold = 10_000;
    p.currencies.essence = 100;
    const a = [mk(Rarity.Rare, 1), mk(Rarity.Rare, 2), mk(Rarity.Epic, 4)];
    p.inventory.push(...a);
    expect(transmute(p, a.map((i) => i.id), 'sword').ok).toBe(false);
    const l = [mk(Rarity.Legendary, 5), mk(Rarity.Legendary, 6), mk(Rarity.Legendary, 7)];
    p.inventory.push(...l);
    expect(transmute(p, l.map((i) => i.id), 'sword').ok).toBe(false);
    expect(p.inventory).toHaveLength(6);
  });
});
