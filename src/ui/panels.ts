/** Panneaux modaux : inventaire, personnage, forge, codex, exploits, taux, options. */
import { APPEARANCE_CHOICES, SET_PIECES_TOTAL, setCollection } from '../game/collection';
import { SET_CHANCE, SETS, setCounts } from '../loot/sets';
import { CREDITS } from '../config/credits';
import { ACT_ROSTER, AFFINITY, ELEMENT_LABEL, ENEMIES } from '../combat/content';
import { bossOf } from '../combat/DungeonRun';
import { audio } from '../audio/AudioManager';
import { ACTS, CHEST_ORDER, CHESTS, CurrencyId, CURRENCIES, PITY, RARITIES, Rarity, UPGRADE } from '../config/gameConfig';
import { formatNumber } from '../core/math';
import { chestUnlocked, chestWeights } from '../game/ChestSystem';
import { compare, statsOf } from '../game/EquipmentSystem';
import { duplicateIds, expansionCost, filterItems, salvageYield, sellValue, SortMode, sortItems } from '../game/InventorySystem';
import { ACHIEVEMENTS } from '../game/ProgressionSystem';
import { defenseReduction, STAT_CAPS } from '../game/stats';
import { canUpgrade, failurePenalty, purifyCost, upgradeChance, upgradeCost } from '../game/UpgradeSystem';
import { canTransmuteItem, FREE_IDENTIFY, identifyCost, transmuteCost } from '../game/CraftSystem';
import { GEM_CUT_COST, GEM_ORDER, GEM_UNSOCKET_GOLD, GEMS, socketCount } from '../loot/gems';
import { buildRarityTable, chanceAtLeastOne, formatPercent } from '../loot/RaritySystem';
import { Item, uniqueOf } from '../loot/LootEngine';
import { BASES_BY_ID, CATEGORIES, CATEGORY_ORDER, Category, ITEM_BASES, Slot, SLOT_NAMES } from '../loot/itemData';
import { UNIQUES } from '../loot/uniques';
import { iconDataUrl, specForItem } from '../render/ItemIcons';
import { heroCanvas } from '../render/pixel/HeroFigure';
import { animate, costRow, EASE, glyph, h } from './dom';
import { isaLines, isaReveal, lineAt, type ForgeTopic } from '../game/npcs';
import { npcSays } from './npcTalk';
import { baseStatValue, CardAction, itemCard } from './ItemCard';
import type { UI } from './UI';

// ---------------------------------------------------------------------------
// Tuile d'objet
// ---------------------------------------------------------------------------

function tile(item: Item, opts: { selected?: boolean; better?: boolean; dup?: boolean; onClick: () => void }): HTMLElement {
  const t = h(
    'button',
    { class: `tile r${item.rarity}${opts.selected ? ' sel' : ''}${item.isNew ? ' new' : ''}`, title: item.name, onclick: opts.onClick },
    h('img', { src: iconDataUrl(specForItem(item), 96), alt: '' }),
    h('span', { class: 't-lvl' }, String(item.ilvl)),
  );
  if (item.upgrade > 0) t.append(h('span', { class: 't-up' }, `+${item.upgrade}`));
  if (item.locked) t.append(glyph('padlock', '#f6dc98', 't-lock'));
  if (opts.better) t.append(h('span', { class: 't-better', title: 'Améliore votre puissance' }, '▲'));
  if (opts.dup) t.append(h('span', { class: 't-dup', title: 'Doublon' }, '≡'));
  if (item.curse && !item.purified) t.classList.add('cursed');
  return t;
}

// ---------------------------------------------------------------------------
// INVENTAIRE
// ---------------------------------------------------------------------------

const invState: { filter: 'all' | 'weapons' | 'armor' | 'jewels'; sort: SortMode; sel: string | null; sellArmed: number } = { filter: 'all', sort: 'rarity', sel: null, sellArmed: 0 };

/** Bouton « Identifier » d'un objet scellé (carte du sac, révélation, forge). */
export function identifyAction(ui: UI, item: Item, after?: () => void): CardAction {
  const cost = identifyCost(item, ui.game.profile.stats.identified);
  const can = ui.game.profile.currencies.gold >= cost;
  return {
    label: cost ? `Identifier ${cost}` : 'Identifier (offert)',
    kind: can ? 'primary' : 'ghost',
    icon: 'magnifying-glass',
    // jamais grisé : un clic sans assez de doublons affiche ce qui manque
    title: can ? 'Briser le sceau et révéler les propriétés' : `Il faut ${cost} doublons`,
    onClick: () => {
      if (!ui.game.identify(item.id).ok) return void audio.uiError();
      audio.identify(item.rarity);
      ui.toast('Sceau brisé', 'good', item.name);
      after?.();
    },
  };
}

export function itemActions(ui: UI, item: Item, where: 'inventory' | 'equipped', slot?: Slot): CardAction[] {
  const g = ui.game;
  const p = g.profile;
  const acts: CardAction[] = [];
  if (where === 'inventory') {
    const cmp = compare(p, item);
    if (item.sealed) acts.push(identifyAction(ui, item));
    else acts.push({ label: cmp.powerDelta > 0 ? 'Équiper ▲' : 'Équiper', kind: cmp.powerDelta > 0 ? 'primary' : undefined, icon: 'mailed-fist', disabled: p.level < item.reqLevel, title: p.level < item.reqLevel ? `Niveau ${item.reqLevel} requis` : '', onClick: () => g.equip(item.id).ok && audio.anvil(0.6) });
    acts.push({ label: item.locked ? 'Déverrouiller' : 'Verrouiller', kind: 'ghost', icon: 'padlock', onClick: () => (g.toggleLock(item.id), audio.uiClick()) });
    if (p.unlocks.salvage) {
      const y = salvageYield(item);
      acts.push({ label: 'Recycler', kind: 'ghost', icon: 'anvil', disabled: item.locked, title: Object.entries(y).map(([k, v]) => `${v} ${CURRENCIES[k as CurrencyId].name}`).join(', '), onClick: () => g.salvage(item.id).ok && audio.salvage() });
    }
    acts.push({ label: `Vendre ${sellValue(item)}`, kind: 'danger', icon: 'coins', disabled: item.locked, onClick: () => g.sell(item.id) });
  } else if (slot) {
    acts.push({ label: 'Retirer', kind: 'ghost', icon: 'swap-bag', onClick: () => (g.unequip(slot), audio.uiClick()) });
    acts.push({ label: item.locked ? 'Déverrouiller' : 'Verrouiller', kind: 'ghost', icon: 'padlock', onClick: () => g.toggleLock(item.id) });
  }
  if (p.unlocks.forge) acts.push({ label: 'Forge', kind: 'ghost', icon: 'hammer-drop', onClick: () => ((forgeState.sel = item.id), ui.openPanel('forge')) });
  return acts;
}

