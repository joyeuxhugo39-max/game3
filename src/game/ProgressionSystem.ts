/**
 * ProgressionSystem — niveaux, déblocage progressif des fonctionnalités,
 * objectifs à récompenses déterministes et succès.
 *
 * Les systèmes avancés ne sont jamais montrés d'emblée : chacun apparaît
 * quand le joueur en a l'usage (cf. FEATURES).
 */
import { ACTS, CurrencyId, MAX_LEVEL, Rarity, xpToNext } from '../config/gameConfig';
import { UNIQUES } from '../loot/uniques';
import { CATEGORY_ORDER } from '../loot/itemData';
import type { FeatureId, Profile } from './state';
import { computeStats } from './stats';

export function addXp(p: Profile, amount: number): number[] {
  const ups: number[] = [];
  if (p.level >= MAX_LEVEL) return ups;
  p.xp += amount;
  while (p.level < MAX_LEVEL && p.xp >= xpToNext(p.level)) {
    p.xp -= xpToNext(p.level);
    p.level++;
    ups.push(p.level);
  }
  if (p.level >= MAX_LEVEL) p.xp = 0;
  return ups;
}

// ---------------------------------------------------------------------------
// Fonctionnalités
// ---------------------------------------------------------------------------

export interface FeatureDef {
  id: FeatureId;
  name: string;
  hint: string;
  /** Condition de déblocage. */
  when: (p: Profile) => boolean;
  /** Description de la condition (affichée tant que verrouillé). */
  requirement: string;
}

export const FEATURES: FeatureDef[] = [
  { id: 'inventory', name: 'Inventaire', hint: 'Vos trouvailles.', when: () => true, requirement: '' },
  { id: 'character', name: 'Personnage', hint: 'Équipement et statistiques.', when: () => true, requirement: '' },
  { id: 'objectives', name: 'Objectifs', hint: 'Des récompenses garanties vous attendent.', when: (p) => p.stats.opened >= 3, requirement: 'Ouvrir 3 coffres' },
  { id: 'salvage', name: 'Recyclage', hint: 'Recyclez les objets inutiles en matériaux de forge.', when: (p) => p.level >= 2, requirement: 'Niveau 2' },
  { id: 'codex', name: 'Codex', hint: 'Toutes les reliques connues… et celles qui restent à trouver.', when: (p) => p.level >= 3, requirement: 'Niveau 3' },
  { id: 'achievements', name: 'Hauts faits', hint: 'Vos exploits sont consignés.', when: (p) => p.level >= 3, requirement: 'Niveau 3' },
  { id: 'forge', name: 'Forge', hint: 'Améliorez vos objets avec le fer et l’essence.', when: (p) => p.level >= 4, requirement: 'Niveau 4' },
  { id: 'chests', name: 'Coffres', hint: 'De nouveaux coffres, de meilleures chances.', when: (p) => p.level >= 5, requirement: 'Niveau 5' },
  { id: 'dungeon', name: 'Donjons', hint: 'Affrontez les morts de Port-Lanterne.', when: (p) => p.level >= 6, requirement: 'Niveau 6' },
];

/** Débloque les fonctionnalités dont la condition est remplie ; renvoie les nouvelles. */
export function checkUnlocks(p: Profile): FeatureDef[] {
  const fresh: FeatureDef[] = [];
  for (const f of FEATURES) {
    if (!p.unlocks[f.id] && f.when(p)) {
      p.unlocks[f.id] = true;
      fresh.push(f);
    }
  }
  return fresh;
}

// ---------------------------------------------------------------------------
// Objectifs (récompenses déterministes)
// ---------------------------------------------------------------------------

export interface ObjectiveDef {
  id: string;
  title: string;
  /** Progression courante / cible. */
  progress: (p: Profile) => [number, number];
  reward: Partial<Record<CurrencyId, number>>;
  /** Visible seulement si la condition est remplie. */
  visible?: (p: Profile) => boolean;
  /** PNJ qui confie l'objectif (lot 5.2) : son portrait s'affiche à côté. */
  giver?: 'isa' | 'bartholome';
}

const power = (p: Profile) => computeStats(p.level, p.equipped).power;
const equippedMinRarity = (p: Profile, r: Rarity) => Object.values(p.equipped).some((i) => i && i.rarity >= r);
const maxUpgrade = (p: Profile) => Math.max(0, ...[...p.inventory, ...Object.values(p.equipped)].map((i) => i?.upgrade ?? 0));
const codexCount = (p: Profile) => Object.keys(p.codexBases).length + Object.keys(p.codexUniques).length;

