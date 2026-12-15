/** Carte d'objet : nom, rareté, statistiques, pouvoir, comparaison, actions. */
import { RARITIES, UPGRADE } from '../config/gameConfig';
import { formatNumber } from '../core/math';
import type { Comparison } from '../game/EquipmentSystem';
import { sellValue } from '../game/InventorySystem';
import { effectiveAffixValue, effectiveBase, ELEMENT_NAMES, formatAffix, isTwoHanded, Item, uniqueOf } from '../loot/LootEngine';
import { CATEGORIES, SLOT_NAMES } from '../loot/itemData';
import { iconDataUrl, specForItem } from '../render/ItemIcons';
import { glyph, h } from './dom';

export interface CardAction {
  label: string;
  kind?: 'primary' | 'ghost' | 'danger';
  icon?: string;
  title?: string;
  disabled?: boolean;
  onClick: () => void;
}

export interface CardOptions {
  compare?: Comparison | null;
  actions?: CardAction[];
  icon?: boolean;
  equipped?: boolean;
  playerLevel?: number;
  duplicate?: boolean;
  /** Aperçu d'amélioration : objet au niveau suivant. */
  preview?: Item;
}

const fmt = (v: number, d = 0) => (d > 0 ? v.toFixed(d).replace('.', ',') : formatNumber(Math.round(v)));

/** Statistique de base sous forme courte (pour les aperçus « avant → après »). */
export function baseStatValue(item: Item): { label: string; value: string } | null {
  const b = effectiveBase(item);
  if (b.dmgMin !== undefined && b.dmgMax !== undefined) return { label: 'Dégâts', value: `${b.dmgMin}–${b.dmgMax}` };
  if (b.defense !== undefined) return { label: 'Défense', value: `${b.defense}` };
  return null;
}

export function baseStatLine(item: Item): HTMLElement | null {
  const b = effectiveBase(item);
  if (b.dmgMin !== undefined && b.dmgMax !== undefined) {
    return h(
      'div',
      { class: 'base-stat' },
      `${b.dmgMin}–${b.dmgMax}`,
      h('small', null, `dégâts ${ELEMENT_NAMES[b.element ?? 'physical']} · ${fmt(b.aps ?? 1, 2)} att./s${isTwoHanded(item) ? ' · deux mains' : ''}`),
    );
  }
  if (b.defense !== undefined) {
    return h('div', { class: 'base-stat' }, `${b.defense}`, h('small', null, `défense${b.block ? ` · ${b.block} % de blocage` : ''}`));
  }
  return null;
}

