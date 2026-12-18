/**
 * Statistiques du personnage : calcul pur, à partir du niveau et de
 * l'équipement. Utilisé par l'UI (fiche, comparaisons), le combat et l'hôte
 * multijoueur (recalcul côté hôte : on ne fait jamais confiance aux stats
 * envoyées par un client).
 */
import type { Item } from '../loot/LootEngine';
import { effectiveBase, itemStatContributions, uniqueOf } from '../loot/LootEngine';
import type { Element, Slot, StatKey } from '../loot/itemData';
import type { PowerId } from '../loot/uniques';
import { evolutionMult } from '../loot/evolution';
import { setBonuses, setCounts } from '../loot/sets';
import { gemBonuses } from '../loot/gems';

export type Equipment = Partial<Record<Slot, Item>>;

export interface CharacterStats {
  level: number;
  hpMax: number;
  defense: number;
  /** Fourchette de dégâts d'un coup (tous éléments confondus, avant critique). */
  hitMin: number;
  hitMax: number;
  /** Part élémentaire des dégâts par élément (après multiplicateurs). */
  elements: Record<Element, number>;
  aps: number;
  critChance: number;
  critDmg: number;
  dps: number;
  fireRes: number;
  poisonRes: number;
  voidRes: number;
  lifeSteal: number;
  bossDmg: number;
  block: number;
  regen: number;
  moveSpd: number;
  goldFind: number;
  /** Chance de trouvaille (plafonnée à `STAT_CAPS.findChance`) : multiplie les poids Rare et au-delà. */
  findChance: number;
  cdr: number;
  thorns: number;
  dmgTaken: number;
  /** PV effectifs (PV / (1 − réduction moyenne)) contre un ennemi de niveau égal. */
  ehp: number;
  power: number;
  powers: PowerId[];
  /** Somme brute des affixes (debug / infobulles). */
  raw: Record<StatKey, number>;
}

export const STAT_CAPS = {
  critChance: 75,
  res: 75,
  block: 60,
  cdr: 40,
  lifeSteal: 15,
  findChance: 50,
};

const ZERO_RAW = (): Record<StatKey, number> => ({
  physFlat: 0, physPct: 0, fireFlat: 0, frostFlat: 0, poisonFlat: 0, elePct: 0, atkSpd: 0, critChance: 0, critDmg: 0,
  hpFlat: 0, hpPct: 0, defFlat: 0, defPct: 0, fireRes: 0, poisonRes: 0, voidRes: 0, lifeSteal: 0, bossDmg: 0, block: 0,
  regen: 0, moveSpd: 0, goldFind: 0, findChance: 0, cdr: 0, thorns: 0, dmgTaken: 0,
});

/** Réduction des dégâts apportée par la défense contre un attaquant de niveau donné. */
export function defenseReduction(defense: number, attackerLevel: number): number {
  return defense / (defense + 60 + 14 * attackerLevel);
}

