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
  { id: 'dungeon', name: 'Donjons', hint: 'Affrontez les gardiens de la crypte.', when: (p) => p.level >= 6, requirement: 'Niveau 6' },
  { id: 'coop', name: 'Coopération', hint: 'Explorez les donjons avec vos amis (2 à 4 joueurs).', when: (p) => p.level >= 7 || p.stats.dungeons >= 1, requirement: 'Niveau 7 ou un donjon terminé' },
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
}

const power = (p: Profile) => computeStats(p.level, p.equipped).power;
const equippedMinRarity = (p: Profile, r: Rarity) => Object.values(p.equipped).some((i) => i && i.rarity >= r);
const maxUpgrade = (p: Profile) => Math.max(0, ...[...p.inventory, ...Object.values(p.equipped)].map((i) => i?.upgrade ?? 0));
const codexCount = (p: Profile) => Object.keys(p.codexBases).length + Object.keys(p.codexUniques).length;

export const OBJECTIVES: ObjectiveDef[] = [
  { id: 'open5', title: 'Ouvrir 5 coffres', progress: (p) => [p.stats.opened, 5], reward: { gold: 30 } },
  { id: 'equipUncommon', title: 'Équiper un objet Inhabituel ou mieux', progress: (p) => [equippedMinRarity(p, Rarity.Uncommon) ? 1 : 0, 1], reward: { gold: 40 } },
  { id: 'level3', title: 'Atteindre le niveau 3', progress: (p) => [p.level, 3], reward: { iron: 10 } },
  { id: 'salvage5', title: 'Recycler 5 objets', progress: (p) => [p.stats.salvaged, 5], reward: { iron: 6, essence: 1 }, visible: (p) => !!p.unlocks.salvage },
  { id: 'open25', title: 'Ouvrir 25 coffres', progress: (p) => [p.stats.opened, 25], reward: { gold: 80, iron: 8 } },
  { id: 'upgrade3', title: 'Améliorer un objet jusqu’à +3', progress: (p) => [maxUpgrade(p), 3], reward: { iron: 15 }, visible: (p) => !!p.unlocks.forge },
  { id: 'power150', title: 'Atteindre 150 de puissance', progress: (p) => [power(p), 150], reward: { gold: 120 } },
  { id: 'reinforced5', title: 'Ouvrir 5 coffres renforcés', progress: (p) => [p.stats.openedBy.reinforced, 5], reward: { shadowKey: 1 }, visible: (p) => !!p.unlocks.chests },
  { id: 'epic1', title: 'Trouver un objet Épique', progress: (p) => [p.stats.byRarity[Rarity.Epic] + p.stats.byRarity[Rarity.Legendary] + p.stats.byRarity[Rarity.Mythic] > 0 ? 1 : 0, 1], reward: { essence: 3 } },
  { id: 'dungeon1', title: 'Terminer un donjon', progress: (p) => [p.stats.dungeons, 1], reward: { cursedSigil: 1, gold: 100 }, visible: (p) => !!p.unlocks.dungeon },
  { id: 'boss1', title: `Vaincre le gardien : ${ACTS[0].name}`, progress: (p) => [p.act >= 2 ? 1 : 0, 1], reward: { legendSeal: 1 }, visible: (p) => !!p.unlocks.dungeon },
  { id: 'open100', title: 'Ouvrir 100 coffres', progress: (p) => [p.stats.opened, 100], reward: { shadowKey: 2, essence: 4 } },
  { id: 'upgrade7', title: 'Améliorer un objet jusqu’à +7', progress: (p) => [maxUpgrade(p), 7], reward: { essence: 6 }, visible: (p) => !!p.unlocks.forge },
  { id: 'codex30', title: 'Consigner 30 entrées au codex', progress: (p) => [codexCount(p), 30], reward: { ember: 1, gold: 300 }, visible: (p) => !!p.unlocks.codex },
  { id: 'coop1', title: 'Terminer une expédition en coopération', progress: (p) => [p.stats.coopRuns, 1], reward: { shadowKey: 2 }, visible: (p) => !!p.unlocks.coop },
  { id: 'boss2', title: `Vaincre le gardien : ${ACTS[1].name}`, progress: (p) => [p.act >= 3 ? 1 : 0, 1], reward: { legendSeal: 1, ember: 2 }, visible: (p) => p.act >= 2 },
  { id: 'open300', title: 'Ouvrir 300 coffres', progress: (p) => [p.stats.opened, 300], reward: { legendSeal: 1 } },
  { id: 'boss3', title: `Vaincre le gardien : ${ACTS[2].name}`, progress: (p) => [p.act >= 4 ? 1 : 0, 1], reward: { legendSeal: 1, ember: 4 }, visible: (p) => p.act >= 3 },
  { id: 'boss4', title: `Vaincre le gardien : ${ACTS[3].name}`, progress: (p) => [p.bossesDefeated.includes(ACTS[3].bossId) ? 1 : 0, 1], reward: { legendSeal: 2, voidshard: 3 }, visible: (p) => p.act >= 4 },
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
  { id: 'mythic', name: 'Témoin du Néant', desc: 'Obtenir un objet Mythique.', check: (p) => p.stats.best >= Rarity.Mythic, secret: true },
  { id: 'arsenal', name: 'Arsenal complet', desc: 'Découvrir les 12 catégories d’objets.', check: (p) => CATEGORY_ORDER.every((c) => Object.keys(p.codexBases).some((b) => b.startsWith(c === 'helmet' ? 'helm' : c))) },
  { id: 'smith', name: 'Main de forgeron', desc: 'Amener un objet à +10.', check: (p) => [...p.inventory, ...Object.values(p.equipped)].some((i) => i && i.upgrade >= 10) },
  { id: 'recycler', name: 'Rien ne se perd', desc: 'Recycler 100 objets.', check: (p) => p.stats.salvaged >= 100 },
  { id: 'slayer', name: 'Tueur de gardiens', desc: 'Vaincre un boss.', check: (p) => p.stats.bosses >= 1 },
  { id: 'abyss', name: 'Celui qui revint', desc: 'Vaincre le seigneur de l’Abîme.', check: (p) => p.bossesDefeated.includes(ACTS[3].bossId), secret: true },
  { id: 'collector', name: 'Conservateur', desc: 'Découvrir 10 objets uniques différents.', check: (p) => Object.keys(p.codexUniques).length >= 10 },
  { id: 'allUniques', name: 'Musée des reliques', desc: `Découvrir les ${UNIQUES.length} objets uniques.`, check: (p) => Object.keys(p.codexUniques).length >= UNIQUES.length, secret: true },
  { id: 'friends', name: 'Fraternité d’armes', desc: 'Terminer une expédition en coopération.', check: (p) => p.stats.coopRuns >= 1 },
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
