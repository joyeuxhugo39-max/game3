import { beforeEach, describe, expect, it } from 'vitest';
import { Rarity, UPGRADE, xpToNext } from '../src/config/gameConfig';
import { Rng } from '../src/core/rng';
import { createItem } from '../src/loot/LootEngine';
import { chestCost, openChest, RandomSource } from '../src/game/ChestSystem';
import { compare, equip, unequip, statsOf } from '../src/game/EquipmentSystem';
import { bulkSalvage, duplicateIds, expand, salvage, sell, sortItems, toggleLock } from '../src/game/InventorySystem';
import { activeObjectives, addXp, checkUnlocks, claimObjective } from '../src/game/ProgressionSystem';
import { MemoryStore, SaveSystem } from '../src/game/SaveSystem';
import { deserializeProfile, newProfile, Profile, serializeProfile } from '../src/game/state';
import { canUpgrade, failurePenalty, upgrade, upgradeChance } from '../src/game/UpgradeSystem';
import { computeStats } from '../src/game/stats';

function seeded(seed: number): RandomSource {
  const rng = new Rng(seed);
  return { u32: () => Math.floor(rng.next() * 4294967296) >>> 0, seed: () => rng.int(0, 2 ** 31) };
}

let p: Profile;
beforeEach(() => {
  p = newProfile(0);
});

describe('Profil de départ', () => {
  it('commence avec un équipement de départ et un coffre gratuit', () => {
    expect(p.equipped.weapon).toBeDefined();
    expect(p.equipped.armor).toBeDefined();
    expect(chestCost(p, 'ordinary')).toEqual({});
    expect(p.level).toBe(1);
  });
});

describe('Coffres', () => {
  it('ouvrir un coffre ajoute un objet, de l’XP et des récompenses garanties', () => {
    const r = openChest(p, 'ordinary', seeded(1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(p.inventory).toHaveLength(1);
    expect(p.currencies.gold).toBeGreaterThan(0);
    expect(r.value.xp).toBeGreaterThan(0);
    expect(p.stats.opened).toBe(1);
    expect(p.codexBases[r.value.item.baseId]).toBeTruthy();
  });

  it('inventaire plein ⇒ ouverture refusée avec un message clair', () => {
    p.invSlots = 36;
    for (let i = 0; i < 36; i++) p.inventory.push(createItem({ seed: i, rarity: 0, ilvl: 1, source: 'ordinary', act: 1 }));
    const r = openChest(p, 'ordinary', seeded(2));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/plein/);
  });

  it('coffre payant : coût débité, refus si fonds insuffisants', () => {
    p.unlocks.chests = true;
    expect(openChest(p, 'reinforced', seeded(3)).ok).toBe(false);
    p.currencies.gold = 1000;
    const r = openChest(p, 'reinforced', seeded(3));
    expect(r.ok).toBe(true);
    expect(p.currencies.gold).toBeLessThan(1000);
  });

  it('coffre de boss uniquement si un boss a été vaincu', () => {
    expect(openChest(p, 'boss', seeded(4)).ok).toBe(false);
    p.bossChests.push(1);
    const r = openChest(p, 'boss', seeded(4));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.item.rarity).toBeGreaterThanOrEqual(Rarity.Uncommon);
    expect(p.bossChests).toHaveLength(0);
  });

  it('Protection du Destin : jamais plus de 40 ouvertures sans Rare+ (si activée)', () => {
    const src = seeded(5);
    let streak = 0;
    let maxStreak = 0;
    for (let i = 0; i < 2000; i++) {
      p.inventory = [];
      const r = openChest(p, 'ordinary', src);
      if (!r.ok) throw new Error(r.reason);
      streak = r.value.item.rarity >= Rarity.Rare ? 0 : streak + 1;
      maxStreak = Math.max(maxStreak, streak);
    }
    expect(maxStreak).toBeLessThan(40);
  });
});

