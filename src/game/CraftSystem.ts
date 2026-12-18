/**
 * CraftSystem — artisanat de la forge (lot 2.4, D21). Règles entièrement affichées au joueur :
 *  - identification : un objet scellé (Épique et au-delà) révèle ses affixes contre des doublons ;
 *  - transmutation 3 → 1 : trois objets de même rareté (Commun à Épique, ni unique ni verrouillé) donnent un objet
 *    de la même rareté dans la catégorie choisie, au niveau d'objet moyen ; la rareté ne monte jamais (aucun taux caché) ;
 *  - gemmes : taille à prix fixe, sertissage gratuit, retrait payant (la gemme revient).
 */
import { CurrencyId, Rarity, RARITIES } from '../config/gameConfig';
import { secureSeed } from '../core/rng';
import { createItem, Item } from '../loot/LootEngine';
import { GEMS, GEM_CUT_COST, GEM_UNSOCKET_GOLD, GemId, socketCount } from '../loot/gems';
import type { Category } from '../loot/itemData';
import { UNIQUES_BY_ID } from '../loot/uniques';
import { fail, findItem, ok, removeFromInventory, Result } from './InventorySystem';
import type { Profile } from './state';
import { recordSetPiece } from './collection';

export interface CraftCost {
  gold: number;
  mats: Partial<Record<CurrencyId, number>>;
}

function afford(p: Profile, c: CraftCost): boolean {
  if (p.currencies.gold < c.gold) return false;
  return (Object.entries(c.mats) as [CurrencyId, number][]).every(([k, v]) => p.currencies[k] >= v);
}

function pay(p: Profile, c: CraftCost): void {
  p.currencies.gold -= c.gold;
  for (const [k, v] of Object.entries(c.mats) as [CurrencyId, number][]) p.currencies[k] -= v;
}

// --- identification --------------------------------------------------------

/** Identifications offertes par Isa en début de partie (U20) : un premier Épique ne reste pas scellé faute de doublons. */
export const FREE_IDENTIFY = 3;

/** Prix d'identification ; `identified` : objets déjà identifiés (les FREE_IDENTIFY premiers sont gratuits). */
export function identifyCost(item: Item, identified = FREE_IDENTIFY): number {
  if (identified < FREE_IDENTIFY) return 0;
  return Math.round(25 * (1 + item.ilvl / 10) * (item.rarity - 2));
}

export function identify(p: Profile, itemId: string): Result<Item> {
  const f = findItem(p, itemId);
  if (!f) return fail('Objet introuvable.');
  const it = f.item;
  if (!it.sealed) return fail('Cet objet n’est pas scellé.');
  const gold = identifyCost(it, p.stats.identified);
  if (p.currencies.gold < gold) return fail(`Il manque ${gold - p.currencies.gold} doublons.`);
  p.currencies.gold -= gold;
  p.stats.identified++;
  it.sealed = false;
  return ok(it);
}

// --- transmutation 3 → 1 -----------------------------------------------------

export const TRANSMUTE_MAX = Rarity.Epic;

export function canTransmuteItem(it: Item): boolean {
  return !it.locked && !it.uniqueId && it.rarity <= TRANSMUTE_MAX && it.gems.length === 0;
}

export function transmuteCost(items: readonly Item[]): CraftCost {
  const r = items[0]?.rarity ?? 0;
  const il = items.reduce((s, i) => s + i.ilvl, 0) / Math.max(1, items.length);
  const gold = Math.round(30 * (1 + r) * (1 + il / 10));
  const mats: Partial<Record<CurrencyId, number>> = r >= Rarity.Rare ? { essence: r - 1 } : { iron: 3 + r * 2 };
  return { gold, mats };
}

export function transmute(p: Profile, ids: readonly string[], category: Category, seed = secureSeed()): Result<Item> {
  if (new Set(ids).size !== 3) return fail('Choisissez trois objets différents.');
  const items: Item[] = [];
  for (const id of ids) {
    const it = p.inventory.find((i) => i.id === id);
    if (!it) return fail('Les objets doivent être dans le sac.');
    if (!canTransmuteItem(it)) return fail('Objet non transmutable (verrouillé, unique, serti ou au-delà d’Épique).');
    items.push(it);
  }
  if (items.some((i) => i.rarity !== items[0].rarity)) return fail('Les trois objets doivent être de même rareté.');
  const cost = transmuteCost(items);
  if (!afford(p, cost)) return fail('Ressources insuffisantes.');
  pay(p, cost);
  for (const id of ids) removeFromInventory(p, id);
  const ilvl = Math.round(items.reduce((s, i) => s + i.ilvl, 0) / 3);
  const out = createItem({ seed, rarity: items[0].rarity, ilvl, source: 'forge', act: p.currentAct, category });
  // Un unique ne peut sortir d'une transmutation (la rareté maximale est Épique) : garde-fou.
  if (out.uniqueId && UNIQUES_BY_ID[out.uniqueId]) return fail('Transmutation impossible.');
  out.isNew = true;
  p.inventory.push(out);
  recordSetPiece(p, out);
  return ok(out);
}

// --- gemmes ------------------------------------------------------------------

export function cutGem(p: Profile, gem: GemId): Result<GemId> {
  if (!GEMS[gem]) return fail('Gemme inconnue.');
  if (!afford(p, GEM_CUT_COST)) return fail('Ressources insuffisantes.');
  pay(p, GEM_CUT_COST);
  p.gems[gem] = (p.gems[gem] ?? 0) + 1;
  return ok(gem);
}

export function socketGem(p: Profile, itemId: string, gem: GemId): Result<Item> {
  const f = findItem(p, itemId);
  if (!f) return fail('Objet introuvable.');
  const it = f.item;
  if (it.sealed) return fail('Identifiez d’abord l’objet.');
  if (it.gems.length >= socketCount(it)) return fail(socketCount(it) ? 'Toutes les châsses sont occupées.' : `Un objet ${RARITIES[it.rarity].name.toLowerCase()} n’a pas de châsse.`);
  if ((p.gems[gem] ?? 0) < 1) return fail('Vous n’avez pas cette gemme.');
  p.gems[gem]--;
  it.gems.push(gem);
  return ok(it);
}

export function unsocketGem(p: Profile, itemId: string, index: number): Result<GemId> {
  const f = findItem(p, itemId);
  if (!f) return fail('Objet introuvable.');
  const it = f.item;
  const g = it.gems[index];
  if (!g) return fail('Châsse vide.');
  if (p.currencies.gold < GEM_UNSOCKET_GOLD) return fail(`Il faut ${GEM_UNSOCKET_GOLD} doublons.`);
  p.currencies.gold -= GEM_UNSOCKET_GOLD;
  it.gems.splice(index, 1);
  p.gems[g] = (p.gems[g] ?? 0) + 1;
  return ok(g);
}
