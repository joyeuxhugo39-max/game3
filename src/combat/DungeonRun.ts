/**
 * DungeonRun — l'expédition : une carte à embranchements (5 étages), des
 * choix de route (combat, élite, sanctuaire, trésor, repos) et le boss.
 *
 * Les PV et les potions sont conservés d'une salle à l'autre : choisir une
 * élite (meilleur butin) plutôt qu'un repos est un vrai pari.
 * Les récompenses sont déterministes pour les monnaies et tirées avec les
 * mêmes probabilités que les coffres pour les objets (aucun bonus caché).
 */
import { ACTS, CHESTS, CurrencyId, MAX_ILVL, RARITIES, Rarity } from '../config/gameConfig';
import { Rng } from '../core/rng';
import { ACT_GOLD_MULT } from '../game/ChestSystem';
import { createItem, Item, sealFound } from '../loot/LootEngine';
import { rollRarity } from '../loot/RaritySystem';
import { buildEncounter, Encounter, ENEMIES } from './content';
import { NO_MODS, RunMods } from './CombatSim';

export type NodeKind = 'fight' | 'elite' | 'shrine' | 'treasure' | 'rest' | 'boss';

export interface RunNode {
  id: number;
  floor: number;
  col: number;
  kind: NodeKind;
  next: number[];
}

export interface RunMap {
  act: number;
  seed: number;
  floors: number;
  nodes: RunNode[];
}

export const NODE_INFO: Record<NodeKind, { name: string; text: string; icon: string; color: string }> = {
  fight: { name: 'Combat', text: 'Des ennemis gardent ce passage.', icon: 'crossed-swords', color: '#c9b48a' },
  elite: { name: 'Élite', text: 'Un ennemi d’élite. Plus dangereux, meilleur butin (Clé d’ombre garantie).', icon: 'skull-crossed-bones', color: '#ff6a4a' },
  shrine: { name: 'Sanctuaire', text: 'Choisissez une bénédiction… ou un pacte.', icon: 'magic-swirl', color: '#9d7bff' },
  treasure: { name: 'Trésor', text: 'Un butin sans combat : or, matériaux et un objet.', icon: 'locked-chest', color: '#f2c14e' },
  rest: { name: 'Feu de camp', text: 'Soigner 50 % des PV, ou préparer une potion.', icon: 'heart-bottle', color: '#ff9a3c' },
  boss: { name: 'Boss', text: 'Le maître des lieux. Un Coffre de capitaine vous attend.', icon: 'crowned-skull', color: '#ff2d55' },
};

/** Structure des étages : types possibles par colonne. */
const LAYOUT: NodeKind[][][] = [
  [['fight']],
  [['fight'], ['elite', 'treasure']],
  [['fight', 'elite'], ['shrine'], ['fight', 'treasure']],
  [['rest'], ['elite', 'fight']],
  [['boss']],
];

export function generateMap(seed: number, act: number): RunMap {
  const rng = new Rng(seed ^ 0x5bd1e995);
  const nodes: RunNode[] = [];
  const byFloor: RunNode[][] = [];
  let id = 0;
  LAYOUT.forEach((floor, f) => {
    const row: RunNode[] = [];
    floor.forEach((opts, col) => {
      const n: RunNode = { id: id++, floor: f, col, kind: rng.pick(opts), next: [] };
      row.push(n);
      nodes.push(n);
    });
    byFloor.push(row);
  });
  // liens : chaque nœud mène vers 1 ou 2 nœuds voisins de l'étage suivant
  for (let f = 0; f < byFloor.length - 1; f++) {
    const cur = byFloor[f];
    const nxt = byFloor[f + 1];
    for (const n of cur) {
      const pos = cur.length === 1 ? 0.5 : n.col / (cur.length - 1);
      const ranked = [...nxt].sort((a, b) => Math.abs(pos - (nxt.length === 1 ? 0.5 : a.col / (nxt.length - 1))) - Math.abs(pos - (nxt.length === 1 ? 0.5 : b.col / (nxt.length - 1))));
      n.next = ranked.slice(0, Math.min(2, ranked.length)).map((x) => x.id);
    }
    // tout nœud de l'étage suivant doit être atteignable
    for (const m of nxt) if (!cur.some((n) => n.next.includes(m.id))) cur[Math.min(cur.length - 1, m.col)].next.push(m.id);
  }
  return { act, seed, floors: LAYOUT.length, nodes };
}