describe('Inventaire', () => {
  beforeEach(() => {
    for (let i = 0; i < 10; i++) p.inventory.push(createItem({ seed: i * 7, rarity: (i % 4) as Rarity, ilvl: 1 + i, source: 'ordinary', act: 1 }));
  });

  it('tri par rareté décroissante', () => {
    const s = sortItems(p.inventory, 'rarity');
    for (let i = 1; i < s.length; i++) expect(s[i - 1].rarity).toBeGreaterThanOrEqual(s[i].rarity);
  });

  it('vendre rapporte de l’or ; un objet verrouillé ne peut pas être vendu ni recyclé', () => {
    const it = p.inventory[0];
    toggleLock(p, it.id);
    expect(sell(p, it.id).ok).toBe(false);
    expect(salvage(p, it.id).ok).toBe(false);
    toggleLock(p, it.id);
    const r = sell(p, it.id);
    expect(r.ok).toBe(true);
    expect(p.currencies.gold).toBeGreaterThan(0);
    expect(p.inventory.find((x) => x.id === it.id)).toBeUndefined();
  });

  it('recyclage en masse respecte la rareté max et les verrous', () => {
    const locked = p.inventory.find((i) => i.rarity === 0)!;
    locked.locked = true;
    const n = p.inventory.filter((i) => i.rarity <= 1 && !i.locked).length;
    const r = bulkSalvage(p, Rarity.Uncommon);
    expect(r.count).toBe(n);
    expect(p.inventory.some((i) => i.id === locked.id)).toBe(true);
    expect(p.currencies.iron).toBeGreaterThan(0);
  });

  it('doublons d’objets uniques détectés', () => {
    const a = createItem({ seed: 1, rarity: Rarity.Legendary, ilvl: 30, source: 'ordinary', act: 1, uniqueId: 'lament' });
    const b = createItem({ seed: 2, rarity: Rarity.Legendary, ilvl: 20, source: 'ordinary', act: 1, uniqueId: 'lament' });
    p.inventory.push(a, b);
    const d = duplicateIds(p);
    expect(d.has(b.id)).toBe(true);
    expect(d.has(a.id)).toBe(false);
  });

  it('agrandissement payant et plafonné', () => {
    expect(expand(p).ok).toBe(false);
    p.currencies.gold = 1e7;
    for (let i = 0; i < 10; i++) expand(p);
    expect(p.invSlots).toBe(96);
  });
});

describe('Équipement et statistiques', () => {
  it('équiper modifie réellement les statistiques', () => {
    const before = statsOf(p);
    const sword = createItem({ seed: 3, rarity: Rarity.Epic, ilvl: 1, source: 'ordinary', act: 1, category: 'sword' });
    p.inventory.push(sword);
    const cmp = compare(p, sword);
    const r = equip(p, sword.id);
    expect(r.ok).toBe(true);
    const after = statsOf(p);
    expect(after.power).toBe(cmp.after.power);
    expect(after.dps).not.toBe(before.dps);
    // l'ancienne arme retourne dans l'inventaire
    expect(p.inventory.some((i) => i.category === 'sword')).toBe(true);
  });

  it('niveau requis respecté', () => {
    const high = createItem({ seed: 4, rarity: 0, ilvl: 40, source: 'ordinary', act: 1 });
    p.inventory.push(high);
    const r = equip(p, high.id);
    expect(r.ok).toBe(false);
  });

  it('arme à deux mains retire le bouclier', () => {
    const shield = createItem({ seed: 5, rarity: 0, ilvl: 1, source: 'ordinary', act: 1, category: 'shield' });
    const bow = createItem({ seed: 6, rarity: 0, ilvl: 1, source: 'ordinary', act: 1, category: 'bow' });
    p.inventory.push(shield, bow);
    expect(equip(p, shield.id).ok).toBe(true);
    expect(equip(p, bow.id).ok).toBe(true);
    expect(p.equipped.offhand).toBeUndefined();
    expect(p.inventory.some((i) => i.id === shield.id)).toBe(true);
  });

  it('deux anneaux : remplit ring1 puis ring2', () => {
    const r1 = createItem({ seed: 7, rarity: 1, ilvl: 1, source: 'ordinary', act: 1, category: 'ring' });
    const r2 = createItem({ seed: 8, rarity: 1, ilvl: 1, source: 'ordinary', act: 1, category: 'ring' });
    p.inventory.push(r1, r2);
    equip(p, r1.id);
    equip(p, r2.id);
    expect(p.equipped.ring1?.id).toBe(r1.id);
    expect(p.equipped.ring2?.id).toBe(r2.id);
    expect(unequip(p, 'ring1').ok).toBe(true);
  });

  it('les statistiques restent bornées (plafonds)', () => {
    const s = computeStats(60, p.equipped);
    expect(s.critChance).toBeLessThanOrEqual(75);
    expect(s.hpMax).toBeGreaterThan(0);
    expect(Number.isFinite(s.power)).toBe(true);
  });
});

describe('Forge', () => {
  it('règles transparentes : +1..+5 garantis, pénalité de niveau à partir de +9', () => {
    const it = createItem({ seed: 9, rarity: Rarity.Rare, ilvl: 10, source: 'ordinary', act: 1 });
    for (let u = 0; u < 5; u++) expect(upgradeChance({ ...it, upgrade: u })).toBe(1);
    expect(failurePenalty({ ...it, upgrade: 6 })).toBe('materials');
    expect(failurePenalty({ ...it, upgrade: UPGRADE.downgradeFrom - 1 })).toBe('downgrade');
  });

  it('améliorer consomme les ressources ; un échec à +9 fait perdre un niveau', () => {
    const it = createItem({ seed: 10, rarity: Rarity.Rare, ilvl: 10, source: 'ordinary', act: 1 });
    p.inventory.push(it);
    expect(canUpgrade(p, it).ok).toBe(false);
    p.currencies.gold = 1e6;
    p.currencies.iron = 1e4;
    p.currencies.essence = 1e4;
    const r = upgrade(p, it.id, () => 0);
    expect(r.ok && r.value.success).toBe(true);
    expect(it.upgrade).toBe(1);
    it.upgrade = 8;
    const f = upgrade(p, it.id, () => 0.999);
    expect(f.ok && !f.value.success).toBe(true);
    expect(it.upgrade).toBe(7);
  });
});

