/**
 * Bulles de dialogue des PNJ (lot 5.1) : portrait en pixels de Marée Morte (`portraitOf(humanSheet(look))`),
 * nom, titre et réplique sur parchemin.
 */
import { NPCS, type NpcId } from '../game/npcs';
import { humanSheet, portraitOf } from '../render/mm/client/render/sprites-chars.js';
import { h } from './dom';

const portraitCache = new Map<NpcId, string>();

/** Portrait du PNJ en image (URL de données), mis en cache. */
export function npcPortraitUrl(id: NpcId): string {
  let u = portraitCache.get(id);
  if (!u) {
    u = portraitOf(humanSheet(NPCS[id].look)).toDataURL();
    portraitCache.set(id, u);
  }
  return u;
}

/** Bloc « portrait + réplique » (placé dans un panneau). */
export function npcSays(id: NpcId, text: string, extraClass = ''): HTMLElement {
  const d = NPCS[id];
  return h(
    'div',
    { class: `npc-says ${extraClass}`.trim() },
    h('img', { class: 'npc-face', src: npcPortraitUrl(id), alt: '', width: 60, height: 66 }),
    h('div', { class: 'npc-bub' }, h('div', { class: 'npc-name' }, d.name, h('span', null, d.title)), h('div', { class: 'npc-line' }, text)),
  );
}
