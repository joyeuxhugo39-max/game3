/**
 * InventorySystem — opérations pures sur l'inventaire du profil.
 * Chaque opération valide ses préconditions et renvoie un résultat explicite :
 * l'UI n'a jamais à deviner pourquoi une action a échoué.
 */
import { CurrencyId, INVENTORY, Rarity, SALVAGE_YIELD } from '../config/gameConfig';
import type { Item } from '../loot/LootEngine';
import { CATEGORY_ORDER, Category } from '../loot/itemData';
import type { Profile } from './state';
import { recordSetPiece } from './collection';

export type Result<T = void> = { ok: true; value: T } | { ok: false; reason: string };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = <T = never>(reason: string): Result<T> => ({ ok: false, reason });

export type SortMode = 'rarity' | 'ilvl' | 'recent' | 'category' | 'value';

export function freeSlots(p: Profile): number {
  return p.invSlots - p.inventory.length;
}

export function canAdd(p: Profile, n = 1): boolean {
  return freeSlots(p) >= n;
}

export function addItem(p: Profile, item: Item): Result<Item> {
  if (!canAdd(p)) return fail('Inventaire plein.');
  if (p.inventory.some((i) => i.id === item.id)) return fail('Objet déjà présent.');
  p.inventory.push(item);
  recordSetPiece(p, item);
  return ok(item);
}

export function findItem(p: Profile, id: string): { item: Item; where: 'inventory' | 'equipped' } | null {
  const inv = p.inventory.find((i) => i.id === id);
  if (inv) return { item: inv, where: 'inventory' };
  for (const it of Object.values(p.equipped)) if (it && it.id === id) return { item: it, where: 'equipped' };
  return null;
}

export function removeFromInventory(p: Profile, id: string): Item | null {
  const idx = p.inventory.findIndex((i) => i.id === id);
  if (idx < 0) return null;
  return p.inventory.splice(idx, 1)[0];
}

export function sortItems(items: Item[], mode: SortMode): Item[] {
  const byCat = (i: Item) => CATEGORY_ORDER.indexOf(i.category);
  const cmp: Record<SortMode, (a: Item, b: Item) => number> = {
    rarity: (a, b) => b.rarity - a.rarity || b.ilvl - a.ilvl || byCat(a) - byCat(b),
    ilvl: (a, b) => b.ilvl - a.ilvl || b.rarity - a.rarity,
    recent: (a, b) => b.obtainedAt - a.obtainedAt,
    category: (a, b) => byCat(a) - byCat(b) || b.rarity - a.rarity || b.ilvl - a.ilvl,
    value: (a, b) => sellValue(b) - sellValue(a),
  };
  return [...items].sort(cmp[mode]);
}

export function filterItems(items: Item[], category: Category | 'all' | 'weapons' | 'armor' | 'jewels'): Item[] {
  if (category === 'all') return items;
  if (category === 'weapons') return items.filter((i) => ['sword', 'dagger', 'axe', 'bow', 'staff'].includes(i.category));
  if (category === 'armor') return items.filter((i) => ['helmet', 'armor', 'gloves', 'boots', 'shield'].includes(i.category));
  if (category === 'jewels') return items.filter((i) => ['ring', 'amulet'].includes(i.category));
  return items.filter((i) => i.category === category);
}

export function toggleLock(p: Profile, id: string): Result<boolean> {
  const f = findItem(p, id);
  if (!f) return fail('Objet introuvable.');
  f.item.locked = !f.item.locked;
  return ok(f.item.locked);
}

/** Les gemmes serties d'un objet vendu ou recyclé reviennent au joueur. */
export function returnGems(p: Profile, item: Item): void {
  for (const g of item.gems) p.gems[g] = (p.gems[g] ?? 0) + 1;
  item.gems = [];
}

export function sellValue(item: Item): number {
  return Math.round(item.value * (1 + item.upgrade * 0.15));
}

export function salvageYield(item: Item): Partial<Record<CurrencyId, number>> {
  const base = SALVAGE_YIELD[item.rarity];
  const out: Partial<Record<CurrencyId, number>> = {};
  const ilvlMult = 1 + Math.floor(item.ilvl / 15) * 0.5;
  for (const [k, v] of Object.entries(base) as [CurrencyId, number][]) {
    // Les améliorations investies sont partiellement restituées.
    out[k] = Math.max(1, Math.round(v * ilvlMult * (1 + item.upgrade * 0.25)));
  }
  return out;
}

