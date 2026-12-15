/**
 * UpgradeSystem — la forge. Règles entièrement affichées au joueur :
 *  - +1 à +5 : réussite garantie ;
 *  - +6 à +8 : chance de réussite décroissante ; un échec consomme les
 *    matériaux mais ne fait rien perdre d'autre ;
 *  - +9 et +10 : un échec fait aussi perdre un niveau d'amélioration.
 */
import { CurrencyId, RARITIES, UPGRADE, UPGRADE_MATERIALS } from '../config/gameConfig';
import { secureU32 } from '../core/rng';
import type { Item } from '../loot/LootEngine';
import { fail, findItem, ok, Result } from './InventorySystem';
import type { Profile } from './state';

export interface UpgradeCost {
  gold: number;
  mats: Partial<Record<CurrencyId, number>>;
}

export function upgradeCost(item: Item): UpgradeCost {
  const n = item.upgrade + 1;
  const r = item.rarity;
  const gold = Math.round(12 * Math.pow(n, 1.55) * (1 + item.ilvl / 12) * (1 + r * 0.45));
  const mats: Partial<Record<CurrencyId, number>> = {};
  const list = UPGRADE_MATERIALS[r];
  mats[list[0]] = Math.ceil(n * (1.5 + r * 0.4));
  if (list[1]) mats[list[1]] = Math.max(1, Math.floor(n / 2));
  return { gold, mats };
}

export function upgradeChance(item: Item): number {
  return UPGRADE.successChance[Math.min(UPGRADE.maxLevel, item.upgrade + 1)];
}

/** Conséquence d'un échec au prochain palier. */
export function failurePenalty(item: Item): 'none' | 'materials' | 'downgrade' {
  const next = item.upgrade + 1;
  if (upgradeChance(item) >= 1) return 'none';
  return next >= UPGRADE.downgradeFrom ? 'downgrade' : 'materials';
}

export function canUpgrade(p: Profile, item: Item): Result<UpgradeCost> {
  if (item.upgrade >= UPGRADE.maxLevel) return fail('Amélioration maximale atteinte.');
  const cost = upgradeCost(item);
  if (p.currencies.gold < cost.gold) return fail(`Il manque ${cost.gold - p.currencies.gold} or.`);
  for (const [k, v] of Object.entries(cost.mats) as [CurrencyId, number][]) {
    if (p.currencies[k] < v) return fail('Matériaux insuffisants.');
  }
  return ok(cost);
}

export interface UpgradeOutcome {
  success: boolean;
  from: number;
  to: number;
  chance: number;
}

export function upgrade(p: Profile, itemId: string, roll: () => number = () => secureU32() / 4294967296): Result<UpgradeOutcome> {
  const f = findItem(p, itemId);
  if (!f) return fail('Objet introuvable.');
  const item = f.item;
  const c = canUpgrade(p, item);
  if (!c.ok) return c;
  p.currencies.gold -= c.value.gold;
  for (const [k, v] of Object.entries(c.value.mats) as [CurrencyId, number][]) p.currencies[k] -= v;
  const chance = upgradeChance(item);
  const from = item.upgrade;
  const success = roll() < chance;
  if (success) {
    item.upgrade++;
    p.stats.upgrades++;
  } else {
    p.stats.upgradeFails++;
    if (failurePenalty({ ...item, upgrade: from } as Item) === 'downgrade') item.upgrade = Math.max(0, item.upgrade - 1);
  }
  return ok({ success, from, to: item.upgrade, chance });
}

export function purifyCost(item: Item): UpgradeCost {
  return { gold: Math.round(40 * (1 + item.ilvl / 10) * RARITIES[item.rarity].valueMult ** 0.5), mats: { essence: 2 + item.rarity } };
}

export function purify(p: Profile, itemId: string): Result<void> {
  const f = findItem(p, itemId);
  if (!f) return fail('Objet introuvable.');
  const item = f.item;
  if (!item.curse || item.purified) return fail('Cet objet n’est pas maudit.');
  const cost = purifyCost(item);
  if (p.currencies.gold < cost.gold || p.currencies.essence < (cost.mats.essence ?? 0)) return fail('Ressources insuffisantes.');
  p.currencies.gold -= cost.gold;
  p.currencies.essence -= cost.mats.essence ?? 0;
  item.purified = true;
  return ok(undefined);
}