export const OBJECTIVES: ObjectiveDef[] = [
  { id: 'open5', title: 'Ouvrir 5 coffres', progress: (p) => [p.stats.opened, 5], reward: { gold: 30 } },
  { id: 'equipUncommon', title: 'Équiper un objet Inhabituel ou mieux', progress: (p) => [equippedMinRarity(p, Rarity.Uncommon) ? 1 : 0, 1], reward: { gold: 40 } },
  { id: 'level3', title: 'Atteindre le niveau 3', progress: (p) => [p.level, 3], reward: { iron: 10 } },
  { id: 'salvage5', title: 'Recycler 5 objets', progress: (p) => [p.stats.salvaged, 5], reward: { iron: 6, essence: 1 }, visible: (p) => !!p.unlocks.salvage, giver: 'isa' },
  { id: 'open25', title: 'Ouvrir 25 coffres', progress: (p) => [p.stats.opened, 25], reward: { gold: 80, iron: 8 } },
  { id: 'upgrade3', title: 'Améliorer un objet jusqu’à +3', progress: (p) => [maxUpgrade(p), 3], reward: { iron: 15 }, visible: (p) => !!p.unlocks.forge, giver: 'isa' },
  { id: 'power150', title: 'Atteindre 150 de puissance', progress: (p) => [power(p), 150], reward: { gold: 120 } },
  { id: 'reinforced5', title: 'Ouvrir 5 coffres renforcés', progress: (p) => [p.stats.openedBy.reinforced, 5], reward: { shadowKey: 1 }, visible: (p) => !!p.unlocks.chests, giver: 'bartholome' },
  { id: 'epic1', title: 'Trouver un objet Épique', progress: (p) => [p.stats.byRarity[Rarity.Epic] + p.stats.byRarity[Rarity.Legendary] + p.stats.byRarity[Rarity.Mythic] > 0 ? 1 : 0, 1], reward: { essence: 3 } },
  { id: 'dungeon1', title: 'Terminer un donjon', progress: (p) => [p.stats.dungeons, 1], reward: { cursedSigil: 1, gold: 100 }, visible: (p) => !!p.unlocks.dungeon, giver: 'bartholome' },
  { id: 'boss1', title: `Vaincre le gardien : ${ACTS[0].name}`, progress: (p) => [p.act >= 2 ? 1 : 0, 1], reward: { legendSeal: 1 }, visible: (p) => !!p.unlocks.dungeon, giver: 'bartholome' },
  { id: 'open100', title: 'Ouvrir 100 coffres', progress: (p) => [p.stats.opened, 100], reward: { shadowKey: 2, essence: 4 } },
  { id: 'upgrade7', title: 'Améliorer un objet jusqu’à +7', progress: (p) => [maxUpgrade(p), 7], reward: { essence: 6 }, visible: (p) => !!p.unlocks.forge, giver: 'isa' },
  { id: 'codex30', title: 'Consigner 30 entrées au codex', progress: (p) => [codexCount(p), 30], reward: { ember: 1, gold: 300 }, visible: (p) => !!p.unlocks.codex },
  { id: 'boss2', title: `Vaincre le gardien : ${ACTS[1].name}`, progress: (p) => [p.act >= 3 ? 1 : 0, 1], reward: { legendSeal: 1, ember: 2 }, visible: (p) => p.act >= 2, giver: 'bartholome' },
  { id: 'open300', title: 'Ouvrir 300 coffres', progress: (p) => [p.stats.opened, 300], reward: { legendSeal: 1 } },
  { id: 'boss3', title: `Vaincre le gardien : ${ACTS[2].name}`, progress: (p) => [p.act >= 4 ? 1 : 0, 1], reward: { legendSeal: 1, ember: 4 }, visible: (p) => p.act >= 3, giver: 'bartholome' },
  { id: 'boss4', title: `Vaincre le gardien : ${ACTS[3].name}`, progress: (p) => [p.act >= 5 || p.bossesDefeated.includes(ACTS[3].bossId) ? 1 : 0, 1], reward: { legendSeal: 2, voidshard: 3 }, visible: (p) => p.act >= 4, giver: 'bartholome' },
  { id: 'boss5', title: `Vaincre le gardien : ${ACTS[4].name}`, progress: (p) => [p.bossesDefeated.includes(ACTS[4].bossId) ? 1 : 0, 1], reward: { legendSeal: 3, voidshard: 5 }, visible: (p) => p.act >= 5, giver: 'bartholome' },
];

export interface ObjectiveState {
  def: ObjectiveDef;
  cur: number;
  max: number;
  done: boolean;
}

/** Les trois prochains objectifs non réclamés et visibles. */
export function activeObjectives(p: Profile, n = 3): ObjectiveState[] {
  if (!p.unlocks.objectives) return [];
  const out: ObjectiveState[] = [];
  for (const def of OBJECTIVES) {
    if (p.objectivesClaimed.includes(def.id)) continue;
    if (def.visible && !def.visible(p)) continue;
    const [cur, max] = def.progress(p);
    out.push({ def, cur: Math.min(cur, max), max, done: cur >= max });
    if (out.length >= n) break;
  }
  return out;
}