export function renderInventory(body: HTMLElement, ui: UI): void {
  const g = ui.game;
  const p = g.profile;
  const dups = duplicateIds(p);
  const layout = h('div', { class: 'inv-layout' });
  const left = h('div', { class: 'inv-left' });
  const tabs = h('div', { class: 'tabs' });
  const tabDefs: [typeof invState.filter, string][] = [
    ['all', 'Tout'],
    ['weapons', 'Armes'],
    ['armor', 'Armures'],
    ['jewels', 'Bijoux'],
  ];
  for (const [id, label] of tabDefs) {
    tabs.append(h('button', { class: `tab${invState.filter === id ? ' on' : ''}`, onclick: () => ((invState.filter = id), ui.refresh()) }, label));
  }
  const sortSel = h('select', { class: 'sel', 'aria-label': 'Trier', onchange: (e: Event) => ((invState.sort = (e.target as HTMLSelectElement).value as SortMode), ui.refresh()) }) as HTMLSelectElement;
  for (const [v, l] of [
    ['rarity', 'Rareté'],
    ['ilvl', 'Niveau'],
    ['recent', 'Récents'],
    ['category', 'Catégorie'],
    ['value', 'Valeur'],
  ]) sortSel.append(h('option', { value: v, selected: invState.sort === v }, `Trier : ${l}`));
  const cap = h('span', { class: `cap${p.inventory.length >= p.invSlots ? ' full' : ''}` }, `${p.inventory.length} / ${p.invSlots}`);
  left.append(h('div', { class: 'inv-toolbar' }, tabs, h('div', { class: 'spacer' }), sortSel, cap));

  const items = sortItems(filterItems(p.inventory, invState.filter), invState.sort);
  if (invState.sel && !p.inventory.some((i) => i.id === invState.sel)) invState.sel = null;
  if (!invState.sel && items.length) invState.sel = items[0].id;
  const grid = h('div', { class: 'inv-grid panel-scroll' });
  for (const it of items) {
    const better = !it.sealed && p.level >= it.reqLevel && compare(p, it).powerDelta > 0;
    grid.append(
      tile(it, {
        selected: it.id === invState.sel,
        better,
        dup: dups.has(it.id),
        onClick: () => {
          invState.sel = it.id;
          audio.uiClick();
          ui.refresh();
        },
      }),
    );
  }
  const emptyCount = invState.filter === 'all' ? Math.max(0, p.invSlots - p.inventory.length) : 0;
  for (let i = 0; i < emptyCount; i++) grid.append(h('div', { class: 'tile empty' }));
  if (!items.length && invState.filter !== 'all') grid.append(h('div', { class: 'faint small empty-msg' }, 'Aucun objet dans cette catégorie.'));
  left.append(grid);

  const bulk = h('div', { class: 'inv-actions' });
  if (p.unlocks.salvage) {
    const cnt = (r: Rarity) => p.inventory.filter((i) => !i.locked && i.rarity <= r).length;
    for (const r of [Rarity.Common, Rarity.Uncommon]) {
      const n = cnt(r);
      bulk.append(
        h(
          'button',
          {
            class: `btn small ghost${n ? '' : ' disabled'}`,
            onclick: () => {
              const res = g.bulkSalvage(r);
              if (res.count) {
                audio.salvage();
                ui.toast(`${res.count} objet(s) recyclé(s)`, 'good', Object.entries(res.yield).map(([k, v]) => `+${v} ${CURRENCIES[k as CurrencyId].name}`).join(' · '));
              }
            },
          },
          glyph('anvil', '#f6dc98'),
          `Recycler ${r === Rarity.Common ? 'Communs' : 'Communs + Inhabituels'} (${n})`,
        ),
      );
    }
    const dn = [...dups].filter((id) => p.inventory.find((i) => i.id === id && !i.locked)).length;
    if (dn) {
      bulk.append(
        h(
          'button',
          {
            class: 'btn small ghost',
            title: 'Exemplaires supplémentaires d’objets uniques et objets strictement surpassés par un autre de même base',
            onclick: () => {
              const res = g.bulkSalvage(Rarity.Mythic, dups);
              if (res.count) (audio.salvage(), ui.toast(`${res.count} objet(s) en double recyclé(s)`, 'good'));
            },
          },
          `Recycler les objets en double (${dn})`,
        ),
      );
    }
  }
  // Tout vendre (sauf verrouillés ; l'équipement n'est pas dans le sac) — deux clics pour confirmer.
  const sellable = p.inventory.filter((i) => !i.locked);
  if (sellable.length) {
    const total = sellable.reduce((t, i) => t + sellValue(i), 0);
    const armed = Date.now() - invState.sellArmed < 4000;
    bulk.append(
      h(
        'button',
        {
          class: `btn small ${armed ? 'danger sell-armed' : 'ghost'}`,
          title: 'Vend tous les objets du sac sauf les objets verrouillés. L’équipement porté n’est pas touché.',
          onclick: () => {
            if (!armed) {
              invState.sellArmed = Date.now();
              audio.uiClick();
              ui.refresh();
              return;
            }
            invState.sellArmed = 0;
            const r = g.bulkSell();
            if (r.count) (audio.coins(8), ui.toast(`${r.count} objet(s) vendu(s)`, 'good', `+${formatNumber(r.gold)} doublons`));
          },
        },
        glyph('coins', armed ? '#fff3d0' : '#f6dc98'),
        armed ? `Confirmer : vendre ${sellable.length} objets pour ${formatNumber(total)} ?` : `Tout vendre (${sellable.length}) · ${formatNumber(total)}`,
      ),
    );
  }
  const ec = expansionCost(p);
  if (ec !== null) {
    bulk.append(h('button', { class: `btn small ghost${p.currencies.gold >= ec ? '' : ' disabled'}`, title: '+12 emplacements', onclick: () => g.expandInventory().ok && audio.unlock2() }, `Agrandir le sac `, costRow({ gold: ec }, p.currencies)));
  }
  left.append(bulk);

  const right = h('div', { class: 'inv-right' });
  const sel = p.inventory.find((i) => i.id === invState.sel);
  if (sel) {
    if (sel.isNew) g.markSeen(sel.id);
    right.append(itemCard(sel, { compare: compare(p, sel), actions: itemActions(ui, sel, 'inventory'), icon: true, playerLevel: p.level, duplicate: dups.has(sel.id) }));
  } else right.append(h('div', { class: 'placeholder faint' }, 'Votre sac est vide. Ouvrez des coffres !'));
  layout.append(left, right);
  body.append(layout);
}

// ---------------------------------------------------------------------------
// PERSONNAGE
// ---------------------------------------------------------------------------

const charState: { sel: Slot | 'look' | null } = { sel: 'weapon' };
const SLOT_ICON: Record<Slot, string> = {
  weapon: 'broadsword',
  offhand: 'checked-shield',
  helmet: 'barbute',
  armor: 'breastplate',
  gloves: 'gauntlet',
  boots: 'boots',
  ring1: 'ring',
  ring2: 'ring',
  amulet: 'gem-pendant',
};