export function itemCard(item: Item, opts: CardOptions = {}): HTMLElement {
  const r = RARITIES[item.rarity];
  const u = uniqueOf(item);
  const card = h('div', { class: `item-card panel r${item.rarity}` });
  const tags: HTMLElement[] = [];
  if (opts.equipped) tags.push(h('span', { class: 'tag eq' }, 'Équipé'));
  if (item.isNew && !opts.equipped) tags.push(h('span', { class: 'tag new' }, 'Nouveau'));
  if (item.upgrade > 0) tags.push(h('span', { class: 'tag up' }, `+${item.upgrade}`));
  if (item.curse && !item.purified) tags.push(h('span', { class: 'tag cursed' }, 'Maudit'));
  if (u?.coveted) tags.push(h('span', { class: 'tag coveted' }, 'Très recherché'));
  if (opts.duplicate) tags.push(h('span', { class: 'tag dup' }, 'Doublon'));
  if (item.locked) tags.push(h('span', { class: 'tag lock' }, 'Verrouillé'));

  const head = h('div', { class: 'card-head' });
  if (opts.icon) {
    const img = h('img', { class: 'card-icon', src: iconDataUrl(specForItem(item), 128), alt: '' });
    head.append(h('div', { class: 'card-icon-wrap' }, img));
  }
  head.append(
    h(
      'div',
      { class: 'card-title' },
      h('div', { class: 'rarity' }, `${r.name}${u ? ' · Unique' : ''}`),
      h('div', { class: 'name' }, item.name),
      h('div', { class: 'sub' }, item.subtitle),
    ),
  );
  card.append(head);
  if (tags.length) card.append(h('div', { class: 'tags' }, tags));
  const lvlOk = opts.playerLevel === undefined || opts.playerLevel >= item.reqLevel;
  card.append(
    h(
      'div',
      { class: 'meta' },
      h('span', null, `${CATEGORIES[item.category].name} · niv. d’objet ${item.ilvl}`),
      h('span', { class: lvlOk ? '' : 'req-bad' }, `Requiert niv. ${item.reqLevel}`),
    ),
  );
  const bs = baseStatLine(item);
  if (bs) card.append(bs);
  const lines = h('div', { class: 'lines' });
  if (item.implicit) lines.append(h('div', { class: 'stat-line implicit' }, formatAffix({ key: item.implicit.key, value: effectiveAffixValue(item, item.implicit) })));
  if (item.implicit && item.affixes.length) lines.append(h('div', { class: 'sep' }));
  for (const a of item.affixes) {
    const v = effectiveAffixValue(item, a);
    let nextTxt: HTMLElement | null = null;
    if (opts.preview) {
      const pa = opts.preview.affixes.find((x) => x.key === a.key);
      if (pa) {
        const nv = effectiveAffixValue(opts.preview, pa);
        if (nv !== v) nextTxt = h('span', { class: 'cmp up' }, `→ ${formatAffix({ key: a.key, value: nv }).match(/[\d,]+/)?.[0] ?? ''}`);
      }
    }
    lines.append(h('div', { class: 'stat-line' }, h('span', null, formatAffix({ key: a.key, value: v })), nextTxt));
  }
  if (item.curse) {
    lines.append(
      h('div', { class: `stat-line curse${item.purified ? ' purified' : ''}` }, h('span', null, `${item.curse.name} : ${formatAffix(item.curse)}`), item.purified ? h('span', { class: 'cmp' }, 'purifiée') : null),
    );
  }
  card.append(lines);
  if (u) card.append(h('div', { class: 'power' }, h('b', null, u.power.name), u.power.text));
  card.append(h('div', { class: 'lore' }, `« ${item.lore} »`));

  if (opts.compare) {
    const c = opts.compare;
    const box = h('div', { class: 'compare' });
    const pd = c.powerDelta;
    box.append(
      h(
        'div',
        { class: 'power-delta' },
        h('span', null, c.current.length ? `Comparé à : ${c.current.map((i) => i.name).join(', ')}` : `Emplacement libre : ${SLOT_NAMES[c.slot]}`),
        h('b', { class: pd > 0 ? 'cmp up' : pd < 0 ? 'cmp down' : 'cmp' }, `${pd > 0 ? '▲ +' : pd < 0 ? '▼ ' : ''}${pd} puissance`),
      ),
    );
    const grid = h('div', { class: 'delta-grid' });
    for (const d of c.deltas.filter((x) => x.key !== 'power').slice(0, 6)) {
      const diff = d.after - d.before;
      const good = diff * d.better > 0;
      grid.append(
        h('span', { class: 'dl' }, d.label),
        h('span', { class: `cmp ${good ? 'up' : 'down'}` }, `${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff), d.decimals ?? 0)}${d.pct ? ' %' : ''}`),
      );
    }
    if (grid.childElementCount) box.append(grid);
    card.append(box);
  }

  const foot = h('div', { class: 'card-foot' });
  foot.append(h('span', { class: 'value' }, glyph('coins', '#f2c14e', 'ico-s'), `${formatNumber(sellValue(item))}`));
  if (item.upgrade < UPGRADE.maxLevel && item.upgrade > 0) foot.append(h('span', { class: 'faint small' }, `Amélioration +${item.upgrade}/${UPGRADE.maxLevel}`));
  card.append(foot);

  if (opts.actions?.length) {
    const act = h('div', { class: 'actions' });
    for (const a of opts.actions) {
      act.append(
        h(
          'button',
          {
            class: `btn small ${a.kind ?? ''}${a.disabled ? ' disabled' : ''}`,
            title: a.title,
            onclick: (e: Event) => {
              e.stopPropagation();
              if (!a.disabled) a.onClick();
            },
          },
          a.icon ? glyph(a.icon, a.kind === 'danger' ? '#ff8a8a' : '#f6dc98') : null,
          a.label,
        ),
      );
    }
    card.append(act);
  }
  return card;
}