export function claimObjective(p: Profile, id: string): Partial<Record<CurrencyId, number>> | null {
  const st = activeObjectives(p, 99).find((o) => o.def.id === id);
  if (!st || !st.done) return null;
  p.objectivesClaimed.push(id);
  for (const [k, v] of Object.entries(st.def.reward) as [CurrencyId, number][]) p.currencies[k] += v;
  return st.def.reward;
}

// ---------------------------------------------------------------------------
// Défis de la semaine (lot 5.2, D25) : trois défis tirés chaque lundi 0 h (UTC), comptés depuis le début de la
// semaine ; ceux qui ne sont pas faits sont simplement remplacés (aucune punition d'absence, D16).
// ---------------------------------------------------------------------------

export interface WeeklyDef {
  id: string;
  title: string;
  /** Compteur à vie dont la semaine mesure la progression. */
  stat: (p: Profile) => number;
  target: number;
  reward: Partial<Record<CurrencyId, number>>;
  /** Tirable seulement si la condition est remplie au moment du tirage. */
  when?: (p: Profile) => boolean;
}

export const WEEKLY: WeeklyDef[] = [
  { id: 'w_open', title: 'Ouvrir 40 coffres', stat: (p) => p.stats.opened, target: 40, reward: { gold: 250, shadowKey: 1 } },
  { id: 'w_salvage', title: 'Recycler 25 objets', stat: (p) => p.stats.salvaged, target: 25, reward: { iron: 40, essence: 3 }, when: (p) => !!p.unlocks.salvage },
  { id: 'w_upgrade', title: 'Réussir 8 améliorations', stat: (p) => p.stats.upgrades, target: 8, reward: { essence: 6, iron: 20 }, when: (p) => !!p.unlocks.forge },
  { id: 'w_kills', title: 'Vaincre 60 ennemis en donjon', stat: (p) => p.stats.kills, target: 60, reward: { iron: 30, essence: 4 }, when: (p) => !!p.unlocks.dungeon },
  { id: 'w_elites', title: 'Vaincre 6 élites', stat: (p) => p.stats.elites, target: 6, reward: { cursedSigil: 1, ember: 2 }, when: (p) => !!p.unlocks.dungeon },
  { id: 'w_dungeons', title: 'Terminer 3 expéditions', stat: (p) => p.stats.dungeons, target: 3, reward: { cursedSigil: 1, gold: 300 }, when: (p) => !!p.unlocks.dungeon },
  { id: 'w_bosses', title: 'Vaincre 2 gardiens', stat: (p) => p.stats.bosses, target: 2, reward: { legendSeal: 1 }, when: (p) => p.bossesDefeated.length > 0 },
  { id: 'w_rare', title: 'Trouver 5 objets Rares ou mieux', stat: (p) => p.stats.byRarity.slice(Rarity.Rare).reduce((a, b) => a + b, 0), target: 5, reward: { essence: 4, gold: 100 } },
  { id: 'w_gold', title: 'Gagner 3 000 doublons', stat: (p) => p.stats.goldEarned, target: 3000, reward: { ember: 2, essence: 2 } },
];
export const WEEKLY_COUNT = 3;

const DAY = 86_400_000;
/** Lundi 0 h (UTC) de la semaine de `now`. */
export function weekStart(now: number): number {
  const d = Math.floor(now / DAY);
  // 1er janvier 1970 = jeudi : jour 0 → indice 3 (lundi = 0)
  return (d - ((d + 3) % 7)) * DAY;
}
/** Semaine ISO 8601 (UTC) : « 2026-W51 ». */
export function weekKey(now: number): string {
  const thu = new Date(weekStart(now) + 3 * DAY);
  const y = thu.getUTCFullYear();
  const jan1 = Date.UTC(y, 0, 1);
  return `${y}-W${String(Math.floor((thu.getTime() - jan1) / DAY / 7) + 1).padStart(2, '0')}`;
}

function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Tire les défis d'une nouvelle semaine si elle a changé ; vrai si un tirage a eu lieu. */
export function syncWeekly(p: Profile, now: number): boolean {
  const key = weekKey(now);
  if (p.weekly.key === key) return false;
  const pool = WEEKLY.filter((d) => !d.when || d.when(p));
  // ordre fixé par la semaine (même tirage pour tous les joueurs au même stade), sans hasard non reproductible
  const ranked = pool.map((d) => ({ d, k: hashStr(key + '|' + d.id) })).sort((a, b) => a.k - b.k);
  const ids = ranked.slice(0, WEEKLY_COUNT).map((x) => x.d.id);
  const base: Record<string, number> = {};
  for (const id of ids) base[id] = WEEKLY.find((d) => d.id === id)!.stat(p);
  p.weekly = { key, ids, base, claimed: [] };
  return true;
}