describe('Progression', () => {
  it('XP et montées de niveau', () => {
    const ups = addXp(p, xpToNext(1) + xpToNext(2));
    expect(ups).toEqual([2, 3]);
    expect(p.level).toBe(3);
  });

  it('déblocage progressif des fonctionnalités', () => {
    expect(p.unlocks.forge).toBeFalsy();
    p.level = 4;
    const fresh = checkUnlocks(p).map((f) => f.id);
    expect(fresh).toContain('forge');
    expect(fresh).not.toContain('dungeon');
  });

  it('objectifs : récompense déterministe, réclamée une seule fois', () => {
    p.unlocks.objectives = true;
    p.stats.opened = 5;
    const o = activeObjectives(p)[0];
    expect(o.done).toBe(true);
    expect(claimObjective(p, o.def.id)).toEqual(o.def.reward);
    expect(claimObjective(p, o.def.id)).toBeNull();
  });
});

describe('Sauvegarde', () => {
  it('aller-retour sans perte (objets régénérés à l’identique)', () => {
    const src = seeded(11);
    for (let i = 0; i < 20; i++) openChest(p, 'ordinary', src);
    p.inventory[0].upgrade = 3;
    p.inventory[1].locked = true;
    const q = deserializeProfile(serializeProfile(p));
    expect(q.inventory.map((i) => i.id)).toEqual(p.inventory.map((i) => i.id));
    expect(q.inventory[0]).toEqual(p.inventory[0]);
    expect(q.inventory[1].locked).toBe(true);
    expect(q.equipped.weapon).toEqual(p.equipped.weapon);
    expect(q.level).toBe(p.level);
    expect(q.currencies).toEqual(p.currencies);
  });

  it('détecte la corruption et restaure une copie de secours', () => {
    const store = new MemoryStore();
    const s = new SaveSystem(store);
    p.currencies.gold = 123;
    s.save(p);
    // force une rotation de secours
    (s as unknown as { lastBackup: number }).lastBackup = 0;
    p.currencies.gold = 456;
    s.save(p);
    // corrompt l'or dans les données (pas l'horodatage de l'enveloppe, hors somme de contrôle, qui peut contenir « 456 »)
    const env = JSON.parse(store.getItem('lootrush.save')!) as { data: string };
    const tampered = env.data.replace(/("gold":)456\b/, '$1999');
    expect(tampered).not.toBe(env.data);
    store.setItem('lootrush.save', JSON.stringify({ ...env, data: tampered }));
    const out = s.load();
    expect(out.source).toBe('backup');
    expect(out.profile.currencies.gold).toBe(123);
  });

  it('valeurs aberrantes neutralisées au chargement', () => {
    const json = serializeProfile(p).replace('"level":1', '"level":9999');
    expect(deserializeProfile(json).level).toBe(1);
  });

  it('export / import d’un code de sauvegarde', () => {
    const s = new SaveSystem(new MemoryStore());
    p.currencies.gold = 777;
    const code = s.exportCode(p);
    expect(s.importCode(code).currencies.gold).toBe(777);
    expect(() => s.importCode('garbage!!')).toThrow();
  });
});

describe('Ouvrir ×10 et recyclage automatique (lot 1.4)', () => {
  const mkGame = async () => {
    const { Game } = await import('../src/game/Game');
    const g = new Game(new SaveSystem(new MemoryStore()));
    (g as unknown as { rand: RandomSource }).rand = seeded(7);
    return g;
  };

  it('ouvre N coffres, chacun un tirage indépendant, et s’arrête si le sac est plein', async () => {
    const g = await mkGame();
    const r = g.openMany('ordinary', 10, -1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.results).toHaveLength(10);
    expect(g.profile.inventory).toHaveLength(10);
    expect(g.profile.stats.opened).toBe(10);
    expect(r.value.salvaged.size).toBe(0);
  });

  it('recycle automatiquement jusqu’au seuil, jamais un unique ni un objet verrouillé', async () => {
    const { autoSalvageable } = await import('../src/game/Game');
    const g = await mkGame();
    const r = g.openMany('ordinary', 10, Rarity.Uncommon);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const res of r.value.results) {
      const it = res.item;
      const expected = it.rarity <= Rarity.Uncommon && !it.uniqueId;
      expect(r.value.salvaged.has(it.id)).toBe(expected);
      expect(g.profile.inventory.some((x) => x.id === it.id)).toBe(!expected);
    }
    const base = createItem({ baseId: 'sword_rusty', rarity: Rarity.Common, ilvl: 1, seed: 1, source: 'chest' } as never);
    expect(autoSalvageable({ ...base, locked: true }, Rarity.Mythic)).toBe(false);
    expect(autoSalvageable({ ...base, uniqueId: 'x' }, Rarity.Mythic)).toBe(false);
    expect(autoSalvageable(base, -1)).toBe(false);
    expect(autoSalvageable(base, Rarity.Common)).toBe(true);
  });
});