// ---------------------------------------------------------------------------
// Sanctuaires
// ---------------------------------------------------------------------------

export interface Blessing {
  id: string;
  name: string;
  text: string;
  /** Pacte : avantage fort avec un prix. */
  pact?: boolean;
}

export const BLESSINGS: Blessing[] = [
  { id: 'blood', name: 'Autel de sang', text: '+30 % de dégâts, −20 % de PV maximum.', pact: true },
  { id: 'stone', name: 'Pierre de garde', text: '+30 % de Défense et une potion supplémentaire.' },
  { id: 'haste', name: 'Rune de célérité', text: '+20 % de vitesse d’attaque.' },
  { id: 'chalice', name: 'Calice maudit', text: 'Or et matériaux ×2 jusqu’à la fin de l’expédition, mais +35 % de dégâts subis.', pact: true },
  { id: 'spring', name: 'Source claire', text: 'Rend tous vos PV et une potion.' },
  { id: 'ember', name: 'Braise du martyr', text: '+20 % de dégâts et +15 % de Défense.' },
];

export function applyBlessing(run: RunState, id: string): void {
  const m = run.mods;
  switch (id) {
    case 'blood':
      m.dmg *= 1.3;
      m.hp *= 0.8;
      break;
    case 'stone':
      m.def *= 1.3;
      run.potions++;
      break;
    case 'haste':
      m.aps *= 1.2;
      break;
    case 'chalice':
      run.lootMult *= 2;
      m.taken *= 1.35;
      break;
    case 'spring':
      run.hpFrac = 1;
      run.potions++;
      break;
    case 'ember':
      m.dmg *= 1.2;
      m.def *= 1.15;
      break;
  }
  run.blessings.push(id);
}

// ---------------------------------------------------------------------------
// État de l'expédition
// ---------------------------------------------------------------------------

export interface RunState {
  map: RunMap;
  act: number;
  /** Nœud actuel (dernier atteint), −1 avant l'entrée. */
  at: number;
  cleared: number[];
  hpFrac: number;
  potions: number;
  mods: RunMods;
  lootMult: number;
  blessings: string[];
  /** Butin cumulé (affiché dans le bilan). */
  gained: Partial<Record<CurrencyId, number>>;
  xp: number;
  items: Item[];
  bossDown: boolean;
  over: boolean;
  /** Points du coffre d'expédition (D23) : sa rareté monte de palier en palier ; perdu si le héros tombe. */
  chestPts: number;
  /** Malédictions volontaires prises au départ. */
  curses: string[];
  /** Profondeurs sans fin : les cartes s'enchaînent tant que le héros continue. */
  endless: boolean;
  /** Étages déjà franchis avant la carte en cours (profondeurs sans fin : +5 par gardien vaincu). */
  depthBase: number;
}

export function newRun(seed: number, act: number, potions = 3, endless = false): RunState {
  return {
    map: generateMap(seed, act), act, at: -1, cleared: [], hpFrac: 1, potions, mods: { ...NO_MODS }, lootMult: 1, blessings: [], gained: {}, xp: 0, items: [],
    bossDown: false, over: false, chestPts: 0, curses: [], endless, depthBase: 0,
  };
}

/** Profondeurs sans fin : carte suivante après un gardien (5 étages plus bas, ennemis plus coriaces). */
export function descend(run: RunState): void {
  run.depthBase += run.map.floors;
  run.map = generateMap((run.map.seed + 0x9e3779b9) >>> 0, run.act);
  run.at = -1;
  run.cleared = [];
  run.bossDown = false;
}

/** Étages franchis depuis l'entrée (record des profondeurs sans fin). */
export function floorsCleared(run: RunState): number {
  const here = run.at >= 0 && run.cleared.includes(run.at) ? run.map.nodes[run.at].floor + 1 : run.at >= 0 ? run.map.nodes[run.at].floor : 0;
  return run.depthBase + here;
}

// ---------------------------------------------------------------------------
// Coffre d'expédition (D23)
// ---------------------------------------------------------------------------

/** Points nécessaires pour chaque rareté du coffre (Commun → Mythique), affichés tels quels au joueur. */
export const CHEST_TIERS: readonly number[] = [0, 2, 4, 6, 9, 13];

