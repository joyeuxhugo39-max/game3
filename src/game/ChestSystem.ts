/**
 * ChestSystem — disponibilité, coût et ouverture des coffres.
 * La rareté est tirée par RaritySystem (tirage cryptographique, poids entiers),
 * puis la Protection du Destin peut — si activée et affichée — promouvoir un
 * tirage au rang Rare. L'objet est ensuite généré de façon déterministe.
 */
import { ACTS, CHESTS, ChestId, chestXp, CurrencyId, MAX_ILVL, Rarity } from '../config/gameConfig';
import { secureSeed, secureU32, uniformBelow } from '../core/rng';
import { createItem, Item, sealFound } from '../loot/LootEngine';
import { applyPity, rollRarity, weightsWithFind } from '../loot/RaritySystem';
import { statsOf } from './EquipmentSystem';
import { addItem, canAdd, fail, ok, Result } from './InventorySystem';
import { addXp } from './ProgressionSystem';
import type { Profile } from './state';
import { recordSetPiece } from './collection';

/** Multiplicateur des coûts / gains en or selon l'acte. */
export const ACT_GOLD_MULT = [1, 2.5, 6, 14, 26];

export function chestUnlocked(p: Profile, id: ChestId): boolean {
  switch (id) {
    case 'ordinary':
      return true;
    case 'reinforced':
      return !!p.unlocks.chests;
    case 'rare':
      return !!p.unlocks.chests && (p.currencies.shadowKey > 0 || p.stats.openedBy.rare > 0);
    case 'cursed':
      return !!p.unlocks.chests && (p.currencies.cursedSigil > 0 || p.stats.openedBy.cursed > 0);
    case 'boss':
      return p.bossChests.length > 0 || p.stats.openedBy.boss > 0;
    case 'legendary':
      return p.currencies.legendSeal > 0 || p.stats.openedBy.legendary > 0;
  }
}

export function chestCost(p: Profile, id: ChestId): Partial<Record<CurrencyId, number>> {
  const c = CHESTS[id].cost;
  if (!c) return {};
  const out: Partial<Record<CurrencyId, number>> = {};
  for (const [k, v] of Object.entries(c) as [CurrencyId, number][]) {
    out[k] = k === 'gold' ? Math.round(v * ACT_GOLD_MULT[p.currentAct - 1]) : v;
  }
  return out;
}

/** Nombre de coffres de ce type que le joueur peut ouvrir maintenant (null = gratuit, sans limite). */
export function chestStock(p: Profile, id: ChestId): number | null {
  if (id === 'boss') return p.bossChests.length;
  const cost = Object.entries(chestCost(p, id)) as [CurrencyId, number][];
  if (!cost.length) return null;
  return Math.max(0, Math.min(...cost.map(([k, v]) => Math.floor(p.currencies[k] / Math.max(1, v)))));
}

export function canOpen(p: Profile, id: ChestId): Result<void> {
  if (!chestUnlocked(p, id)) return fail('Coffre non débloqué.');
  if (id === 'boss' && p.bossChests.length === 0) return fail('Aucun coffre de boss disponible : vainquez un boss.');
  if (!canAdd(p)) return fail('Inventaire plein : recyclez ou vendez des objets.');
  for (const [k, v] of Object.entries(chestCost(p, id)) as [CurrencyId, number][]) {
    if (p.currencies[k] < v) return fail(`Il manque ${v - p.currencies[k]} ${k === 'gold' ? 'or' : 'unité(s)'}.`);
  }
  return ok(undefined);
}

/** Plage de niveau d'objet de la zone courante. */
export function zoneIlvl(p: Profile, act = p.currentAct): number {
  const a = ACTS[act - 1];
  return Math.max(a.ilvl[0], Math.min(a.ilvl[1], p.level + 1));
}

export interface OpenResult {
  chest: ChestId;
  item: Item;
  rolled: Rarity;
  promoted: boolean;
  xp: number;
  gained: Partial<Record<CurrencyId, number>>;
  levelUps: number[];
  firstOfRarity: boolean;
  newBase: boolean;
  newUnique: boolean;
  pityCounter: number;
}

