/** Héros de référence d'un palier (partagé par les tests de combat). */
import { Rarity } from '../../src/config/gameConfig';
import type { HeroInit } from '../../src/combat/CombatSim';
import { computeStats, Equipment } from '../../src/game/stats';
import { createItem } from '../../src/loot/LootEngine';
import { UNIQUES } from '../../src/loot/uniques';

export const ENTRY = [
  { lvl: 7, ilvl: 7 },
  { lvl: 17, ilvl: 18 },
  { lvl: 31, ilvl: 34 },
  { lvl: 46, ilvl: 50 },
  { lvl: 58, ilvl: 64 },
];

/** Équipement Inhabituel/Rare au niveau de l'acte. */
export function refHero(act: number, seed: number, rarity = Rarity.Rare, extra?: string): HeroInit {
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