/** Points gagnés par salle franchie (les surprises ajoutent les leurs). */
export const ROOM_POINTS: Record<NodeKind, number> = { fight: 1, elite: 2, treasure: 1, shrine: 0, rest: 0, boss: 3 };

/** Rareté actuelle du coffre. */
export function chestRarity(pts: number): Rarity {
  let r = 0;
  for (let i = 0; i < CHEST_TIERS.length; i++) if (pts >= CHEST_TIERS[i]) r = i;
  return r as Rarity;
}

/** Palier suivant : rareté et points manquants ; null au sommet. */
export function nextChestTier(pts: number): { rarity: Rarity; need: number } | null {
  const r = chestRarity(pts);
  if (r >= CHEST_TIERS.length - 1) return null;
  return { rarity: (r + 1) as Rarity, need: CHEST_TIERS[r + 1] - pts };
}

/** Contenu du coffre rapporté : un objet de sa rareté (niveau du donjon + 2) et des doublons. */
export function chestPayout(act: number, pts: number, playerLevel: number, u32: () => number): NodeReward {
  const rarity = chestRarity(pts);
  const ilvl = Math.min(MAX_ILVL, dungeonIlvl(act, playerLevel) + 2);
  return { currencies: { gold: chestGold(act, pts) }, xp: 0, items: [{ seed: u32(), rarity, ilvl }], bossChest: false, firstKill: false, shards: 0 };
}

/** Doublons du coffre : 30 × (rareté + 1)² × multiplicateur d'or de la zone. */
export function chestGold(act: number, pts: number): number {
  const r = chestRarity(pts);
  return Math.round(30 * (r + 1) * (r + 1) * ACT_GOLD_MULT[act - 1]);
}

/**
 * Valeur d'un coffre en doublons, pour la simulation gain / risque (GAME_DESIGN §5.6) : ses doublons plus le prix de
 * vente moyen de son objet (formule de LootEngine, affixes moyens de la rareté).
 */
export function chestValue(act: number, pts: number, ilvl: number): number {
  const r = chestRarity(pts);
  const d = RARITIES[r];
  const affixes = (d.affixes[0] + d.affixes[1]) / 2;
  return chestGold(act, pts) + 4 * (1 + ilvl * 0.18) * d.valueMult * (1 + affixes * 0.1);
}

/**
 * Espérance de « continuer une salle » face à « rentrer maintenant » : q = chance de survivre à la salle, gain = points
 * qu'elle rapporte. Ne compte que le coffre (le butin de la salle s'ajoute encore en faveur de « continuer »).
 */
export function pushYourLuck(act: number, pts: number, ilvl: number, q: number, gain: number): { bank: number; cont: number } {
  return { bank: chestValue(act, pts, ilvl), cont: q * chestValue(act, pts + gain, ilvl) };
}

// ---------------------------------------------------------------------------
// Malédictions volontaires (D23) : prises avant la première salle, chacune donne un point de coffre d'avance.
// ---------------------------------------------------------------------------

export interface Curse {
  id: string;
  name: string;
  text: string;
}

export const CURSES: Curse[] = [
  { id: 'brittle', name: 'Os de verre', text: '+20 % de dégâts subis.' },
  { id: 'rust', name: 'Lame rouillée', text: '−15 % de dégâts infligés.' },
  { id: 'dry', name: 'Gourde vide', text: 'Deux potions de moins.' },
];

/** Prend ou rend une malédiction (avant la première salle seulement). */
export function toggleCurse(run: RunState, id: string): boolean {
  if (run.at >= 0 || run.depthBase > 0) return false;
  const m = run.mods;
  const on = !run.curses.includes(id);
  const k = on ? 1 : -1;
  if (id === 'brittle') m.taken *= on ? 1.2 : 1 / 1.2;
  else if (id === 'rust') m.dmg *= on ? 0.85 : 1 / 0.85;
  else if (id === 'dry') {
    if (on && run.potions < 2) return false;
    run.potions -= 2 * k;
  } else return false;
  run.chestPts += k;
  run.curses = on ? [...run.curses, id] : run.curses.filter((c) => c !== id);
  return true;
}

// ---------------------------------------------------------------------------
// Surprises (D23) : une salle de combat peut cacher autre chose, à des taux affichés.
// ---------------------------------------------------------------------------

