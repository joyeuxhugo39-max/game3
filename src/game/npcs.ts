/**
 * PNJ qui parlent (lot 5.1). Apparences et premières répliques reprises de Marée Morte (`shared/data/npcs.js`,
 * même auteur, D17) ; les répliques liées au jeu (coffres, forge, donjons) sont écrites pour lui.
 * Choix des répliques : pur et déterministe (profil + compteur), testé.
 */
import type { CharLook } from '../render/mm/client/render/sprites-chars.js';
import type { Profile } from './state';

export type NpcId = 'bartholome' | 'isa';

export interface NpcDef {
  id: NpcId;
  name: string;
  title: string;
  look: CharLook;
  /** Répliques d'accueil de Marée Morte. */
  greet: string[];
}

export const NPCS: Record<NpcId, NpcDef> = {
  bartholome: {
    id: 'bartholome',
    name: 'Bartholomé',
    title: 'Tavernier de La Sirène Borgne',
    look: { skin: 0, hair: 1, hairStyle: 'chauve', beard: 2, top: 'tablier', topCol: 'white', pants: 'brown', boots: 'brown' },
    greet: [
      'Bienvenue à La Sirène Borgne ! On y boit, on y chante, on y oublie.',
      'Un p’tit verre pour la route, matelot ?',
      'Le rhum guérit tout. Sauf la mort. Enfin… ça dépend.',
      'Pourquoi « Sirène Borgne » ? Ma défunte femme avait un œil de verre et chantait faux. Paix à son âme.',
    ],
  },
  isa: {
    id: 'isa',
    name: 'Isa Main-de-Fer',
    title: 'Forgeronne',
    look: { skin: 1, hair: 0, hairStyle: 'queue', top: 'gilet', topCol: 'brown', pants: 'brown', boots: 'brown', hat: 'bandana', hatCol: 'red' },
    greet: ['Le métal ne ment jamais. Les hommes, si.', 'Approche, approche ! L’acier est encore chaud.', 'Un sabre émoussé, c’est un pirate mort.'],
  },
};

/** Ce dont parle Bartholomé, du plus pressant au plus anodin. */
export function bartholomeLines(p: Profile): string[] {
  const out: string[] = [];
  if (p.bossChests.length) out.push('Un coffre de capitaine t’attend sur le socle. Ne le laisse pas prendre la poussière.');
  if (!p.unlocks.dungeon) out.push('Les morts du cimetière gardent des coffres. Prends un peu de bouteille avant d’aller les leur voler.');
  else if (!p.bossesDefeated.length) out.push('Le Roi squelette garde le cimetière. Garde contre ses tailles dorées, et brise son Couperet rouge avant qu’il tombe.');
  if (p.act === 4 && !p.bossesDefeated.includes('velzhar')) out.push('Le Volcan, c’est le feu partout : cendres, coulées, et le Golem de lave au bout. Monte ta résistance au feu, et frappe-le au givre.');
  if (p.act >= 5 && !p.bossesDefeated.includes('ysking')) out.push('Ys la Noyée… Sous la mer, les cloches sonnent encore. Monte ta résistance aux malédictions, garde contre le Grand glas, et ne soutiens pas le regard du Roi.');
  if (p.bossesDefeated.includes('ysking')) out.push('Tu as fait taire les cloches d’Ys. Personne ici n’y croyait, moi le premier. Les profondeurs sans fin t’attendent, si l’or te manque encore.');
  if (p.keyShards > 0) out.push(`Tu as ${p.keyShards} fragment${p.keyShards > 1 ? 's' : ''} de clé. Trois, et tu as une Clé rouillée. Les élites en portent souvent.`);
  if (p.unlocks.dungeon) out.push('Les défis de la semaine sont cloués près du tonneau. S’ils filent, tant pis : d’autres arrivent chaque lundi.');
  if (p.unlocks.dungeon) out.push('Ton coffre d’expédition grossit à chaque salle. Mais si tu tombes, la mer le garde. Sache rentrer.');
  const best = Math.max(0, ...Object.values(p.endlessBest));
  if (p.bossesDefeated.length) out.push(best ? `Les profondeurs sans fin… Ton record : ${best} étage${best > 1 ? 's' : ''}. Le mien : zéro, et je m’en porte bien.` : 'Sous les tombes, ça descend sans fin, paraît-il. Les plus fous y vont chercher des coffres de capitaine.');
  out.push('On raconte qu’une mimique dort parfois dans les salles du donjon. Un coffre qui mord. Méfie-toi des coffres trop polis.');
  return out.concat(NPCS.bartholome.greet);
}

export type ForgeTopic = 'upgrade' | 'gems' | 'transmute' | 'sealed';

/** Ce que dit Isa selon l'onglet de la forge. */
export function isaLines(topic: ForgeTopic): string[] {
  const t: Record<ForgeTopic, string[]> = {
    upgrade: [
      'Les chances sont écrites sous l’objet. Je ne triche jamais avec l’acier.',
      'Plus tu montes, plus le métal résiste. Mais un bon +10, ça se voit de loin.',
    ],
    gems: ['Une gemme bien sertie vaut une lame neuve. Et je la retire si tu changes d’avis, contre un peu d’or.'],
    transmute: ['Trois objets de même rareté, un seul en sort, dans la catégorie que tu choisis. Le reste part en fumée.'],
    sealed: [
      'Un sceau ? Pose-le sur l’enclume. Ce qu’il cache est déjà là : je ne fais que l’ouvrir.',
      'Les objets scellés ont déjà leurs pouvoirs. Le sceau les cache, il ne les change pas.',
    ],
  };
  return t[topic].concat(NPCS.isa.greet);
}

/** Réplique d'Isa quand un sceau saute, selon la rareté révélée. */
export function isaReveal(rarity: number): string {
  if (rarity >= 5) return 'Par la Flamme… Je n’ai jamais vu un métal pareil. Garde-le loin de la mer.';
  if (rarity >= 4) return 'Ça, c’est du travail de maître. Un comme ça par marée, et encore.';
  return 'Voilà ce qu’il cachait. Pas mal du tout.';
}

/** Réplique n° `n` d'une liste (tourne en boucle). */
export function lineAt(lines: readonly string[], n: number): string {
  return lines.length ? lines[((n % lines.length) + lines.length) % lines.length] : '';
}