export function computeStats(level: number, equipment: Equipment): CharacterStats {
  const raw = ZERO_RAW();
  let baseDef = 0;
  let baseBlock = 0;
  const powers: PowerId[] = [];
  const weapon = equipment.weapon;
  for (const item of Object.values(equipment)) {
    if (!item) continue;
    for (const a of itemStatContributions(item)) raw[a.key] += a.value;
    const b = effectiveBase(item);
    if (b.defense) baseDef += b.defense;
    if (b.block) baseBlock += b.block;
    const u = uniqueOf(item);
    if (u) powers.push(u.power.id);
  }
  // Bonus d'ensemble (lot 2.3) et gemmes serties (lot 2.4)
  for (const [k, v] of Object.entries(gemBonuses(Object.values(equipment))) as [StatKey, number][]) raw[k] += v;
  for (const [k, v] of Object.entries(setBonuses(setCounts(Object.values(equipment)))) as [StatKey, number][]) raw[k] += v;
  // Pouvoirs passifs des uniques qui modifient directement la fiche.
  const has = (id: PowerId) => powers.includes(id);
  if (has('deadStars')) {
    raw.elePct += 60;
    raw.fireRes += 40;
    raw.poisonRes += 40;
    raw.voidRes += 40;
  }
  if (has('deadGod')) raw.critDmg += 60;
  if (has('avarice')) raw.goldFind += 60;
  if (has('brokenOath')) raw.dmgTaken += 15;
  const dmgMult = has('brokenOath') ? 1.25 : 1;
  // Arme : dégâts de base (mains nues = 2–4).
  let wMin = 2;
  let wMax = 4;
  let aps = 1.1;
  let wElement: Element = 'physical';
  if (weapon) {
    const b = effectiveBase(weapon);
    const evo = evolutionMult(weapon.kills ?? 0);
    wMin = (b.dmgMin ?? wMin) * evo;
    wMax = (b.dmgMax ?? wMax) * evo;
    aps = b.aps ?? aps;
    wElement = b.element ?? 'physical';
  }
  const levelBonus = 1 + (level - 1) * 0.02;
  const physMult = 1 + raw.physPct / 100;
  const eleMult = 1 + raw.elePct / 100;
  const elements: Record<Element, number> = { physical: 0, fire: 0, frost: 0, poison: 0, void: 0 };
  const wAvg = (wMin + wMax) / 2;
  if (wElement === 'physical') elements.physical += (wAvg + raw.physFlat) * physMult;
  else {
    elements[wElement] += wAvg * eleMult;
    elements.physical += raw.physFlat * physMult;
  }
  elements.fire += raw.fireFlat * eleMult;
  elements.frost += raw.frostFlat * eleMult;
  elements.poison += raw.poisonFlat * eleMult;
  for (const k of Object.keys(elements) as Element[]) elements[k] *= levelBonus * dmgMult;
  const spread = wMax > 0 ? (wMax - wMin) / (wMax + wMin) : 0.3;
  const avgHit = Object.values(elements).reduce((a, b) => a + b, 0);
  const hitMin = avgHit * (1 - spread);
  const hitMax = avgHit * (1 + spread);
  const atkSpeed = aps * Math.max(0.3, 1 + raw.atkSpd / 100);
  const critChance = Math.min(STAT_CAPS.critChance, 5 + raw.critChance);
  const critDmg = 150 + raw.critDmg;
  const critFactor = 1 + (critChance / 100) * ((critDmg - 100) / 100);
  const dps = avgHit * atkSpeed * critFactor;

  const hpMax = Math.max(1, (100 + 14 * (level - 1) + raw.hpFlat) * (1 + raw.hpPct / 100) * (has('avarice') ? 0.9 : 1));
  const defense = Math.max(0, (baseDef + raw.defFlat + level * 2) * (1 + raw.defPct / 100) + (has('ironBlood') ? hpMax * 0.04 : 0));
  const fireRes = Math.min(STAT_CAPS.res, raw.fireRes);
  const poisonRes = Math.min(STAT_CAPS.res, raw.poisonRes);
  const voidRes = Math.min(STAT_CAPS.res, raw.voidRes);
  const block = Math.min(STAT_CAPS.block, baseBlock + raw.block);
  const dmgTaken = raw.dmgTaken;
  // PV effectifs : moitié des coups physiques, moitié élémentaires (moyenne des résistances).
  const dr = defenseReduction(defense, level);
  const resAvg = (Math.max(-50, fireRes) + Math.max(-50, poisonRes) + Math.max(-50, voidRes) * 0.5) / 2.5 / 100;
  const mitigation = 0.6 * dr + 0.4 * resAvg;
  const blockFactor = 1 - (block / 100) * 0.6;
  const ehp = (hpMax / Math.max(0.15, (1 - mitigation) * blockFactor)) / (1 + dmgTaken / 100) + raw.regen * 12;
  const power = Math.round(Math.sqrt(Math.max(0.1, dps) * ehp) * 2.2);

  return {
    level,
    hpMax: Math.round(hpMax),
    defense: Math.round(defense),
    hitMin: Math.round(hitMin),
    hitMax: Math.round(hitMax),
    elements,
    aps: atkSpeed,
    critChance,
    critDmg,
    dps,
    fireRes,
    poisonRes,
    voidRes,
    lifeSteal: Math.min(STAT_CAPS.lifeSteal, raw.lifeSteal),
    bossDmg: raw.bossDmg,
    block,
    regen: raw.regen,
    moveSpd: raw.moveSpd,
    goldFind: raw.goldFind,
    findChance: Math.min(STAT_CAPS.findChance, raw.findChance),
    cdr: Math.min(STAT_CAPS.cdr, raw.cdr),
    thorns: raw.thorns,
    dmgTaken,
    ehp,
    power,
    powers,
    raw,
  };
}

export interface StatDelta {
  key: string;
  label: string;
  before: number;
  after: number;
  /** Sens favorable (+1) ou non (−1) d'une hausse. */
  better: number;
  pct?: boolean;
  decimals?: number;
}

/** Différences de statistiques principales entre deux états. */
export function diffStats(a: CharacterStats, b: CharacterStats): StatDelta[] {
  const rows: StatDelta[] = [
    { key: 'power', label: 'Puissance', before: a.power, after: b.power, better: 1 },
    { key: 'dps', label: 'Dégâts / s', before: a.dps, after: b.dps, better: 1, decimals: 1 },
    { key: 'hpMax', label: 'Points de vie', before: a.hpMax, after: b.hpMax, better: 1 },
    { key: 'defense', label: 'Défense', before: a.defense, after: b.defense, better: 1 },
    { key: 'critChance', label: 'Chance critique', before: a.critChance, after: b.critChance, better: 1, pct: true, decimals: 1 },
    { key: 'aps', label: 'Attaques / s', before: a.aps, after: b.aps, better: 1, decimals: 2 },
    { key: 'fireRes', label: 'Rés. feu', before: a.fireRes, after: b.fireRes, better: 1, pct: true },
    { key: 'poisonRes', label: 'Rés. poison', before: a.poisonRes, after: b.poisonRes, better: 1, pct: true },
    { key: 'voidRes', label: 'Rés. ombre', before: a.voidRes, after: b.voidRes, better: 1, pct: true },
    { key: 'lifeSteal', label: 'Vol de vie', before: a.lifeSteal, after: b.lifeSteal, better: 1, pct: true, decimals: 1 },
    { key: 'block', label: 'Blocage', before: a.block, after: b.block, better: 1, pct: true },
  ];
  return rows.filter((r) => Math.abs(r.after - r.before) > (r.decimals ? Math.pow(10, -r.decimals) / 2 : 0.5));
}