export type SurpriseId = 'mimic' | 'merchant' | 'altar' | 'captain';

export const SURPRISES: { id: SurpriseId; name: string; rate: number; text: string; pts: number }[] = [
  { id: 'mimic', name: 'Mimique', rate: 0.04, text: 'Un coffre qui mord. Coriace, mais il recrache un objet du Coffre cerclé de fer.', pts: 2 },
  { id: 'merchant', name: 'Marchand des brumes', rate: 0.03, text: 'Trois objets à vendre contre des doublons.', pts: 0 },
  { id: 'altar', name: 'Autel du pacte', rate: 0.03, text: 'Offrez des PV pour faire monter le coffre d’expédition.', pts: 0 },
  { id: 'captain', name: 'Capitaine Barbe-Cendre', rate: 0.01, text: 'Un gardien errant. Butin du Coffre de capitaine.', pts: 3 },
];

/** Surprise d'une salle de combat (fixée par la graine de la carte : revenir ne la change pas), ou null. */
export function surpriseFor(run: RunState, node: RunNode): SurpriseId | null {
  if (node.kind !== 'fight') return null;
  const u = new Rng((run.map.seed ^ Math.imul(node.id + 1, 0x27d4eb2d)) >>> 0).next();
  let acc = 0;
  for (const s of SURPRISES) {
    acc += s.rate;
    if (u < acc) return s.id;
  }
  return null;
}

/** Objets du marchand : rareté du Coffre cerclé de fer, prix = 40 × 2^rareté × multiplicateur d'or de la zone. */
export function merchantStock(run: RunState, node: RunNode, playerLevel: number): { seed: number; rarity: Rarity; ilvl: number; price: number }[] {
  const rng = new Rng((run.map.seed ^ Math.imul(node.id + 7, 0x165667b1)) >>> 0);
  const u32 = () => rng.nextU32();
  const ilvl = Math.min(MAX_ILVL, dungeonIlvl(run.act, playerLevel) + 2);
  return [0, 1, 2].map(() => {
    const rarity = rollRarity(CHESTS.reinforced.weights, u32);
    return { seed: u32(), rarity, ilvl, price: Math.round(40 * 2 ** rarity * ACT_GOLD_MULT[run.act - 1]) };
  });
}

/** Autel du pacte : 30 % des PV maximum contre 2 points de coffre (refusé sous 35 % de PV). */
export const ALTAR = { hp: 0.3, pts: 2, minHp: 0.35 } as const;

/** Nœuds accessibles depuis la position actuelle. */
export function reachable(run: RunState): RunNode[] {
  if (run.over) return [];
  if (run.at < 0) return run.map.nodes.filter((n) => n.floor === 0);
  const cur = run.map.nodes[run.at];
  return cur.next.map((id) => run.map.nodes[id]);
}

export function canEnter(run: RunState, nodeId: number): boolean {
  return reachable(run).some((n) => n.id === nodeId);
}

/** Profondeur → difficulté : les salles profondes sont un peu plus coriaces (profondeurs sans fin comprises). */
export function depthScale(floor: number): number {
  return 1 + floor * 0.07;
}

export function encounterFor(run: RunState, node: RunNode, seed: number): Encounter {
  const rng = new Rng(seed);
  const sur = surpriseFor(run, node);
  if (sur === 'mimic') return { kind: 'elite', spawns: [{ id: 'mimic', lane: 1, row: 0 }] };
  if (sur === 'captain') return { kind: 'elite', spawns: [{ id: 'captain', lane: 1, row: 1 }] };
  const kind = node.kind === 'elite' ? 'elite' : node.kind === 'boss' ? 'boss' : 'fight';
  return buildEncounter(run.act, kind, node.floor, () => rng.next());
}

// ---------------------------------------------------------------------------
// Récompenses (calculées par l'hôte, individuelles en coopération)
// ---------------------------------------------------------------------------

export interface NodeReward {
  currencies: Partial<Record<CurrencyId, number>>;
  xp: number;
  /** Spécifications d'objets (régénérables et vérifiables). */
  items: { seed: number; rarity: Rarity; ilvl: number }[];
  bossChest: boolean;
  firstKill: boolean;
  /** Fragments de clé (D22) : 3 forment une Clé rouillée. */
  shards: number;
}