export function renderCharacter(body: HTMLElement, ui: UI): void {
  const g = ui.game;
  const p = g.profile;
  const s = statsOf(p);
  const layout = h('div', { class: 'char-layout' });
  const doll = h('div', { class: 'doll' });
  for (const slot of Object.keys(SLOT_NAMES) as Slot[]) {
    const it = p.equipped[slot];
    const cell = h('div', { class: `slot s-${slot}` }, h('div', { class: 'slot-lbl' }, SLOT_NAMES[slot]));
    if (it) cell.append(tile(it, { selected: charState.sel === slot, onClick: () => ((charState.sel = slot), audio.uiClick(), ui.refresh()) }));
    else cell.append(h('button', { class: `tile empty-slot${charState.sel === slot ? ' sel' : ''}`, onclick: () => ((charState.sel = slot), ui.refresh()) }, glyph(SLOT_ICON[slot], 'rgba(214,164,76,.25)')));
    doll.append(cell);
  }
  // héros pirate habillé par son équipement (lot 2.2)
  const hero = heroCanvas(p.equipped, 5, 0, p.appearance);
  hero.className = 'doll-hero';
  doll.append(
    h('div', { class: 'doll-figure' }, hero),
    h('button', { class: `btn small ghost doll-look${charState.sel === 'look' ? ' on' : ''}`, 'aria-pressed': String(charState.sel === 'look'), onclick: () => ((charState.sel = 'look'), audio.uiClick(), ui.refresh()) }, 'Apparence'),
  );

  const pct = (v: number, d = 0) => `${v.toFixed(d).replace('.', ',')} %`;
  const act = ACTS[p.currentAct - 1];
  const dr = defenseReduction(s.defense, act.enemyLevel) * 100;
  const group = (title: string, rows: [string, string, string?][]) =>
    h('div', { class: 'stat-group' }, h('div', { class: 'sg-title' }, title), rows.map(([k, v, tip]) => h('div', { class: 'srow', title: tip ?? '' }, h('span', null, k), h('b', null, v))));
  const stats = h(
    'div',
    { class: 'char-stats panel-scroll' },
    h('div', { class: 'power-big' }, h('span', null, 'Puissance'), h('b', null, formatNumber(s.power))),
    group('Attaque', [
      ['Dégâts par seconde', s.dps.toFixed(1).replace('.', ',')],
      ['Dégâts par coup', `${s.hitMin}–${s.hitMax}`],
      ['Attaques par seconde', s.aps.toFixed(2).replace('.', ',')],
      ['Chance critique', pct(s.critChance, 1), 'Plafond : 75 %'],
      ['Dégâts critiques', pct(s.critDmg)],
      ['Dégâts contre les boss', `+${pct(s.bossDmg)}`],
      ['Vol de vie', pct(s.lifeSteal, 1), 'Plafond : 15 %'],
    ]),
    group('Défense', [
      ['Points de vie', formatNumber(s.hpMax)],
      ['Défense', `${formatNumber(s.defense)} · −${dr.toFixed(0)} % (ennemis niv. ${act.enemyLevel})`, 'Réduction contre les ennemis de la zone courant'],
      ['Blocage', pct(s.block), 'Un coup bloqué inflige 60 % de dégâts en moins. Plafond : 60 %'],
      ['Résistance au feu', pct(s.fireRes), 'Plafond : 75 %. Indispensable au Volcan.'],
      ['Résistance au poison', pct(s.poisonRes), 'Plafond : 75 %'],
      ['Résistance aux malédictions', pct(s.voidRes), 'Plafond : 75 %. Indispensable à Ys la Noyée.'],
      ['Régénération', `${s.regen.toFixed(1).replace('.', ',')} PV/s`],
      ...(s.thorns ? ([['Épines', formatNumber(s.thorns)]] as [string, string][]) : []),
      ...(s.dmgTaken ? ([['Dégâts subis', `+${pct(s.dmgTaken)}`]] as [string, string][]) : []),
    ]),
    group('Utilitaire', [
      ['Vitesse de déplacement', `+${pct(s.moveSpd)}`],
      ['Réduction de recharge', pct(s.cdr), 'Plafond : 40 %'],
      ['Or trouvé', `+${pct(s.goldFind)}`],
    ]),
  );
  if (s.powers.length) {
    const pw = h('div', { class: 'stat-group' }, h('div', { class: 'sg-title' }, 'Pouvoirs actifs'));
    for (const it of Object.values(p.equipped)) {
      const u = it && uniqueOf(it);
      if (u) pw.append(h('div', { class: `power-row r${it!.rarity}` }, h('b', null, u.power.name), h('span', null, u.power.text)));
    }
    stats.append(pw);
  }

  const right = h('div', { class: 'char-card' });
  const selItem = charState.sel && charState.sel !== 'look' ? p.equipped[charState.sel] : undefined;
  if (charState.sel === 'look') right.append(appearanceCard(ui));
  else if (selItem && charState.sel) right.append(itemCard(selItem, { equipped: true, icon: true, actions: itemActions(ui, selItem, 'equipped', charState.sel), playerLevel: p.level }));
  else {
    // Propose les objets compatibles de l'inventaire.
    const slot = charState.sel;
    const cands = slot ? p.inventory.filter((i) => CATEGORIES[i.category].slot === slot || (i.category === 'ring' && (slot === 'ring1' || slot === 'ring2'))) : [];
    right.append(h('div', { class: 'placeholder faint' }, slot ? `${SLOT_NAMES[slot]} : emplacement vide.` : 'Choisissez un emplacement.'));
    if (cands.length) {
      const grid = h('div', { class: 'mini-grid' });
      for (const c of sortItems(cands, 'rarity').slice(0, 12)) grid.append(tile(c, { better: compare(p, c, slot!).powerDelta > 0, onClick: () => g.equip(c.id, slot!) && audio.anvil(0.6) }));
      right.append(h('div', { class: 'small muted' }, 'Cliquez pour équiper :'), grid);
    }
  }
  layout.append(doll, stats, right);
  body.append(layout);
}

/** Apparence du héros (lot 5) : peau, cheveux, coiffure, barbe ; purement visuelle. */
function appearanceCard(ui: UI): HTMLElement {
  const g = ui.game;
  const a = g.profile.appearance;
  const C = APPEARANCE_CHOICES;
  const styles = C.hairStyle.map((x) => x[0]) as readonly string[];
  const row = (label: string, value: string, step: (d: number) => void) =>
    h(
      'div',
      { class: 'srow app-row' },
      h('span', null, label),
      h(
        'span',
        { class: 'app-cyc' },
        h('button', { class: 'app-btn', 'aria-label': `${label} précédent`, onclick: () => (step(-1), audio.uiClick()) }, '‹'),
        h('b', null, value),
        h('button', { class: 'app-btn', 'aria-label': `${label} suivant`, onclick: () => (step(1), audio.uiClick()) }, '›'),
      ),
    );
  const cyc = (i: number, d: number, n: number) => (i + d + n) % n;
  const si = Math.max(0, styles.indexOf(a.hairStyle));
  const face = heroCanvas({}, 6, 0, a);
  face.className = 'app-preview';
  return h(
    'div',
    { class: 'app-card' },
    h('div', { class: 'sg-title' }, 'Apparence'),
    h('div', { class: 'app-stage' }, face),
    row('Peau', C.skin[a.skin], (d) => g.setAppearance({ skin: cyc(a.skin, d, C.skin.length) })),
    row('Cheveux', C.hair[a.hair], (d) => g.setAppearance({ hair: cyc(a.hair, d, C.hair.length) })),
    row('Coiffure', C.hairStyle[si][1], (d) => g.setAppearance({ hairStyle: styles[cyc(si, d, styles.length)] })),
    row('Barbe', C.beard[a.beard], (d) => g.setAppearance({ beard: cyc(a.beard, d, C.beard.length) })),
    h('p', { class: 'small muted' }, 'Purement visuel : l’équipement porté habille ensuite le héros.'),
  );
}

// ---------------------------------------------------------------------------
// FORGE
// ---------------------------------------------------------------------------

export const forgeState: { sel: string | null; anim: boolean; mode: 'upgrade' | 'gems' | 'transmute'; picks: string[]; cat: Category; talk: number; say: string | null } = {
  sel: null,
  anim: false,
  mode: 'upgrade',
  picks: [],
  cat: 'sword',
  talk: 0,
  say: null,
};

function forgeTabs(ui: UI): HTMLElement {
  const tabs = h('div', { class: 'tabs forge-tabs' });
  for (const [id, label] of [
    ['upgrade', 'Améliorer'],
    ['gems', 'Sertir'],
    ['transmute', 'Transmuter 3 → 1'],
  ] as const) {
    tabs.append(h('button', { class: `tab${forgeState.mode === id ? ' on' : ''}`, onclick: () => ((forgeState.mode = id), (forgeState.say = null), audio.uiClick(), ui.refresh()) }, label));
  }
  return tabs;
}