export interface WeeklyStatus {
  def: WeeklyDef;
  cur: number;
  done: boolean;
  claimed: boolean;
}

export function weeklyStatus(p: Profile): WeeklyStatus[] {
  return p.weekly.ids
    .map((id) => WEEKLY.find((d) => d.id === id))
    .filter((d): d is WeeklyDef => !!d)
    .map((def) => {
      const cur = Math.max(0, Math.min(def.target, def.stat(p) - (p.weekly.base[def.id] ?? def.stat(p))));
      return { def, cur, done: cur >= def.target, claimed: p.weekly.claimed.includes(def.id) };
    });
}

export function claimWeekly(p: Profile, id: string): Partial<Record<CurrencyId, number>> | null {
  const st = weeklyStatus(p).find((s) => s.def.id === id);
  if (!st || !st.done || st.claimed) return null;
  p.weekly.claimed.push(id);
  for (const [k, v] of Object.entries(st.def.reward) as [CurrencyId, number][]) p.currencies[k] += v;
  return st.def.reward;
}

/** Jours entiers avant les défis suivants (au moins 1). */
export function weeklyDaysLeft(now: number): number {
  return Math.max(1, Math.ceil((weekStart(now) + 7 * DAY - now) / DAY));
}

// ---------------------------------------------------------------------------
// Succès
// ---------------------------------------------------------------------------

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  check: (p: Profile) => boolean;
  secret?: boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first', name: 'Premier butin', desc: 'Ouvrir un coffre.', check: (p) => p.stats.opened >= 1 },
  { id: 'hundred', name: 'Pilleur assidu', desc: 'Ouvrir 100 coffres.', check: (p) => p.stats.opened >= 100 },
  { id: 'thousand', name: 'Fléau des coffres', desc: 'Ouvrir 1 000 coffres.', check: (p) => p.stats.opened >= 1000 },
  { id: 'rare', name: 'Éclat d’azur', desc: 'Obtenir un objet Rare.', check: (p) => p.stats.best >= Rarity.Rare },
  { id: 'epic', name: 'Pourpre royal', desc: 'Obtenir un objet Épique.', check: (p) => p.stats.best >= Rarity.Epic },
  { id: 'legendary', name: 'Or des rois morts', desc: 'Obtenir un objet Légendaire.', check: (p) => p.stats.best >= Rarity.Legendary },
  { id: 'mythic', name: 'Témoin de la Marée Morte', desc: 'Obtenir un objet Mythique.', check: (p) => p.stats.best >= Rarity.Mythic, secret: true },
  { id: 'arsenal', name: 'Arsenal complet', desc: 'Découvrir les 12 catégories d’objets.', check: (p) => CATEGORY_ORDER.every((c) => Object.keys(p.codexBases).some((b) => b.startsWith(c === 'helmet' ? 'helm' : c))) },
  { id: 'smith', name: 'Main de forgeron', desc: 'Amener un objet à +10.', check: (p) => [...p.inventory, ...Object.values(p.equipped)].some((i) => i && i.upgrade >= 10) },
  { id: 'recycler', name: 'Rien ne se perd', desc: 'Recycler 100 objets.', check: (p) => p.stats.salvaged >= 100 },
  { id: 'slayer', name: 'Tueur de gardiens', desc: 'Vaincre un boss.', check: (p) => p.stats.bosses >= 1 },
  { id: 'abyss', name: 'Celui qui revint', desc: 'Vaincre le Golem de lave.', check: (p) => p.bossesDefeated.includes(ACTS[3].bossId), secret: true },
  { id: 'ys', name: 'Le dernier glas', desc: 'Vaincre le Roi d’Ys.', check: (p) => p.bossesDefeated.includes(ACTS[4].bossId), secret: true },
  { id: 'collector', name: 'Conservateur', desc: 'Découvrir 10 objets uniques différents.', check: (p) => Object.keys(p.codexUniques).length >= 10 },
  { id: 'allUniques', name: 'Musée des reliques', desc: `Découvrir les ${UNIQUES.length} objets uniques.`, check: (p) => Object.keys(p.codexUniques).length >= UNIQUES.length, secret: true },
  { id: 'level30', name: 'Vétéran', desc: 'Atteindre le niveau 30.', check: (p) => p.level >= 30 },
];

export function checkAchievements(p: Profile, now = Date.now()): AchievementDef[] {
  const fresh: AchievementDef[] = [];
  for (const a of ACHIEVEMENTS) {
    if (!p.achievements[a.id] && a.check(p)) {
      p.achievements[a.id] = now;
      fresh.push(a);
    }
  }
  return fresh;
}