export interface RewardContext {
  act: number;
  floor: number;
  kind: NodeKind;
  playerLevel: number;
  lootMult: number;
  goldFind: number;
  firstKill: boolean;
  /** Une élite maudite a été vaincue. */
  cursedElite?: boolean;
  /** Salle à surprise (mimique, capitaine) : butin propre. */
  surprise?: SurpriseId | null;
  /** Source d'aléa (cryptographique en jeu, déterministe en test). */
  u32: () => number;
}

export function dungeonIlvl(act: number, playerLevel: number): number {
  const a = ACTS[act - 1];
  return Math.max(a.ilvl[0], Math.min(a.ilvl[1], playerLevel + 2));
}

export function computeReward(c: RewardContext): NodeReward {
  const gm = ACT_GOLD_MULT[c.act - 1];
  const lm = c.lootMult;
  const lvl = ACTS[c.act - 1].enemyLevel;
  const r: NodeReward = { currencies: {}, xp: 0, items: [], bossChest: false, firstKill: false, shards: 0 };
  const add = (k: CurrencyId, v: number) => {
    if (v > 0) r.currencies[k] = (r.currencies[k] ?? 0) + Math.round(v);
  };
  const chance = (p: number) => c.u32() / 4294967296 < p;
  const rollItem = (weights: readonly number[], bonus: number) => {
    const ilvl = Math.min(MAX_ILVL, dungeonIlvl(c.act, c.playerLevel) + bonus);
    r.items.push({ seed: c.u32(), rarity: rollRarity(weights, c.u32), ilvl });
  };
  const gold = (base: number) => add('gold', base * gm * lm * (1 + c.goldFind / 100));
  if (c.surprise === 'mimic') {
    gold(40);
    r.xp = 40 + lvl * 5;
    add('iron', (4 + c.act) * lm);
    rollItem(CHESTS.reinforced.weights, 2);
    return r;
  }
  if (c.surprise === 'captain') {
    gold(80);
    r.xp = 100 + lvl * 10;
    add('essence', (3 + c.act) * lm);
    rollItem(CHESTS.boss.weights, 4);
    if (chance(0.5)) add('legendSeal', 1);
    r.shards = 2;
    return r;
  }
  switch (c.kind) {
    case 'fight':
      gold(16);
      r.xp = 22 + lvl * 3;
      add('iron', (2 + c.act) * lm);
      if (c.act >= 3) add('essence', 1 * lm);
      if (chance(0.3)) rollItem(CHESTS.ordinary.weights, 1);
      break;
    case 'elite':
      gold(34);
      r.xp = 40 + lvl * 5;
      add('iron', (4 + c.act) * lm);
      add('essence', (c.act >= 2 ? 2 : 1) * lm);
      r.shards = 1;
      if (c.cursedElite) add('cursedSigil', 1);
      if (chance(0.65)) rollItem(CHESTS.reinforced.weights, 2);
      break;
    case 'treasure':
      gold(45);
      r.xp = 15 + lvl * 2;
      add('iron', 6 * lm);
      add('essence', 2 * lm);
      rollItem(CHESTS.reinforced.weights, 2);
      break;
    case 'boss':
      gold(90);
      r.xp = 120 + lvl * 12;
      add('iron', 15 * lm);
      add('essence', (3 + c.act * 2) * lm);
      if (c.act >= 2) add('ember', c.act * 2);
      if (c.act >= 4) add('voidshard', 2);
      // Sceau légendaire : garanti au premier boss vaincu de l'acte, sinon 20 %.
      if (c.firstKill || chance(0.2)) add('legendSeal', 1);
      r.shards = 2;
      r.bossChest = true;
      r.firstKill = c.firstKill;
      break;
    default:
      break;
  }
  return r;
}

/** Régénère les objets d'une récompense (vérifiable : même graine → même objet). */
export function rewardItems(r: NodeReward, act: number, source: 'dungeon' | 'coop' = 'dungeon'): Item[] {
  return r.items.map((s) => sealFound(createItem({ seed: s.seed, rarity: s.rarity, ilvl: s.ilvl, source, act })));
}

/** Nom du boss d'un acte (affichage). */
export function bossOf(act: number) {
  return ENEMIES[['warden', 'briarmother', 'drownedking', 'velzhar'][act - 1]];
}