/** Isa, la forgeronne (lot 5.1) : une réplique selon l'onglet, ou sa réaction au dernier coup de marteau. Clic : réplique suivante. */
function isaBlock(ui: UI, topic: ForgeTopic): HTMLElement {
  const el = npcSays('isa', forgeState.say ?? lineAt(isaLines(topic), forgeState.talk), 'forge-isa');
  el.setAttribute('role', 'button');
  el.setAttribute('tabindex', '0');
  el.title = 'Parler à Isa';
  const next = () => {
    forgeState.say = null;
    forgeState.talk++;
    audio.uiClick();
    ui.refresh();
  };
  el.addEventListener('click', next);
  el.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), next()));
  return el;
}

/** Bloc d'identification d'un objet scellé (forge). */
function sealPanel(ui: UI, item: Item): HTMLElement {
  const box = h('div', { class: 'seal-panel' });
  box.append(
    h('div', null, h('b', null, 'Objet scellé'), ` — ${item.affixes.length} propriété${item.affixes.length > 1 ? 's' : ''} cachée${item.affixes.length > 1 ? 's' : ''}.`),
    h('div', { class: 'small muted' }, 'Brisez le sceau pour révéler ses propriétés. Il pourra alors être équipé, amélioré et serti.'),
  );
  const act = identifyAction(ui, item, () => {
    forgeState.say = isaReveal(item.rarity);
    ui.refresh();
    const st = ui.root.querySelector('.forge-stage') as HTMLElement | null;
    if (st) {
      sparks(st, RARITIES[item.rarity].color, 34);
      animate(st, [{ filter: 'brightness(2.6)' }, { filter: 'brightness(1)' }], { duration: 800 });
    }
  });
  box.append(
    h('div', { class: 'forge-cost' }, identifyCost(item, ui.game.profile.stats.identified) ? costRow({ gold: identifyCost(item, ui.game.profile.stats.identified) }, ui.game.profile.currencies) : h('span', { class: 'free-ident' }, `Offert par Isa (encore ${FREE_IDENTIFY - ui.game.profile.stats.identified})`)),
    h('button', { class: `btn primary forge-btn${act.disabled ? ' disabled' : ''}`, onclick: () => !act.disabled && act.onClick() }, glyph('magnifying-glass', '#fff3d0'), 'Briser le sceau'),
  );
  return box;
}

/** Châsses de l'objet et réserve de gemmes (forge, onglet Sertir). */
function gemPanel(ui: UI, item: Item): HTMLElement {
  const g = ui.game;
  const p = g.profile;
  const box = h('div', { class: 'gem-panel' });
  const n = socketCount(item);
  box.append(h('div', { class: 'fp-title' }, n ? `Châsses : ${item.gems.length} / ${n}` : 'Aucune châsse'));
  if (!n) box.append(h('div', { class: 'small muted' }, 'Seuls les objets Rares et Épiques (1 châsse), Légendaires et Mythiques (2 châsses) se sertissent.'));
  else if (item.sealed) box.append(h('div', { class: 'small muted' }, 'Identifiez d’abord l’objet (onglet Améliorer).'));
  else {
    for (let i = 0; i < n; i++) {
      const gem = item.gems[i];
      if (gem) {
        box.append(
          h(
            'div',
            { class: 'socket-row' },
            h('span', { class: 'gem-dot', style: `background:${GEMS[gem].color}` }),
            h('span', { class: 'sr-name' }, GEMS[gem].name, h('span', { class: 'small muted' }, ` ${GEMS[gem].text}`)),
            h('button', { class: `btn small ghost${p.currencies.gold < GEM_UNSOCKET_GOLD ? ' disabled' : ''}`, title: 'La gemme revient dans la réserve', onclick: () => g.unsocketGem(item.id, i).ok && audio.uiClick() }, `Retirer ${GEM_UNSOCKET_GOLD}`),
          ),
        );
      } else {
        const row = h('div', { class: 'socket-row empty' }, h('span', { class: 'gem-dot empty' }), h('span', { class: 'sr-name muted' }, 'Châsse vide'));
        const owned = GEM_ORDER.filter((id) => (p.gems[id] ?? 0) > 0);
        if (!owned.length) row.append(h('span', { class: 'small muted' }, 'Taillez une gemme ci-dessous.'));
        for (const id of owned)
          row.append(
            h('button', { class: 'btn small gem-btn', title: `${GEMS[id].name} : ${GEMS[id].text}`, onclick: () => g.socketGem(item.id, id).ok && audio.gemSocket() }, h('span', { class: 'gem-dot', style: `background:${GEMS[id].color}` }), `×${p.gems[id]}`),
          );
        box.append(row);
      }
    }
  }
  const stock = h('div', { class: 'gem-stock' }, h('div', { class: 'fp-title' }, 'Tailler une gemme'));
  const canCut = p.currencies.gold >= GEM_CUT_COST.gold && (Object.entries(GEM_CUT_COST.mats) as [CurrencyId, number][]).every(([k, v]) => p.currencies[k] >= v);
  for (const id of GEM_ORDER) {
    stock.append(
      h(
        'div',
        { class: 'gem-row' },
        h('span', { class: 'gem-dot', style: `background:${GEMS[id].color}` }),
        h('span', { class: 'gr-name' }, GEMS[id].name, h('span', { class: 'small muted' }, ` ${GEMS[id].text}`)),
        h('span', { class: 'gr-n' }, `×${p.gems[id] ?? 0}`),
        h('button', { class: `btn small${canCut ? '' : ' disabled'}`, onclick: () => canCut && g.cutGem(id).ok && (audio.anvil(0.5), audio.gemSocket()) }, 'Tailler'),
      ),
    );
  }
  stock.append(h('div', { class: 'forge-cost' }, costRow({ gold: GEM_CUT_COST.gold, ...GEM_CUT_COST.mats }, p.currencies)));
  box.append(stock);
  return box;
}

/** Onglet Transmuter : trois objets de même rareté → un objet de la catégorie choisie. */
function renderTransmute(body: HTMLElement, ui: UI): void {
  const g = ui.game;
  const p = g.profile;
  const pool = sortItems(p.inventory.filter(canTransmuteItem), 'rarity');
  forgeState.picks = forgeState.picks.filter((id) => pool.some((i) => i.id === id));
  const picked = forgeState.picks.map((id) => pool.find((i) => i.id === id)!);
  const rar = picked[0]?.rarity;
  const layout = h('div', { class: 'forge-layout transmute' });
  const grid = h('div', { class: 'inv-grid tm-grid panel-scroll' });
  for (const it of pool) {
    const sel = forgeState.picks.includes(it.id);
    const t = tile(it, {
      selected: sel,
      onClick: () => {
        if (sel) forgeState.picks = forgeState.picks.filter((x) => x !== it.id);
        else if (forgeState.picks.length < 3 && (rar === undefined || it.rarity === rar)) forgeState.picks.push(it.id);
        audio.uiClick();
        ui.refresh();
      },
    });
    if (rar !== undefined && it.rarity !== rar && !sel) t.classList.add('dim');
    grid.append(t);
  }
  if (!pool.length) grid.append(h('div', { class: 'placeholder faint' }, 'Aucun objet transmutable (Commun à Épique, ni unique, ni verrouillé, ni serti).'));
  const side = h('div', { class: 'forge-right tm-side' });
  const slots = h('div', { class: 'tm-slots' });
  for (let i = 0; i < 3; i++) {
    const it = picked[i];
    slots.append(h('div', { class: `tm-slot${it ? ` r${it.rarity}` : ''}` }, it ? h('img', { src: iconDataUrl(specForItem(it), 96), alt: it.name, title: it.name }) : h('span', { class: 'faint' }, String(i + 1))));
  }
  const catSel = h('select', { class: 'sel', 'aria-label': 'Catégorie du résultat', onchange: (e: Event) => ((forgeState.cat = (e.target as HTMLSelectElement).value as Category), ui.refresh()) }) as HTMLSelectElement;
  for (const c of CATEGORY_ORDER) catSel.append(h('option', { value: c, selected: c === forgeState.cat }, CATEGORIES[c].name));
  side.append(
    h('div', { class: 'fp-title' }, 'Transmutation'),
    h('div', { class: 'small muted' }, 'Trois objets de même rareté donnent un objet de cette rareté dans la catégorie choisie, au niveau d’objet moyen. La rareté ne change pas.'),
    slots,
    h('label', { class: 'tm-cat' }, 'Résultat : ', catSel, rar !== undefined ? h('span', { class: `r${rar} tm-r` }, ` ${RARITIES[rar].name}`) : null),
  );
  if (picked.length === 3) {
    const cost = transmuteCost(picked);
    const can = p.currencies.gold >= cost.gold && (Object.entries(cost.mats) as [CurrencyId, number][]).every(([k, v]) => p.currencies[k] >= v);
    side.append(
      h('div', { class: 'forge-cost' }, costRow({ gold: cost.gold, ...cost.mats }, p.currencies)),
      h(
        'button',
        {
          class: `btn primary forge-btn${can ? '' : ' disabled'}`,
          onclick: () => {
            if (!can) return;
            const r = g.transmute(forgeState.picks, forgeState.cat);
            if (!r.ok) return;
            audio.transmute();
            forgeState.picks = [];
            forgeState.sel = r.value.id;
            ui.toast('Transmutation réussie', 'good', r.value.name);
          },
        },
        glyph('magic-swirl', '#fff3d0'),
        'Transmuter',
      ),
    );
  } else side.append(h('div', { class: 'small muted' }, `Choisissez ${3 - picked.length} objet${3 - picked.length > 1 ? 's' : ''} dans le sac.`));
  side.append(isaBlock(ui, 'transmute'));
  layout.append(grid, side);
  body.append(layout);
}