function guardDisposable(p: Profile, id: string): Result<Item> {
  const it = p.inventory.find((i) => i.id === id);
  if (!it) {
    if (findItem(p, id)) return fail('Retirez d’abord cet objet de votre équipement.');
    return fail('Objet introuvable.');
  }
  if (it.locked) return fail('Objet verrouillé.');
  return ok(it);
}

export function sell(p: Profile, id: string): Result<number> {
  const g = guardDisposable(p, id);
  if (!g.ok) return g;
  removeFromInventory(p, id);
  returnGems(p, g.value);
  const gold = sellValue(g.value);
  p.currencies.gold += gold;
  p.stats.sold++;
  p.stats.goldEarned += gold;
  return ok(gold);
}

export function salvage(p: Profile, id: string): Result<Partial<Record<CurrencyId, number>>> {
  const g = guardDisposable(p, id);
  if (!g.ok) return g;
  removeFromInventory(p, id);
  returnGems(p, g.value);
  const y = salvageYield(g.value);
  for (const [k, v] of Object.entries(y) as [CurrencyId, number][]) p.currencies[k] += v;
  p.stats.salvaged++;
  return ok(y);
}

/** Vend d'un coup tous les objets non verrouillés du sac (l'équipement n'est jamais touché). */
export function bulkSell(p: Profile, maxRarity: Rarity = Rarity.Mythic): { count: number; gold: number } {
  let count = 0;
  let gold = 0;
  for (const it of [...p.inventory]) {
    if (it.locked || it.rarity > maxRarity) continue;
    const r = sell(p, it.id);
    if (r.ok) {
      count++;
      gold += r.value;
    }
  }
  return { count, gold };
}

/** Recycle en masse les objets non verrouillés jusqu'à une rareté donnée. */
export function bulkSalvage(p: Profile, maxRarity: Rarity, onlyIds?: Set<string>): { count: number; yield: Partial<Record<CurrencyId, number>> } {
  const total: Partial<Record<CurrencyId, number>> = {};
  let count = 0;
  for (const it of [...p.inventory]) {
    if (it.locked || it.rarity > maxRarity) continue;
    if (onlyIds && !onlyIds.has(it.id)) continue;
    const r = salvage(p, it.id);
    if (r.ok) {
      count++;
      for (const [k, v] of Object.entries(r.value) as [CurrencyId, number][]) total[k] = (total[k] ?? 0) + v;
    }
  }
  return { count, yield: total };
}

/**
 * Doublons : exemplaires supplémentaires d'un même objet unique, ou objets
 * strictement dominés (même base, rareté et amélioration inférieures ou égales,
 * niveau inférieur) par un autre objet possédé.
 */
export function duplicateIds(p: Profile): Set<string> {
  const all: Item[] = [...p.inventory, ...(Object.values(p.equipped).filter(Boolean) as Item[])];
  const dup = new Set<string>();
  const uniques = new Map<string, Item[]>();
  for (const it of all) {
    if (it.uniqueId) {
      const l = uniques.get(it.uniqueId) ?? [];
      l.push(it);
      uniques.set(it.uniqueId, l);
    }
  }
  const equippedIds = new Set(Object.values(p.equipped).map((i) => i?.id));
  for (const list of uniques.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => Number(equippedIds.has(b.id)) - Number(equippedIds.has(a.id)) || b.ilvl - a.ilvl || b.upgrade - a.upgrade);
    for (const it of list.slice(1)) if (!equippedIds.has(it.id)) dup.add(it.id);
  }
  for (const it of p.inventory) {
    if (it.uniqueId || dup.has(it.id)) continue;
    const better = all.some(
      (o) => o.id !== it.id && !o.uniqueId && o.baseId === it.baseId && o.rarity >= it.rarity && o.ilvl > it.ilvl && o.upgrade >= it.upgrade && o.affixes.length >= it.affixes.length,
    );
    if (better) dup.add(it.id);
  }
  return dup;
}

export function expansionCost(p: Profile): number | null {
  if (p.invSlots >= INVENTORY.maxSlots) return null;
  return Math.round(INVENTORY.expansionCost(p.invExpansions));
}

export function expand(p: Profile): Result<number> {
  const cost = expansionCost(p);
  if (cost === null) return fail('Capacité maximale atteinte.');
  if (p.currencies.gold < cost) return fail(`Il faut ${cost} or.`);
  p.currencies.gold -= cost;
  p.invExpansions++;
  p.invSlots = Math.min(INVENTORY.maxSlots, p.invSlots + INVENTORY.slotsPerExpansion);
  return ok(p.invSlots);
}
