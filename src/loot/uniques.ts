/**
 * OBJETS UNIQUES — 25 reliques nommées (20 Légendaires dont 4 exclusives aux
 * boss, 5 Mythiques). Chaque unique a une identité visuelle (palette), des
 * statistiques spécifiques, un pouvoir exclusif implémenté dans le combat et
 * une description immersive.
 */
import { Rarity } from '../config/gameConfig';
import type { StatKey } from './itemData';

export interface UniquePalette {
  /** Dégradé métallique [ombre, moyen, reflet]. */
  metal: [string, string, string];
  /** Couleur de l'aura. */
  glow: string;
  /** Couleur d'accent (gemmes, liseré). */
  accent: string;
}

export type PowerId =
  | 'burnAmp'
  | 'critHaste'
  | 'execute'
  | 'pierceVolley'
  | 'fireballStrike'
  | 'bloodCrown'
  | 'mirrorParry'
  | 'ironBlood'
  | 'stunStrike'
  | 'windStep'
  | 'avarice'
  | 'brokenOath'
  | 'hollowEye'
  | 'frostHeart'
  | 'doubleStrike'
  | 'pilgrim'
  | 'wardenParry'
  | 'briarVenom'
  | 'tideAmbush'
  | 'abyssCrit'
  | 'cataclysm'
  | 'voidVeil'
  | 'deadGod'
  | 'deadStars'
  | 'chainShot'
  | 'ysBell';

export interface UniqueDef {
  id: string;
  name: string;
  baseId: string;
  rarity: Rarity.Legendary | Rarity.Mythic;
  /** Niveau d'objet minimal pour apparaître. */
  minIlvl: number;
  /** Exclusif au coffre de boss de cet acte. */
  bossAct?: number;
  /** Affixes fixes : clé + multiplicateur de puissance (1 = max standard). */
  affixes: { key: StatKey; mult: number }[];
  power: { id: PowerId; name: string; text: string };
  lore: string;
  palette: UniquePalette;
  /** Valeur des « objets très recherchés » (affichée dans le codex). */
  coveted?: boolean;
}