export interface RandomSource {
  u32: () => number;
  seed: () => number;
}

export const SECURE_RANDOM: RandomSource = { u32: secureU32, seed: secureSeed };

/** Poids de rareté d'un coffre pour ce joueur : table du coffre, ajustée par sa Chance de trouvaille (D6). */
export function chestWeights(p: Profile, id: ChestId): readonly number[] {
  return weightsWithFind(CHESTS[id].weights, statsOf(p).findChance);
}

export function openChest(p: Profile, id: ChestId, rand: RandomSource = SECURE_RANDOM, forceRarity?: Rarity): Result<OpenResult> {
  const can = canOpen(p, id);
  if (!can.ok) return can;
  const def = CHESTS[id];
  for (const [k, v] of Object.entries(chestCost(p, id)) as [CurrencyId, number][]) p.currencies[k] -= v;

  let act = p.currentAct;
  if (id === 'boss') act = p.bossChests.shift()!;

  const rolled = forceRarity ?? rollRarity(chestWeights(p, id), rand.u32);
  let rarity = rolled;
  let promoted = false;
  const pity = p.pity[id];
  if (def.pityEligible && forceRarity === undefined) {
    pity.enabled = p.settings.pity;
    const r = applyPity(rolled, pity);
    rarity = r.rarity;
    promoted = r.promoted;
  }

  const zone = id === 'boss' ? ACTS[act - 1].ilvl[1] : zoneIlvl(p, act);
  const ilvl = Math.min(MAX_ILVL, zone + def.ilvlBonus + uniformBelow(2, rand.u32));
  const item = sealFound(createItem({ seed: rand.seed(), rarity, ilvl, source: id, act }));

  const firstOfRarity = p.stats.byRarity[rarity] === 0;
  const newBase = !p.codexBases[item.baseId];
  const newUnique = !!item.uniqueId && !p.codexUniques[item.uniqueId];
  p.codexBases[item.baseId] = (p.codexBases[item.baseId] ?? 0) | (1 << rarity);
  if (item.uniqueId) p.codexUniques[item.uniqueId] = (p.codexUniques[item.uniqueId] ?? 0) + 1;
  recordSetPiece(p, item);

  addItem(p, item);

  const gained: Partial<Record<CurrencyId, number>> = {};
  const goldFind = 1 + statsOf(p).goldFind / 100;
  for (const [k, v] of Object.entries(def.guaranteed) as [CurrencyId, number][]) {
    const amount = k === 'gold' ? Math.round(v * ACT_GOLD_MULT[act - 1] * goldFind) : v;
    p.currencies[k] += amount;
    gained[k] = amount;
    if (k === 'gold') p.stats.goldEarned += amount;
  }

  p.stats.opened++;
  p.stats.openedBy[id]++;
  p.stats.byRarity[rarity]++;
  p.stats.best = Math.max(p.stats.best, rarity);

  const xp = chestXp(ilvl, rarity);
  const levelUps = addXp(p, xp);

  return ok({ chest: id, item, rolled, promoted, xp, gained, levelUps, firstOfRarity, newBase, newUnique, pityCounter: pity.counter });
}

/** Comment obtenir un coffre encore verrouillé (aperçu du carrousel, U18). */
export function chestUnlockHint(p: Profile, id: ChestId): string {
  const first = p.unlocks.chests ? '' : 'Niveau 5 requis. ';
  switch (id) {
    case 'ordinary':
      return '';
    case 'reinforced':
      return 'Se débloque au niveau 5.';
    case 'rare':
      return `${first}Il faut une Clé rouillée : élites des donjons (3 fragments), objectifs, défis de la semaine.`;
    case 'cursed':
      return `${first}Il faut un Sceau maudit : élites maudites des donjons, défis de la semaine.`;
    case 'boss':
      return 'Vainquez le gardien d’une zone en donjon : il laisse un coffre de capitaine.';
    case 'legendary':
      return 'Il faut un Sceau royal : quêtes des gardiens de Bartholomé, défis de la semaine.';
  }
}