function sparks(host: HTMLElement, color: string, n: number): void {
  const r = host.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const s = h('i', { class: 'spark', style: `background:${color};box-shadow:0 0 8px ${color}` });
    host.append(s);
    const a = Math.random() * Math.PI * 2;
    const d = 60 + Math.random() * 140;
    animate(
      s,
      [
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d * 0.7 + 40}px)) scale(0.2)`, opacity: 0 },
      ],
      { duration: 500 + Math.random() * 500, easing: EASE.outQuart },
    ).then(() => s.remove());
  }
  void r;
}

export function renderForge(body: HTMLElement, ui: UI): void {
  const g = ui.game;
  const p = g.profile;
  body.append(forgeTabs(ui));
  if (forgeState.mode === 'transmute') return renderTransmute(body, ui);
  const equipped = (Object.entries(p.equipped) as [Slot, Item][]).filter(([, i]) => i);
  const all: { item: Item; eq: boolean }[] = [...sortItems(equipped.map(([, i]) => i), 'rarity').map((i) => ({ item: i, eq: true })), ...sortItems(p.inventory, 'rarity').map((i) => ({ item: i, eq: false }))];
  if (!forgeState.sel || !all.some((x) => x.item.id === forgeState.sel)) forgeState.sel = all[0]?.item.id ?? null;
  const layout = h('div', { class: 'forge-layout' });
  const list = h('div', { class: 'forge-list panel-scroll' });
  for (const { item, eq } of all) {
    list.append(
      h(
        'button',
        { class: `forge-row r${item.rarity}${item.id === forgeState.sel ? ' sel' : ''}`, onclick: () => ((forgeState.sel = item.id), (forgeState.say = null), audio.uiClick(), ui.refresh()) },
        h('img', { src: iconDataUrl(specForItem(item), 64), alt: '' }),
        h('span', { class: 'fr-name' }, item.name, eq ? h('span', { class: 'tag eq' }, 'Équipé') : null),
        h('span', { class: 'fr-up' }, item.upgrade ? `+${item.upgrade}` : ''),
      ),
    );
  }
  const main = h('div', { class: 'forge-main' });
  const item = all.find((x) => x.item.id === forgeState.sel)?.item;
  if (!item) {
    main.append(h('div', { class: 'placeholder faint' }, 'Aucun objet à améliorer.'));
  } else {
    const stage = h('div', { class: `forge-stage r${item.rarity}` }, h('img', { class: 'forge-icon', src: iconDataUrl(specForItem(item), 192), alt: '' }), h('div', { class: 'forge-lvl' }, `+${item.upgrade}`));
    main.append(h('div', { class: 'forge-col' }, stage, isaBlock(ui, forgeState.mode === 'gems' ? 'gems' : item.sealed ? 'sealed' : 'upgrade')));
    const max = item.upgrade >= UPGRADE.maxLevel;
    const info = h('div', { class: 'forge-info' });
    info.append(h('div', { class: `forge-name r${item.rarity}` }, item.name));
    if (forgeState.mode === 'gems') info.append(gemPanel(ui, item));
    else if (item.sealed) info.append(sealPanel(ui, item));
    else if (max) info.append(h('div', { class: 'muted' }, 'Amélioration maximale atteinte.'));
    else {
      const next: Item = { ...item, upgrade: item.upgrade + 1 };
      const b0 = baseStatValue(item);
      const b1 = baseStatValue(next);
      const prev = h('div', { class: 'forge-preview' }, h('div', { class: 'fp-title' }, `Gains au niveau +${next.upgrade}`));
      if (b0 && b1)
        prev.append(
          h('div', { class: 'fp-row' }, h('span', { class: 'fp-lbl' }, b0.label), h('span', { class: 'fp-val' }, b0.value, b1.value !== b0.value ? h('span', { class: 'cmp up' }, ` → ${b1.value}`) : null)),
        );
      prev.append(itemCard(item, { preview: next }).querySelector('.lines')!);
      info.append(prev);
      const chance = upgradeChance(item);
      const pen = failurePenalty(item);
      const cost = upgradeCost(item);
      info.append(
        h(
          'div',
          { class: 'forge-odds' },
          h('div', null, 'Chance de réussite : ', h('b', { class: chance >= 1 ? 'ok' : chance >= 0.6 ? 'mid' : 'low' }, `${Math.round(chance * 100)} %`)),
          h('div', { class: 'small muted' }, pen === 'none' ? 'Réussite garantie.' : pen === 'materials' ? 'En cas d’échec : les matériaux sont perdus, l’objet reste intact.' : 'En cas d’échec : les matériaux sont perdus et l’objet perd un niveau d’amélioration.'),
        ),
      );
      const can = canUpgrade(p, item);
      const btn = h(
        'button',
        {
          class: `btn primary forge-btn${can.ok ? '' : ' disabled'}`,
          onclick: () => {
            if (!can.ok || forgeState.anim) return;
            forgeState.anim = true;
            audio.anvil(1);
            animate(stage, [{ transform: 'scale(1)' }, { transform: 'scale(0.94) rotate(-1deg)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }], { duration: 380, easing: EASE.outBack });
            sparks(stage, '#ffcf70', 18);
            setTimeout(() => {
              forgeState.anim = false;
              const r = g.upgrade(item.id);
              if (!r.ok) return;
              const st = ui.root.querySelector('.forge-stage') as HTMLElement | null;
              forgeState.say = r.value.success ? (r.value.to >= 8 ? `+${r.value.to}. Peu de lames tiennent ce feu-là. Celle-ci, si.` : null) : 'L’acier a refusé. Ça arrive aux meilleurs, et à moi aussi.';
              if (forgeState.say) ui.refresh();
              if (r.value.success) {
                audio.upgradeSuccess(r.value.to);
                ui.toast(`Amélioration réussie : +${r.value.to}`, 'good', item.name);
                if (st) {
                  sparks(st, RARITIES[item.rarity].color, 30);
                  animate(st, [{ filter: 'brightness(2.5)' }, { filter: 'brightness(1)' }], { duration: 700 });
                }
              } else {
                audio.upgradeFail(r.value.to < r.value.from);
                ui.toast(r.value.to < r.value.from ? `Échec : l’objet redescend à +${r.value.to}` : 'Échec : matériaux perdus', 'bad');
                if (st) animate(st, [{ transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'none' }], { duration: 300 });
              }
            }, 420);
          },
        },
        glyph('hammer-drop', '#fff3d0'),
        `Améliorer à +${item.upgrade + 1}`,
      );
      info.append(h('div', { class: 'forge-cost' }, costRow({ gold: cost.gold, ...cost.mats }, p.currencies)), btn);
      if (!can.ok) info.append(h('div', { class: 'small req-bad' }, can.reason));
    }
    if (forgeState.mode === 'upgrade' && item.curse && !item.purified) {
      const pc = purifyCost(item);
      info.append(
        h(
          'div',
          { class: 'purify' },
          h('div', null, h('b', null, 'Purification'), ` — retire « ${item.curse.name} ».`),
          costRow({ gold: pc.gold, ...pc.mats }, p.currencies),
          h('button', { class: 'btn small', onclick: () => g.purify(item.id).ok && (audio.upgradeSuccess(5), ui.toast('Malédiction purifiée', 'good')) }, 'Purifier'),
        ),
      );
    }
    main.append(info);
  }
  const rules = h(
    'details',
    { class: 'forge-rules' },
    h('summary', null, 'Règles de la forge'),
    h('p', null, `Chaque niveau augmente les statistiques de base de ${UPGRADE.baseGainPerLevel * 100} % et les affixes de ${UPGRADE.affixGainPerLevel * 100} %.`),
    h('p', null, `+1 à +5 : réussite garantie. +6 : 90 %, +7 : 80 %, +8 : 65 % — un échec ne coûte que les matériaux. +9 : 50 %, +10 : 35 % — un échec fait aussi perdre un niveau.`),
    h('p', null, `Objets scellés : tout objet Épique ou plus trouvé dans un coffre ou un donjon arrive scellé. Briser le sceau coûte des doublons ; il peut alors être équipé.`),
    h('p', null, `Gemmes : taille à prix fixe (${GEM_CUT_COST.gold} doublons et ${GEM_CUT_COST.mats.essence} Sel de lune), sertissage gratuit, retrait ${GEM_UNSOCKET_GOLD} doublons (la gemme revient). Châsses : 1 (Rare, Épique), 2 (Légendaire, Mythique). Vendre ou recycler un objet serti rend ses gemmes.`),
    h('p', null, 'Transmutation : trois objets de même rareté (Commun à Épique, ni uniques, ni verrouillés, ni sertis) donnent un objet de cette rareté dans la catégorie choisie. Aucun hasard sur la rareté.'),
    h('p', null, 'Matériaux selon la rareté : Ferraille (Commun, Inhabituel), Ferraille + Sel de lune (Rare, Épique), Sel de lune + Braise de rhum (Légendaire), Braise de rhum + Perle noire (Mythique). Recyclez les objets inutiles pour les obtenir.'),
  );
  layout.append(list, h('div', { class: 'forge-right' }, main, rules));
  body.append(layout);
}

// ---------------------------------------------------------------------------
// CODEX
// ---------------------------------------------------------------------------

export const codexState: { tab: 'uniques' | 'bases' | 'sets' | 'bestiary' } = { tab: 'uniques' };

export function renderCodex(body: HTMLElement, ui: UI): void {
  const p = ui.game.profile;
  const foundU = Object.keys(p.codexUniques).length;
  const foundB = Object.keys(p.codexBases).length;
  const tabs = h(
    'div',
    { class: 'tabs' },
    h('button', { class: `tab${codexState.tab === 'uniques' ? ' on' : ''}`, onclick: () => ((codexState.tab = 'uniques'), ui.refresh()) }, `Reliques uniques (${foundU}/${UNIQUES.length})`),
    h('button', { class: `tab${codexState.tab === 'bases' ? ' on' : ''}`, onclick: () => ((codexState.tab = 'bases'), ui.refresh()) }, `Armurerie (${foundB}/${ITEM_BASES.length})`),
    h('button', { class: `tab${codexState.tab === 'sets' ? ' on' : ''}`, onclick: () => ((codexState.tab = 'sets'), ui.refresh()) }, `Ensembles (${setCollection(p).reduce((n, x) => n + x.count, 0)}/${SET_PIECES_TOTAL})`),
    h('button', { class: `tab${codexState.tab === 'bestiary' ? ' on' : ''}`, onclick: () => ((codexState.tab = 'bestiary'), ui.refresh()) }, `Bestiaire (${bestiaryIds().filter((id) => p.bestiary[id]).length}/${bestiaryIds().length})`),
  );
  body.append(tabs);
  if (codexState.tab === 'bestiary') {
    renderBestiary(body, ui);
    return;
  }
  if (codexState.tab === 'sets') {
    renderSets(body, ui);
    return;
  }
  if (codexState.tab === 'uniques') {
    const grid = h('div', { class: 'codex-grid' });
    for (const u of UNIQUES) {
      const n = p.codexUniques[u.id] ?? 0;
      const base = BASES_BY_ID[u.baseId];
      const src = u.bossAct ? `Exclusif : coffre de boss — ${ACTS[u.bossAct - 1].name}` : `Coffres, dès le niveau d’objet ${u.minIlvl}`;
      if (n) {
        grid.append(
          h(
            'div',
            { class: `codex-card r${u.rarity}` },
            h('img', { src: iconDataUrl({ icon: base.icon, baseId: base.id, rarity: u.rarity, uniqueId: u.id, metal: u.palette.metal, glow: u.palette.glow }, 96), alt: '' }),
            h('div', { class: 'cc-body' }, h('div', { class: 'cc-name' }, u.name, u.coveted ? h('span', { class: 'tag coveted' }, 'Très recherché') : null), h('div', { class: 'cc-sub' }, `${RARITIES[u.rarity].name} · ${base.name} · ×${n}`), h('div', { class: 'cc-power' }, h('b', null, u.power.name), ' — ', u.power.text), h('div', { class: 'cc-src faint' }, src)),
          ),
        );
      } else {
        grid.append(
          h(
            'div',
            { class: `codex-card locked r${u.rarity}` },
            h('div', { class: 'cc-sil' }, glyph(base.icon, 'rgba(255,255,255,0.08)')),
            h('div', { class: 'cc-body' }, h('div', { class: 'cc-name' }, '? ? ?'), h('div', { class: 'cc-sub' }, `${RARITIES[u.rarity].name} · ${CATEGORIES[base.category].name}`), h('div', { class: 'cc-src faint' }, src)),
          ),
        );
      }
    }
    body.append(grid);
  } else {
    const wrap = h('div', { class: 'armory' });
    for (const cat of CATEGORY_ORDER) {
      const row = h('div', { class: 'arm-row' }, h('div', { class: 'arm-cat' }, CATEGORIES[cat].plural));
      for (const b of ITEM_BASES.filter((x) => x.category === cat)) {
        const mask = p.codexBases[b.id] ?? 0;
        const best = mask ? 31 - Math.clz32(mask) : -1;
        const pips = h('div', { class: 'pips' }, [0, 1, 2, 3, 4, 5].map((r) => h('i', { class: mask & (1 << r) ? `on r${r}` : '' })));
        row.append(
          h(
            'div',
            { class: `arm-item${mask ? '' : ' locked'}`, title: mask ? `${b.name} — niv. ${b.minIlvl}+` : `Inconnu — apparaît dès le niveau d’objet ${b.minIlvl}` },
            mask ? h('img', { src: iconDataUrl({ icon: b.icon, baseId: b.id, rarity: Math.max(0, best) as Rarity }, 64), alt: '' }) : glyph(b.icon, 'rgba(255,255,255,0.07)', 'arm-sil'),
            h('span', null, mask ? b.name : '???'),
            pips,
          ),
        );
      }
      wrap.append(row);
    }
    body.append(wrap);
  }
}

/** Collection des ensembles (lot 5) : pièces découvertes, bonus, pièces portées. */
function renderSets(body: HTMLElement, ui: UI): void {
  const p = ui.game.profile;
  const worn = setCounts(Object.values(p.equipped));
  body.append(h('p', { class: 'small muted' }, `Une pièce d’ensemble est un objet Inhabituel à Épique (${Math.round(SET_CHANCE * 100)} % des objets de ces catégories). Portez 2 puis 4 pièces différentes du même ensemble pour leurs bonus.`));
  const wrap = h('div', { class: 'set-coll' });
  for (const sp of setCollection(p)) {
    const def = SETS[sp.id];
    const n = worn.get(sp.id) ?? 0;
    const pieces = h('div', { class: 'sc-pieces' });
    def.pieces.forEach((cat, i) => {
      const base = ITEM_BASES.find((b) => b.category === cat)!;
      const found = sp.found[i];
      pieces.append(
        h(
          'div',
          { class: `sc-piece${found ? ' on' : ''}`, title: found ? `${CATEGORIES[cat].name} : trouvée` : `${CATEGORIES[cat].name} : pas encore trouvée` },
          found ? h('img', { src: iconDataUrl({ icon: base.icon, baseId: base.id, rarity: 3 as Rarity }, 48), alt: '' }) : glyph(base.icon, 'rgba(255,255,255,0.08)', 'sc-sil'),
          h('span', null, CATEGORIES[cat].name),
        ),
      );
    });
    wrap.append(
      h(
        'div',
        { class: `sc-card${sp.count ? '' : ' locked'}` },
        h('div', { class: 'sc-head' }, h('b', null, sp.count ? def.name : '? ? ?'), h('span', { class: 'sc-n' }, `${sp.count}/${def.pieces.length} trouvées${n ? ` · ${n} portée${n > 1 ? 's' : ''}` : ''}`)),
        pieces,
        h('div', { class: `set-bonus${n >= 2 ? ' on' : ''}` }, `2 pièces : ${def.text2}`),
        h('div', { class: `set-bonus${n >= 4 ? ' on' : ''}` }, `4 pièces : ${def.text4}`),
      ),
    );
  }
  body.append(wrap);
}

/** Ennemis du bestiaire : effectif de chaque acte puis son gardien. */
function bestiaryIds(): string[] {
  return ACT_ROSTER.flatMap((r, i) => [...r, bossOf(i + 1).id]).filter((id, i, a) => ENEMIES[id] && a.indexOf(id) === i);
}

/** Bestiaire (D22) : ennemis vaincus, faiblesse et résistance découvertes en combat. */
function renderBestiary(body: HTMLElement, ui: UI): void {
  const p = ui.game.profile;
  body.append(h('p', { class: 'small muted' }, 'Une faiblesse inflige ×1,5 de dégâts de cet élément, une résistance ×0,6. Elles se découvrent en touchant l’ennemi avec le bon élément, ou en le vainquant.'));
  const wrap = h('div', { class: 'bestiary' });
  ACT_ROSTER.forEach((roster, i) => {
    const act = i + 1;
    const unlocked = p.act >= act;
    const row = h('div', { class: 'bst-act' }, h('div', { class: 'bst-head' }, unlocked ? ACTS[i].name : `Acte ${act} — zone inconnue`));
    const grid = h('div', { class: 'bst-grid' });
    for (const id of [...roster, bossOf(act).id]) {
      const def = ENEMIES[id];
      if (!def) continue;
      const kills = p.bestiary[id] ?? 0;
      const known = p.weakKnown.includes(id);
      const aff = AFFINITY[id];
      const boss = !!def.boss;
      grid.append(
        h(
          'div',
          { class: `bst-card${kills ? '' : ' locked'}${boss ? ' boss' : ''}` },
          h('div', { class: 'bst-name' }, kills ? def.name : '? ? ?', boss ? h('span', { class: 'tag' }, 'Gardien') : null),
          h('div', { class: 'bst-kills' }, kills ? `Vaincu ×${formatNumber(kills)}` : 'Jamais vaincu'),
          h(
            'div',
            { class: 'bst-aff' },
            h('span', { class: 'weak' }, `Faible : ${known && aff?.weak ? ELEMENT_LABEL[aff.weak] : '?'}`),
            h('span', { class: 'res' }, `Résiste : ${known ? (aff?.resist ? ELEMENT_LABEL[aff.resist] : 'rien') : '?'}`),
          ),
        ),
      );
    }
    row.append(grid);
    wrap.append(row);
  });
  body.append(wrap);
}

// ---------------------------------------------------------------------------
// EXPLOITS
// ---------------------------------------------------------------------------

export function renderAchievements(body: HTMLElement, ui: UI): void {
  const p = ui.game.profile;
  const st = p.stats;
  body.append(
    h(
      'div',
      { class: 'lifetime' },
      [
        ['Coffres ouverts', formatNumber(st.opened)],
        ['Légendaires', formatNumber(st.byRarity[4])],
        ['Mythiques', formatNumber(st.byRarity[5])],
        ['Objets recyclés', formatNumber(st.salvaged)],
        ['Améliorations', formatNumber(st.upgrades)],
        ['Boss vaincus', formatNumber(st.bosses)],
      ].map(([k, v]) => h('div', { class: 'lt' }, h('b', null, v), h('span', null, k))),
    ),
  );
  const list = h('div', { class: 'ach-list' });
  for (const a of ACHIEVEMENTS) {
    const t = p.achievements[a.id];
    list.append(
      h(
        'div',
        { class: `ach${t ? ' done' : ''}` },
        glyph('trophy', t ? '#ffcf5a' : 'rgba(255,255,255,0.12)'),
        h('div', null, h('div', { class: 'ach-name' }, t || !a.secret ? a.name : 'Exploit secret'), h('div', { class: 'small muted' }, t || !a.secret ? a.desc : '???')),
        h('span', { class: 'small faint' }, t ? new Date(t).toLocaleDateString('fr-FR') : ''),
      ),
    );
  }
  body.append(list);
}

// ---------------------------------------------------------------------------
// PROBABILITÉS
// ---------------------------------------------------------------------------

export function renderRates(body: HTMLElement, ui: UI): void {
  const p = ui.game.profile;
  body.append(h('p', { class: 'muted' }, 'Chaque ouverture est un tirage indépendant : les chances ne changent pas selon vos ouvertures précédentes, sauf l’effet documenté de la Protection du Destin ci-dessous. Les poids configurés sont normalisés pour que leur somme fasse exactement 100 %.'));
  const table = h('table', { class: 'rates-table' });
  table.append(h('tr', null, h('th', null, 'Coffre'), RARITIES.map((r, i) => h('th', { class: `r${i}`, style: `color:${r.color}` }, r.name))));
  for (const id of CHEST_ORDER) {
    const known = chestUnlocked(p, id) || id === 'ordinary';
    const probs = buildRarityTable(chestWeights(p, id)).probabilities;
    table.append(
      h(
        'tr',
        { class: id === ui.selectedChest ? 'current' : '' },
        h('td', null, known ? CHESTS[id].name : `${CHESTS[id].name} (verrouillé)`),
        probs.map((pr, i) => h('td', { class: `r${i}` }, formatPercent(pr))),
      ),
    );
  }
  body.append(table);
  const find = statsOf(p).findChance;
  if (find > 0)
    body.append(
      h('p', { class: 'find-note' }, `Votre Chance de trouvaille (+${find} %, plafond ${STAT_CAPS.findChance} %) multiplie les poids Rare, Épique, Légendaire et Mythique avant normalisation : les taux ci-dessus en tiennent déjà compte et sont ceux du tirage.`),
    );
  const ord = CHESTS.ordinary.weights;
  body.append(
    h('h3', { class: 'sec' }, 'Protection du Destin'),
    h('p', null, `${p.settings.pity ? 'Activée' : 'Désactivée'} (modifiable dans les options). Concerne les coffres ordinaires et renforcés : si ${PITY.threshold} ouvertures consécutives d’un même type de coffre ne donnent aucun objet Rare ou mieux, l’objet suivant est promu au rang Rare. Elle ne garantit jamais d’objet Épique, Légendaire ou Mythique, et n’influence aucun autre tirage. Le compteur est affiché sous le bouton Ouvrir.`),
    h('h3', { class: 'sec' }, 'Ce que signifient ces chiffres'),
    h(
      'ul',
      { class: 'odds-list' },
      [
        [Rarity.Legendary, 100],
        [Rarity.Legendary, 200],
        [Rarity.Legendary, 500],
        [Rarity.Mythic, 1000],
        [Rarity.Mythic, 10000],
      ].map(([r, n]) => h('li', null, `Au moins un objet ${RARITIES[r].name.toLowerCase()} ou mieux en ${formatNumber(n)} coffres ordinaires : `, h('b', null, formatPercent(chanceAtLeastOne(ord, r as Rarity, n))))),
    ),
    h('p', { class: 'small faint' }, 'Une probabilité de 0,5 % ne devient jamais une garantie : après 200 ouvertures, environ un joueur sur trois n’aura toujours pas obtenu de Légendaire. Aucun achat réel n’existe dans ce jeu.'),
  );
}

// ---------------------------------------------------------------------------
// « OUVRIR ×N » : résumé (lot 1.4)
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// OPTIONS
// ---------------------------------------------------------------------------

export function renderSettings(body: HTMLElement, ui: UI, extra: { onQuality: (q: 'high' | 'medium' | 'low') => void }): void {
  const g = ui.game;
  const s = g.profile.settings;
  const slider = (label: string, key: 'master' | 'sfx' | 'music') =>
    h(
      'label',
      { class: 'opt' },
      h('span', null, label),
      h('input', {
        type: 'range',
        min: 0,
        max: 100,
        value: Math.round(s[key] * 100),
        oninput: (e: Event) => {
          g.updateSettings({ [key]: Number((e.target as HTMLInputElement).value) / 100 });
        },
        onchange: () => audio.uiClick(),
      }),
    );
  const toggle = (label: string, key: 'muted' | 'reduceShake' | 'quickOpen' | 'pity' | 'fastCombat' | 'showFps', hint = '') =>
    h(
      'label',
      { class: 'opt check', title: hint },
      h('input', { type: 'checkbox', checked: s[key], onchange: (e: Event) => (g.updateSettings({ [key]: (e.target as HTMLInputElement).checked }), audio.uiClick(), ui.refresh()) }),
      h('span', null, label),
      hint ? h('small', { class: 'faint' }, hint) : null,
    );
  const quality = h(
    'select',
    { class: 'sel', onchange: (e: Event) => { const q = (e.target as HTMLSelectElement).value as 'high' | 'medium' | 'low'; g.updateSettings({ quality: q }); extra.onQuality(q); } },
    ...(['high', 'medium', 'low'] as const).map((q) => h('option', { value: q, selected: s.quality === q }, q === 'high' ? 'Élevée (éclairage dynamique + bloom)' : q === 'medium' ? 'Moyenne (résolution réduite)' : 'Basse (sans WebGL)')),
  );
  body.append(
    h('div', { class: 'opts' },
      h('h3', { class: 'sec' }, 'Audio'),
      slider('Volume général', 'master'),
      slider('Effets sonores', 'sfx'),
      slider('Musique d’ambiance', 'music'),
      toggle('Couper le son', 'muted'),
      h('h3', { class: 'sec' }, 'Affichage & confort'),
      h('label', { class: 'opt' }, h('span', null, 'Qualité graphique'), quality),
      toggle('Réduire secousses et flashs', 'reduceShake', 'Accessibilité'),
      toggle('Ouverture rapide', 'quickOpen', 'Accélère les ouvertures Communes et Inhabituelles déjà découvertes'),
      toggle('Afficher les images par seconde', 'showFps', 'Compteur en haut de l’écran'),
      h('h3', { class: 'sec' }, 'Jeu'),
      toggle('Combats rapides (×2)', 'fastCombat', 'Les animations de combat vont deux fois plus vite. Touche V ou bouton ×1/×2 en combat'),
      toggle('Protection du Destin', 'pity', `Promotion au rang Rare après ${PITY.threshold} coffres sans Rare (voir Probabilités)`),
      h(
        'label',
        { class: 'opt', title: 'Jamais les objets uniques ni les objets verrouillés' },
        h('span', null, 'Recyclage automatique'),
        h(
          'select',
          { class: 'sel', onchange: (e: Event) => (g.updateSettings({ autoSalvage: Number((e.target as HTMLSelectElement).value) }), audio.uiClick()) },
          ...([[-1, 'Désactivé'], [0, 'Objets Communs'], [1, 'Communs et Inhabituels'], [2, 'Jusqu’aux Rares']] as const).map(([v, t]) => h('option', { value: String(v), selected: s.autoSalvage === v }, t)),
        ),
      ),
    ),
  );
  // Sauvegarde
  const ta = h('textarea', { class: 'save-code', rows: 3, placeholder: 'Collez un code de sauvegarde ici pour l’importer…' }) as HTMLTextAreaElement;
  body.append(
    h('h3', { class: 'sec' }, 'Sauvegarde'),
    h('p', { class: 'small muted' }, `Sauvegarde automatique locale (avec copies de secours). Dernière écriture : ${g.save.lastSavedAt ? new Date(g.save.lastSavedAt).toLocaleTimeString('fr-FR') : '—'}.`),
    h(
      'div',
      { class: 'row-btns' },
      h('button', { class: 'btn small', onclick: () => ((ta.value = g.save.exportCode(g.profile)), ta.select(), navigator.clipboard?.writeText(ta.value).then(() => ui.toast('Code copié', 'good'), () => undefined)) }, 'Exporter'),
      h('button', {
        class: 'btn small ghost',
        onclick: () => {
          try {
            const prof = g.save.importCode(ta.value);
            g.replaceProfile(prof);
            ui.toast('Sauvegarde importée', 'good');
          } catch (e) {
            ui.toast((e as Error).message, 'bad');
          }
        },
      }, 'Importer'),
      h('button', {
        class: 'btn small danger',
        onclick: () => {
          if (confirm('Effacer définitivement votre progression ?')) {
            g.reset();
            ui.toast('Nouvelle partie', 'info');
          }
        },
      }, 'Recommencer'),
    ),
    ta,
    h('h3', { class: 'sec' }, 'Crédits'),
    h(
      'ul',
      { class: 'credits-list small' },
      ...CREDITS.map((c) => h('li', null, h('b', null, c.what), ` — ${c.author} · ${c.licence} · `, h('a', { href: c.url, target: '_blank', rel: 'noopener' }, c.url.replace(/^https:\/\//, '')))),
    ),
    h('p', { class: 'small faint' }, 'Liste complète : CREDITS.md, à côté du jeu.'),
  );
}

export { tile };