export const UNIQUES: readonly UniqueDef[] = [
  {
    id: 'lament', name: 'Lamentation de Barbe-Cendre', baseId: 'sword_bastard', rarity: Rarity.Legendary, minIlvl: 1,
    affixes: [{ key: 'physPct', mult: 1.1 }, { key: 'fireFlat', mult: 1.2 }, { key: 'critChance', mult: 1 }, { key: 'lifeSteal', mult: 1 }],
    power: { id: 'burnAmp', name: 'Brasier funèbre', text: 'Vos coups enflamment la cible pendant 2 tours. Les ennemis enflammés subissent +20 % de dégâts.' },
    lore: 'Barbe-Cendre pleura son navire en flammes, puis apprit à aimer l’odeur des cendres.',
    palette: { metal: ['#3a0d0d', '#b5462a', '#ffd38a'], glow: '#ff6a2a', accent: '#ffcf6a' },
  },
  {
    id: 'shadowfang', name: 'Croc du Requin noir', baseId: 'dagger_plain', rarity: Rarity.Legendary, minIlvl: 1,
    affixes: [{ key: 'critChance', mult: 1.2 }, { key: 'critDmg', mult: 1.1 }, { key: 'atkSpd', mult: 1 }, { key: 'poisonFlat', mult: 1 }],
    power: { id: 'critHaste', name: 'Frénésie nocturne', text: 'Le premier coup critique de chaque tour rend 1 point d’action.' },
    lore: 'Il n’a jamais été forgé : on l’a arraché à la mâchoire d’un requin noir.',
    palette: { metal: ['#0b0b14', '#3c3a5a', '#a9a4ff'], glow: '#6a5cff', accent: '#c7c2ff' },
  },
  {
    id: 'headsman', name: 'Hache du Bourreau', baseId: 'axe_battered', rarity: Rarity.Legendary, minIlvl: 5,
    affixes: [{ key: 'physFlat', mult: 1.15 }, { key: 'physPct', mult: 1 }, { key: 'critDmg', mult: 1.2 }, { key: 'bossDmg', mult: 0.9 }],
    power: { id: 'execute', name: 'Sentence', text: 'Inflige +100 % de dégâts aux ennemis sous 30 % de points de vie.' },
    lore: 'Douze cents têtes. Le bourreau, lui, a gardé la sienne… quelque temps.',
    palette: { metal: ['#1a1414', '#6b5a50', '#e8d5c0'], glow: '#ff3d2e', accent: '#ff8a6a' },
    coveted: true,
  },
  {
    id: 'sylvan', name: 'Murmure du Contrebandier', baseId: 'bow_hunter', rarity: Rarity.Legendary, minIlvl: 8,
    affixes: [{ key: 'atkSpd', mult: 1.1 }, { key: 'poisonFlat', mult: 1.2 }, { key: 'critChance', mult: 1 }, { key: 'physPct', mult: 0.9 }],
    power: { id: 'pierceVolley', name: 'Volée sylvestre', text: 'Toutes les 3 frappes, un tir perçant touche aussi tous les autres ennemis (70 % des dégâts).' },
    lore: 'La crosse chante encore la nuit où l’on a pillé le phare pour l’obtenir.',
    palette: { metal: ['#0e1a0c', '#4c7a2c', '#d6ff9a'], glow: '#7dff5a', accent: '#e6ffb0' },
  },
  {
    id: 'ashstaff', name: 'Bâton du Sorcier des braises', baseId: 'staff_wizard', rarity: Rarity.Legendary, minIlvl: 12,
    affixes: [{ key: 'fireFlat', mult: 1.3 }, { key: 'elePct', mult: 1.1 }, { key: 'cdr', mult: 1 }, { key: 'hpFlat', mult: 0.8 }],
    power: { id: 'fireballStrike', name: 'Cendre vive', text: 'La Tempête devient une pluie de feu : +30 % de dégâts sur tous les ennemis.' },
    lore: 'Le sorcier Aldric ne s’est jamais éteint. Il s’est seulement… déplacé.',
    palette: { metal: ['#1c0a04', '#8a3a10', '#ffb347'], glow: '#ff7a1a', accent: '#ffd28a' },
  },
  {
    id: 'hangedcrown', name: 'Couronne du Roi pendu', baseId: 'helm_barbute', rarity: Rarity.Legendary, minIlvl: 6,
    affixes: [{ key: 'hpPct', mult: 1.1 }, { key: 'critChance', mult: 1 }, { key: 'defFlat', mult: 1 }, { key: 'bossDmg', mult: 1 }],
    power: { id: 'bloodCrown', name: 'Soif royale', text: 'Gagne 3 % de vol de vie, triplé lorsque vous êtes sous 50 % de PV.' },
    lore: 'Le roi a été pendu avec sa couronne. Elle n’a jamais voulu redescendre.',
    palette: { metal: ['#1a1206', '#7a5a1c', '#ffe7a0'], glow: '#ff3a3a', accent: '#ffcf5a' },
    coveted: true,
  },
  {
    id: 'lastbastion', name: 'Targe du Dernier Bastingage', baseId: 'shield_viking', rarity: Rarity.Legendary, minIlvl: 10,
    affixes: [{ key: 'block', mult: 1.2 }, { key: 'defPct', mult: 1.1 }, { key: 'hpFlat', mult: 1 }, { key: 'thorns', mult: 1.2 }],
    power: { id: 'mirrorParry', name: 'Miroir d’acier', text: 'Chaque coup paré par la Garde déclenche une riposte (90 % de vos dégâts).' },
    lore: 'Tout un équipage est mort derrière cette targe. Elle n’a pas plié.',
    palette: { metal: ['#10141c', '#5a6a80', '#e6f0ff'], glow: '#7ab8ff', accent: '#ffffff' },
  },
  {
    id: 'bloodiron', name: 'Manteau de Sang-de-fer', baseId: 'armor_scale', rarity: Rarity.Legendary, minIlvl: 8,
    affixes: [{ key: 'hpFlat', mult: 1.2 }, { key: 'hpPct', mult: 1 }, { key: 'regen', mult: 1.2 }, { key: 'fireRes', mult: 1 }],
    power: { id: 'ironBlood', name: 'Sang-de-fer', text: 'Gagne une Défense égale à 4 % de vos PV max. Les soins reçus sont augmentés de 25 %.' },
    lore: 'Le cuir a été trempé dans le sang d’un serpent de mer mourant. Il en a gardé l’appétit.',
    palette: { metal: ['#1a0606', '#6a1a1a', '#ff9a8a'], glow: '#ff2a2a', accent: '#ffb0a0' },
  },
  {
    id: 'titangrip', name: 'Poignes du Kraken', baseId: 'gloves_gauntlet', rarity: Rarity.Legendary, minIlvl: 14,
    affixes: [{ key: 'physFlat', mult: 1.2 }, { key: 'atkSpd', mult: 1 }, { key: 'critChance', mult: 1 }, { key: 'defFlat', mult: 1 }],
    power: { id: 'stunStrike', name: 'Poigne écrasante', text: 'Briser étourdit toujours la cible : elle perd sa prochaine action.' },
    lore: 'Un kraken les arracha à un capitaine pour broyer des navires. Vous, vous broierez des crânes.',
    palette: { metal: ['#14100a', '#6a5a3a', '#f0dcb0'], glow: '#ffbf4a', accent: '#ffe6a0' },
  },
  {
    id: 'palewind', name: 'Bottes du Vent pâle', baseId: 'boots_boots', rarity: Rarity.Legendary, minIlvl: 4,
    affixes: [{ key: 'moveSpd', mult: 1.3 }, { key: 'hpFlat', mult: 1 }, { key: 'poisonRes', mult: 1 }, { key: 'defFlat', mult: 0.9 }],
    power: { id: 'windStep', name: 'Pas du vent', text: 'Votre première Garde de chaque tour ne coûte aucun point d’action.' },
    lore: 'Celui qui les chausse ne laisse aucune trace, pas même dans la mémoire des morts.',
    palette: { metal: ['#0c1418', '#5a8090', '#e6fbff'], glow: '#9af0ff', accent: '#ffffff' },
  },
  {
    id: 'misers', name: 'Bague de l’Avare', baseId: 'ring_band', rarity: Rarity.Legendary, minIlvl: 1,
    affixes: [{ key: 'goldFind', mult: 2.0 }, { key: 'critChance', mult: 1 }, { key: 'fireRes', mult: 1 }],
    power: { id: 'avarice', name: 'Avarice', text: '+60 % d’or trouvé, mais −10 % de points de vie maximum.' },
    lore: 'L’avare est mort de faim sur son trésor. La bague, elle, n’a jamais été rassasiée.',
    palette: { metal: ['#1a1404', '#a07a1a', '#fff0a0'], glow: '#ffd84a', accent: '#fff6c0' },
    coveted: true,
  },
  {
    id: 'brokenoath', name: 'Sceau du Serment brisé', baseId: 'ring_set', rarity: Rarity.Legendary, minIlvl: 10,
    affixes: [{ key: 'physFlat', mult: 1.1 }, { key: 'critDmg', mult: 1.2 }, { key: 'lifeSteal', mult: 1 }],
    power: { id: 'brokenOath', name: 'Parjure', text: '+25 % de dégâts infligés, mais +15 % de dégâts subis.' },
    lore: 'Un corsaire jura de ne jamais trahir. Le sceau se souvient de la nuit où il a menti.',
    palette: { metal: ['#140808', '#5a2020', '#ff8080'], glow: '#ff3a5a', accent: '#ffb0c0' },
  },
  {
    id: 'hollowEye', name: 'Talisman de l’Œil creux', baseId: 'amulet_pendant', rarity: Rarity.Legendary, minIlvl: 12,
    affixes: [{ key: 'critDmg', mult: 1.2 }, { key: 'physPct', mult: 1 }, { key: 'hpPct', mult: 1 }],
    power: { id: 'hollowEye', name: 'Regard vide', text: 'La première attaque contre chaque ennemi est toujours un coup critique.' },
    lore: 'Il n’y a rien derrière la gemme. Et pourtant, quelque chose vous regarde.',
    palette: { metal: ['#0a0a10', '#3a3a50', '#c0c0ff'], glow: '#b0b0ff', accent: '#ffffff' },
  },
  {
    id: 'frostheart', name: 'Cœur de la Marée', baseId: 'amulet_necklace', rarity: Rarity.Legendary, minIlvl: 16,
    affixes: [{ key: 'frostFlat', mult: 1.3 }, { key: 'elePct', mult: 1 }, { key: 'hpFlat', mult: 1 }, { key: 'poisonRes', mult: 1 }],
    power: { id: 'frostHeart', name: 'Cœur gelé', text: 'Vos coups ont 20 % de chances de geler la cible : elle perd sa prochaine action.' },
    lore: 'Le cœur d’une reine des sirènes, qui battait encore quand on l’a serti.',
    palette: { metal: ['#081420', '#3a7aa0', '#e0f6ff'], glow: '#6ad8ff', accent: '#ffffff' },
  },
  {
    id: 'thousandrains', name: 'Sabre des Mille Pluies', baseId: 'sword_sabre', rarity: Rarity.Legendary, minIlvl: 20,
    affixes: [{ key: 'atkSpd', mult: 1.2 }, { key: 'physFlat', mult: 1.1 }, { key: 'critChance', mult: 1.1 }],
    power: { id: 'doubleStrike', name: 'Averse d’acier', text: 'Vos frappes touchent deux fois : la seconde à 60 % de puissance.' },
    lore: 'Le maître d’armes disait que la pluie ne frappe jamais une seule fois.',
    palette: { metal: ['#0a1018', '#5a7a9a', '#dff0ff'], glow: '#8ac8ff', accent: '#e6f4ff' },
    coveted: true,
  },
  {
    id: 'pilgrim', name: 'Talisman du Pèlerin', baseId: 'amulet_key', rarity: Rarity.Legendary, minIlvl: 4,
    affixes: [{ key: 'hpPct', mult: 1.1 }, { key: 'regen', mult: 1.2 }, { key: 'poisonRes', mult: 1.2 }, { key: 'cdr', mult: 1 }],
    power: { id: 'pilgrim', name: 'Dernière étape', text: 'Les potions soignent 50 % de plus, purgent le poison et vous avez une charge supplémentaire.' },
    lore: 'Le pèlerin n’est jamais arrivé. Mais il n’a jamais cessé de marcher.',
    palette: { metal: ['#141008', '#7a6a3a', '#fff4c8'], glow: '#ffe68a', accent: '#ffffff' },
  },
  // --- Exclusifs de boss ---
  {
    id: 'wardenKnuckle', name: 'Phalange du Roi squelette', baseId: 'gloves_leather', rarity: Rarity.Legendary, minIlvl: 1, bossAct: 1,
    affixes: [{ key: 'defFlat', mult: 1.2 }, { key: 'hpFlat', mult: 1.1 }, { key: 'physFlat', mult: 1 }, { key: 'atkSpd', mult: 1 }],
    power: { id: 'wardenParry', name: 'Garde éternelle', text: 'Chaque coup paré par la Garde restaure 8 % de vos PV max.' },
    lore: 'Le Roi squelette a régné cent ans sur le cimetière du port. Ses phalanges s’en souviennent.',
    palette: { metal: ['#10120e', '#5a6450', '#d8e8c0'], glow: '#a0ffd0', accent: '#e0fff0' },
  },
  {
    id: 'briarSap', name: 'Sève de la Reine de la mangrove', baseId: 'amulet_necklace', rarity: Rarity.Legendary, minIlvl: 10, bossAct: 2,
    affixes: [{ key: 'poisonFlat', mult: 1.3 }, { key: 'poisonRes', mult: 1.2 }, { key: 'hpPct', mult: 1 }, { key: 'elePct', mult: 1 }],
    power: { id: 'briarVenom', name: 'Venin des ronces', text: 'Vos coups empoisonnent : 25 % des dégâts par tour pendant 2 tours, cumulable.' },
    lore: 'Une goutte de sève verte, qui ronge lentement le verre qui la contient.',
    palette: { metal: ['#081408', '#2a6a2a', '#b0ff8a'], glow: '#6aff3a', accent: '#d8ffb0' },
  },
  {
    id: 'tideHelm', name: 'Masque du Docteur Corbeau', baseId: 'helm_horned', rarity: Rarity.Legendary, minIlvl: 24, bossAct: 3,
    affixes: [{ key: 'fireRes', mult: 1.3 }, { key: 'hpFlat', mult: 1.1 }, { key: 'defPct', mult: 1 }, { key: 'critChance', mult: 1 }],
    power: { id: 'tideAmbush', name: 'Ressac', text: 'Après un coup paré par la Garde, votre prochaine frappe inflige +200 % de dégâts.' },
    lore: 'Le Docteur Corbeau le portait pour soigner les pendus. Il sent encore le marais.',
    palette: { metal: ['#061018', '#1a4a5a', '#8af0ff'], glow: '#3ad0ff', accent: '#c0f8ff' },
    coveted: true,
  },
  {
    id: 'abyssRing', name: 'Éclat du Golem de lave', baseId: 'ring_set', rarity: Rarity.Legendary, minIlvl: 40, bossAct: 4,
    affixes: [{ key: 'critChance', mult: 1.2 }, { key: 'critDmg', mult: 1.2 }, { key: 'voidRes', mult: 1.2 }, { key: 'atkSpd', mult: 1 }],
    power: { id: 'abyssCrit', name: 'Fissure', text: 'Vos critiques rongent la cible : 30 % de leurs dégâts en ombre à chaque tour, pendant 2 tours.' },
    lore: 'Un éclat de l’œil du Golem de lave. Il rougeoie parfois.',
    palette: { metal: ['#140604', '#6a1a0a', '#ffb070'], glow: '#ff5a1a', accent: '#ffd08a' },
    coveted: true,
  },
  {
    id: 'ysCrown', name: 'Targe-cloche d’Ys', baseId: 'shield_pavise', rarity: Rarity.Legendary, minIlvl: 58, bossAct: 5,
    affixes: [{ key: 'voidRes', mult: 1.3 }, { key: 'hpPct', mult: 1.1 }, { key: 'defPct', mult: 1.1 }, { key: 'bossDmg', mult: 1 }],
    power: { id: 'ysBell', name: 'Glas d’Ys', text: 'Chaque coup paré par la Garde fait sonner la cloche : 40 % de vos dégâts à tous les ennemis.' },
    lore: 'La cloche de la cathédrale d’Ys, fondue en bouclier. Sous l’eau, on l’entend encore.',
    palette: { metal: ['#061418', '#1f5a66', '#b8f4ff'], glow: '#6fe8ff', accent: '#e0fbff' },
    coveted: true,
  },
  // --- MYTHIQUES ---
  {
    id: 'endofages', name: 'Fin des Âges', baseId: 'sword_rune', rarity: Rarity.Mythic, minIlvl: 1,
    affixes: [{ key: 'physFlat', mult: 1.3 }, { key: 'physPct', mult: 1.3 }, { key: 'critChance', mult: 1.2 }, { key: 'critDmg', mult: 1.2 }, { key: 'atkSpd', mult: 1.1 }, { key: 'bossDmg', mult: 1.2 }],
    power: { id: 'cataclysm', name: 'Cataclysme', text: 'La Tempête devient un cataclysme : +50 % de dégâts, et elle se recharge un tour plus tôt.' },
    lore: 'Les prophètes l’ont décrite. Aucun n’a survécu à la voir.',
    palette: { metal: ['#100006', '#7a0a2a', '#ffd0dc'], glow: '#ff2d55', accent: '#fff0a0' },
    coveted: true,
  },
  {
    id: 'voidveil', name: 'Voile de la Marée Morte', baseId: 'armor_lamellar', rarity: Rarity.Mythic, minIlvl: 1,
    affixes: [{ key: 'hpPct', mult: 1.3 }, { key: 'hpFlat', mult: 1.2 }, { key: 'defPct', mult: 1.2 }, { key: 'voidRes', mult: 1.3 }, { key: 'fireRes', mult: 1.2 }, { key: 'regen', mult: 1.2 }],
    power: { id: 'voidVeil', name: 'Douleur différée', text: '25 % des dégâts subis sont différés sur 2 tours. Immunité totale au poison.' },
    lore: 'Tissé avec le vide entre deux étoiles mourantes. Il ne pèse rien, et pourtant tout.',
    palette: { metal: ['#05000a', '#2a0a4a', '#ff7ab0'], glow: '#ff2d8a', accent: '#c0a0ff' },
    coveted: true,
  },
  {
    id: 'deadgodeye', name: 'Œil du Dieu mort', baseId: 'amulet_pendant', rarity: Rarity.Mythic, minIlvl: 1,
    affixes: [{ key: 'critChance', mult: 1.3 }, { key: 'critDmg', mult: 1.4 }, { key: 'elePct', mult: 1.2 }, { key: 'physPct', mult: 1.2 }, { key: 'lifeSteal', mult: 1.2 }],
    power: { id: 'deadGod', name: 'Regard divin', text: '+60 % de dégâts critiques. Vos critiques infligent en plus 2 % des PV max de la cible (0,5 % sur les boss).' },
    lore: 'Un dieu est mort en regardant le monde. Son œil n’a pas encore compris.',
    palette: { metal: ['#0a0400', '#6a2a0a', '#fff0c0'], glow: '#ff4a2a', accent: '#ffffff' },
    coveted: true,
  },
  {
    id: 'deadstars', name: 'Couronne des Étoiles éteintes', baseId: 'helm_crested', rarity: Rarity.Mythic, minIlvl: 1,
    affixes: [{ key: 'fireRes', mult: 1.3 }, { key: 'poisonRes', mult: 1.3 }, { key: 'voidRes', mult: 1.3 }, { key: 'elePct', mult: 1.4 }, { key: 'hpPct', mult: 1.2 }, { key: 'cdr', mult: 1.2 }],
    power: { id: 'deadStars', name: 'Firmament éteint', text: '+40 % à toutes les résistances et +60 % de dégâts élémentaires.' },
    lore: 'Chaque pointe fut une étoile. Le ciel est plus sombre depuis.',
    palette: { metal: ['#020210', '#1a1a5a', '#e0e8ff'], glow: '#ff3a6a', accent: '#a0c0ff' },
  },
  {
    id: 'twilightbow', name: 'Espingole du Crépuscule infini', baseId: 'bow_barbed', rarity: Rarity.Mythic, minIlvl: 1,
    affixes: [{ key: 'atkSpd', mult: 1.3 }, { key: 'critChance', mult: 1.2 }, { key: 'physPct', mult: 1.2 }, { key: 'poisonFlat', mult: 1.2 }, { key: 'frostFlat', mult: 1.2 }, { key: 'critDmg', mult: 1.2 }],
    power: { id: 'chainShot', name: 'Crépuscule', text: 'Vos frappes ricochent sur 2 autres ennemis (50 % des dégâts).' },
    lore: 'Tendu entre le dernier rayon du jour et le premier de la nuit.',
    palette: { metal: ['#0a0408', '#5a1a3a', '#ffc0e0'], glow: '#ff3a8a', accent: '#ffd0a0' },
  },
];

export const UNIQUES_BY_ID: Record<string, UniqueDef> = Object.fromEntries(UNIQUES.map((u) => [u.id, u]));
