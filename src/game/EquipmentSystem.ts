/**
 * EquipmentSystem — équiper / déséquiper, règles d'emplacements (armes à deux
 * mains, anneaux), aperçu de comparaison.
 */
import type { Item } from '../loot/LootEngine';
import { isTwoHanded } from '../loot/LootEngine';
import { CATEGORIES, Slot, SLOT_NAMES } from '../loot/itemData';
import { canAdd, fail, ok, removeFromInventory, Result } from './InventorySystem';
import type { Profile } from './state';
import { CharacterStats, computeStats, diffStats, Equipment, StatDelta } from './stats';

export function statsOf(p: Profile): CharacterStats {
  return computeStats(p.level, p.equipped);
}

/** Emplacement visé par défaut pour un objet. */
export function targetSlot(item: Item, eq: Equipment): Slot {
  const base = CATEGORIES[item.category].slot;
  if (item.category !== 'ring') return base;
  if (!eq.ring1) return 'ring1';
  if (!eq.ring2) return 'ring2';
  // Remplace l'anneau le plus faible.
  const s1 = computeStats(1, { ring1: eq.ring1 }).power;
  const s2 = computeStats(1, { ring2: eq.ring2 }).power;
  return s2 < s1 ? 'ring2' : 'ring1';
}

/** Équipement simulé si l'objet était équipé (et objets qui retourneraient à l'inventaire). */
export function simulateEquip(eq: Equipment, item: Item, slot?: Slot): { eq: Equipment; displaced: Item[] } {
  const s = slot ?? targetSlot(item, eq);
  const next: Equipment = { ...eq };
  const displaced: Item[] = [];
  if (next[s]) displaced.push(next[s]!);
  next[s] = item;
  if (s === 'weapon' && isTwoHanded(item) && next.offhand) {
    displaced.push(next.offhand);
    delete next.offhand;
  }
  if (s === 'offhand' && next.weapon && isTwoHanded(next.weapon)) {
    displaced.push(next.weapon);
    delete next.weapon;
  }
  return { eq: next, displaced };
}

export interface Comparison {
  slot: Slot;
  current: Item[];
  before: CharacterStats;
  after: CharacterStats;
  deltas: StatDelta[];
  powerDelta: number;
}

export function compare(p: Profile, item: Item, slot?: Slot): Comparison {
  const s = slot ?? targetSlot(item, p.equipped);
  const before = statsOf(p);
  const sim = simulateEquip(p.equipped, item, s);
  const after = computeStats(p.level, sim.eq);
  return { slot: s, current: sim.displaced, before, after, deltas: diffStats(before, after), powerDelta: after.power - before.power };
}

export function canEquip(p: Profile, item: Item): Result<void> {
  if (item.sealed) return fail('Objet scellé : identifiez-le d’abord (forge ou carte de l’objet).');
  if (p.level < item.reqLevel) return fail(`Niveau ${item.reqLevel} requis.`);
  return ok(undefined);
}

export function equip(p: Profile, itemId: string, slot?: Slot): Result<{ slot: Slot; displaced: Item[] }> {
  const item = p.inventory.find((i) => i.id === itemId);
  if (!item) return fail('Objet introuvable dans l’inventaire.');
  const c = canEquip(p, item);
  if (!c.ok) return c;
  const s = slot ?? targetSlot(item, p.equipped);
  if (CATEGORIES[item.category].slot !== s && !(item.category === 'ring' && (s === 'ring1' || s === 'ring2'))) {
    return fail(`Cet objet ne va pas dans l’emplacement ${SLOT_NAMES[s]}.`);
  }
  const sim = simulateEquip(p.equipped, item, s);
  // L'objet équipé libère une place ; les objets déplacés en occupent.
  if (p.inventory.length - 1 + sim.displaced.length > p.invSlots) return fail('Inventaire plein : impossible de ranger l’objet remplacé.');
  removeFromInventory(p, item.id);
  item.isNew = false;
  p.equipped = sim.eq;
  for (const d of sim.displaced) p.inventory.push(d);
  return ok({ slot: s, displaced: sim.displaced });
}

export function unequip(p: Profile, slot: Slot): Result<Item> {
  const it = p.equipped[slot];
  if (!it) return fail('Emplacement vide.');
  if (!canAdd(p)) return fail('Inventaire plein.');
  delete p.equipped[slot];
  p.inventory.push(it);
  return ok(it);
}
