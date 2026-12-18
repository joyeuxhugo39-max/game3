/**
 * UI — interface DOM superposée à la scène : HUD, navigation (fonctionnalités
 * révélées progressivement), barre d'ouverture, carte de révélation,
 * bannières, notifications et panneaux modaux.
 */
import { audio } from '../audio/AudioManager';
import { CHEST_ORDER, CHESTS, ChestId, CURRENCIES, CurrencyId, PITY, RARITIES, Rarity, xpToNext } from '../config/gameConfig';
import { formatNumber } from '../core/math';
import type { OpenResult } from '../game/ChestSystem';
import { chestCost, chestStock, chestUnlocked, chestWeights } from '../game/ChestSystem';
import { buildRarityTable, formatPercent } from '../loot/RaritySystem';
import { compare } from '../game/EquipmentSystem';
import { salvageYield, sellValue } from '../game/InventorySystem';
import type { Game } from '../game/Game';
import { activeObjectives, FEATURES, weeklyDaysLeft, weeklyStatus } from '../game/ProgressionSystem';
import { npcPortraitUrl } from './npcTalk';
import type { FeatureId } from '../game/state';
import type { Item } from '../loot/LootEngine';
import { animate, clear, costRow, EASE, glyph, h, tweenNumber } from './dom';
import { itemCard, setCardEquipped, setCardIdentified } from './ItemCard';
import { identifyAction } from './panels';
import { NPCS, type NpcId } from '../game/npcs';

export interface PanelDef {
  id: string;
  title: string;
  wide?: boolean;
  render: (body: HTMLElement, ui: UI) => void;
  onClose?: () => void;
}

/** Comment obtenir un coffre (bulle du carrousel, coffre épuisé). */
const CHEST_HOWTO: Record<ChestId, string> = {
  ordinary: '',
  reinforced: 'Il coûte des doublons : vendez des objets ou partez en expédition.',
  rare: 'Il s’ouvre avec une clé rouillée : les élites d’expédition en portent.',
  cursed: 'Il s’ouvre avec un sceau maudit : les élites maudites en portent.',
  boss: 'Battez un boss d’expédition pour en gagner un.',
  legendary: 'Il s’ouvre avec un sceau royal : récompense des boss de zone.',
};

export interface UIHooks {
  /** Demande d'ouverture (bouton, clavier, clic sur le coffre). */
  onOpenRequest: () => void;
  /** L'objet révélé a été traité (équipé, recyclé, gardé…). */
  onRevealDone: (absorb: boolean) => void;
  /** Changement de coffre ; `dir` et `prev` quand il vient du carrousel (voisin cliqué, ←/→). */
  onChestChange: (id: ChestId, dir?: 1 | -1, prev?: ChestId) => void;
  /** « Ouvrir ×N » (lot 1.4). */
  /** Position écran (CSS px) d'un élément de navigation, pour l'absorption. */
}

interface NavDef {
  id: string;
  feature: FeatureId;
  label: string;
  icon: string;
  key?: string;
}

/** Centre du losange de navigation depuis le bord gauche du bouton (styles.css : `.nav-btn::before`, 8 + 40 / 2). */
const NAV_GEM_CX = 28;
/** Délai entre deux vérifications de la fin du titre de rareté avant une annonce (ms). */
const BANNER_TITLE_WAIT = 250;

const NAV: NavDef[] = [
  { id: 'inventory', feature: 'inventory', label: 'Sac', icon: 'swap-bag', key: 'i' },
  { id: 'character', feature: 'character', label: 'Héros', icon: 'visored-helm', key: 'c' },
  { id: 'forge', feature: 'forge', label: 'Forge', icon: 'anvil', key: 'f' },
  { id: 'dungeon', feature: 'dungeon', label: 'Donjons', icon: 'dungeon-gate', key: 'd' },
  { id: 'codex', feature: 'codex', label: 'Codex', icon: 'open-book', key: 'k' },
  { id: 'achievements', feature: 'achievements', label: 'Exploits', icon: 'trophy' },
];

export class UI {
  readonly root: HTMLElement;
  private hud!: HTMLElement;
  private lvlNum!: HTMLElement;
  private lvlArc!: SVGCircleElement;
  private xpFill!: HTMLElement;
  private xpText!: HTMLElement;
  private powerEl!: HTMLElement;
  private curBox!: HTMLElement;
  private curEls = new Map<CurrencyId, { el: HTMLElement; val: HTMLElement; shown: number }>();
  private nav!: HTMLElement;
  private navEls = new Map<string, HTMLElement>();
  private seenNav = new Set<string>();
  private bottom!: HTMLElement;
  private openBtn!: HTMLButtonElement;
  private openSub!: HTMLElement;
  private chestName!: HTMLElement;
  private chestCostEl!: HTMLElement;
  private pityLine!: HTMLElement;
  private chestTip: HTMLElement | null = null;
  private toasts!: HTMLElement;
  private objectives!: HTMLElement;
  private revealBox!: HTMLElement;
  private hint!: HTMLElement;
  private modalLayer: HTMLElement | null = null;
  private currentPanel: PanelDef | null = null;
  private panels = new Map<string, PanelDef>();
  private lastPower = 0;
  selectedChest: ChestId = 'ordinary';
  revealedItem: Item | null = null;
  busy = false;

  constructor(
    host: HTMLElement,
    readonly game: Game,
    readonly hooks: UIHooks,
  ) {
    setCardEquipped(() => Object.values(this.game.profile.equipped));
    setCardIdentified(() => this.game.profile.stats.identified);
    this.root = host;
    this.build();
    game.events.on('change', () => this.refresh());
    game.events.on('currency', ({ id, delta }) => this.bumpCurrency(id, delta));
    game.events.on('levelUp', ({ level }) => this.levelUp(level));
    game.events.on('unlock', (f) => this.unlockFeature(f.id, f.name, f.hint));
    game.events.on('achievement', (a) => {
      audio.notify();
      this.toast(`Haut fait : ${a.name}`, 'rare', a.desc);
    });
    game.events.on('toast', (t) => this.toast(t.text, t.kind, t.sub));
    this.refresh();
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  registerPanel(p: PanelDef): void {
    this.panels.set(p.id, p);
  }

  // =========================================================================
  // Construction
  // =========================================================================

  private build(): void {
    const g = this.game;
    // --- HUD supérieur ---
    this.hud = h('div', { class: 'hud-top' });
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ring.setAttribute('viewBox', '0 0 54 54');
    ring.innerHTML = `<circle cx="27" cy="27" r="24" fill="rgba(0,0,0,.55)" stroke="rgba(214,164,76,.18)" stroke-width="3"/><circle class="arc" cx="27" cy="27" r="24" fill="none" stroke="url(#lvlg)" stroke-width="3" stroke-linecap="round" stroke-dasharray="150.8" stroke-dashoffset="150.8"/><defs><linearGradient id="lvlg" x1="0" x2="1"><stop offset="0" stop-color="#8a5a1a"/><stop offset="1" stop-color="#ffd98a"/></linearGradient></defs>`;
    this.lvlArc = ring.querySelector('.arc') as SVGCircleElement;
    this.lvlNum = h('div', { class: 'num' }, '1');
    this.powerEl = h('b', null, '0');
    this.xpFill = h('i');
    this.xpText = h('span', { class: 'xp-txt' });
    const plate = h(
      'div',
      { class: 'player-plate panel', title: 'Personnage (C)', onclick: () => this.openPanel('character') },
      h('div', { class: 'lvl-ring' }, ring, this.lvlNum),
      h('div', { class: 'player-info' }, h('div', { class: 'name' }, g.profile.name), h('div', { class: 'power' }, 'Puissance ', this.powerEl), h('div', { class: 'xpbar' }, this.xpFill), this.xpText),
    );
    this.curBox = h('div', { class: 'currencies' });
    const settingsBtn = h('button', { class: 'icon-btn', title: 'Options', 'aria-label': 'Options', onclick: () => this.openPanel('settings') }, glyph('cog', '#d6a44c'));
    const right = h('div', { class: 'hud-right' }, h('div', { class: 'hud-row' }, this.curBox, settingsBtn));
    this.objectives = h('div', { class: 'objectives' });
    right.append(this.objectives);
    this.hud.append(plate, right);

    // --- Navigation latérale ---
    this.nav = h('nav', { class: 'side-nav', 'aria-label': 'Navigation' });
    for (const n of NAV) {
      const btn = h(
        'button',
        { class: 'nav-btn', title: n.label + (n.key ? ` (${n.key.toUpperCase()})` : ''), 'aria-label': n.label, onclick: () => this.openPanel(n.id) },
        h('span', { class: 'inner' }, glyph(n.icon, '#e8c47a'), h('span', { class: 'lbl' }, n.label)),
      );
      this.navEls.set(n.id, btn);
      this.nav.append(btn);
      if (g.profile.unlocks[n.feature]) this.seenNav.add(n.id);
    }

    // --- Barre inférieure ---
    this.chestName = h('div', { class: 'n' });
    this.chestCostEl = h('div', { class: 'c' });
    this.openSub = h('span', { class: 'sub' });
    this.openBtn = h('button', { class: 'open-btn', onclick: () => this.hooks.onOpenRequest() }, 'Ouvrir', this.openSub) as HTMLButtonElement;
    this.pityLine = h('div', { class: 'pity-line' });
    this.bottom = h(
      'div',
      { class: 'bottom-bar' },
      h('div', { class: 'chest-select' }, h('div', { class: 'chest-name' }, this.chestName, this.chestCostEl)),
      h('div', { class: 'open-btn-wrap' }, this.openBtn),
      h('div', { class: 'bottom-links' }, this.pityLine, h('button', { class: 'link-btn', onclick: () => this.openPanel('rates') }, 'Probabilités')),
    );

    this.toasts = h('div', { class: 'toasts' });
    this.revealBox = h('div', { class: 'reveal-box' });
    this.hint = h('div', { class: 'skip-hint passthrough' });
    const letterTop = h('div', { class: 'letterbox top passthrough' });
    const letterBot = h('div', { class: 'letterbox bottom passthrough' });
    this.root.append(letterTop, letterBot, this.hud, this.nav, this.bottom, this.revealBox, this.hint, this.toasts);
  }

  // =========================================================================
  // Rafraîchissement
  // =========================================================================

  refresh(): void {
    const p = this.game.profile;
    const st = this.game.stats;
    this.lvlNum.textContent = String(p.level);
    const need = xpToNext(p.level);
    const frac = p.level >= 60 ? 1 : Math.min(1, p.xp / need);
    this.lvlArc.style.strokeDashoffset = String(150.8 * (1 - frac));
    this.xpFill.style.transform = `scaleX(${frac})`;
    this.xpText.textContent = p.level >= 60 ? 'Niveau max' : `${formatNumber(Math.floor(p.xp))} / ${formatNumber(need)} XP`;
    if (st.power !== this.lastPower) {
      if (this.lastPower) {
        tweenNumber(this.powerEl, this.lastPower, st.power, 700);
        if (st.power > this.lastPower) animate(this.powerEl, [{ color: '#7dff9e', textShadow: '0 0 12px #3f6' }, { color: '#ffd27a', textShadow: 'none' }], { duration: 1200 });
      } else this.powerEl.textContent = formatNumber(st.power);
      this.lastPower = st.power;
    }
    this.refreshCurrencies();
    this.refreshNav();
    this.refreshChest();
    this.refreshObjectives();
    if (this.currentPanel && this.modalLayer) this.renderPanel();
  }

  private refreshCurrencies(): void {
    const p = this.game.profile;
    const order: CurrencyId[] = ['gold', 'iron', 'essence', 'ember', 'voidshard', 'shadowKey', 'cursedSigil', 'legendSeal'];
    for (const id of order) {
      const v = p.currencies[id];
      const visible = id === 'gold' || v > 0 || this.curEls.has(id);
      if (!visible) continue;
      let entry = this.curEls.get(id);
      if (!entry) {
        const def = CURRENCIES[id];
        const val = h('span', null, formatNumber(v));
        const el = h('div', { class: 'cur', title: `${def.name} — ${def.description}`, style: `color:${def.color}` }, glyph(def.icon, def.color), val);
        // insertion dans l'ordre
        const after = order.slice(order.indexOf(id) + 1).map((k) => this.curEls.get(k)?.el).find(Boolean);
        this.curBox.insertBefore(el, after ?? null);
        if (this.curEls.size > 0) animate(el, [{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 500, easing: EASE.outBack });
        entry = { el, val, shown: v };
        this.curEls.set(id, entry);
      }
      if (entry.shown !== v) {
        tweenNumber(entry.val, entry.shown, v, 500);
        entry.shown = v;
      }
    }
  }

  private bumpCurrency(id: CurrencyId, delta: number): void {
    const e = this.curEls.get(id);
    if (!e) return;
    e.el.classList.remove('bump');
    void e.el.offsetWidth;
    e.el.classList.add('bump');
    const f = h('span', { class: `cur-float ${delta > 0 ? 'up' : 'down'}` }, `${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta))}`);
    e.el.append(f);
    animate(f, [{ opacity: 0, transform: 'translate(-50%, 4px)' }, { opacity: 1, transform: 'translate(-50%, 18px)', offset: 0.2 }, { opacity: 0, transform: 'translate(-50%, 34px)' }], { duration: 1300, easing: 'ease-out' }).then(() => f.remove());
    if (delta > 0 && id === 'gold') audio.coins(Math.min(12, delta));
  }

  private refreshNav(): void {
    const p = this.game.profile;
    let visibleIdx = 0;
    for (const n of NAV) {
      const el = this.navEls.get(n.id)!;
      const on = !!p.unlocks[n.feature];
      el.style.display = on ? '' : 'none';
      if (on) visibleIdx++;
      if (n.id === 'inventory') {
        const news = p.inventory.filter((i) => i.isNew).length;
        let badge = el.querySelector('.badge');
        if (news > 0) {
          if (!badge) {
            badge = h('span', { class: 'badge' });
            el.append(badge);
          }
          badge.textContent = String(news);
        } else badge?.remove();
        el.classList.toggle('full', p.inventory.length >= p.invSlots);
      }
    }
    void visibleIdx;
  }

  private refreshChest(): void {
    const p = this.game.profile;
    const avail = CHEST_ORDER.filter((c) => chestUnlocked(p, c));
    if (!avail.includes(this.selectedChest)) this.selectedChest = 'ordinary';
    const def = CHESTS[this.selectedChest];
    this.chestName.textContent = def.name;
    clear(this.chestCostEl);
    const cost = chestCost(p, this.selectedChest);
    if (this.selectedChest === 'boss') this.chestCostEl.append(`${p.bossChests.length} disponible(s)`);
    else if (Object.keys(cost).length) this.chestCostEl.append(costRow(cost, p.currencies));
    else this.chestCostEl.append('Gratuit — il en revient toujours un');
    const can = this.game.canOpen(this.selectedChest);
    this.openBtn.classList.toggle('disabled', !can.ok);
    this.openSub.textContent = !can.ok ? can.reason.replace(/\.$/, '') : p.inventory.length >= p.invSlots - 3 ? `Sac : ${p.inventory.length}/${p.invSlots}` : '';
    // Protection du Destin
    const pity = p.pity[this.selectedChest];
    if (def.pityEligible && p.settings.pity && p.stats.opened > 0) {
      this.pityLine.textContent = `Protection du Destin : ${pity.counter}/${PITY.threshold}`;
      this.pityLine.title = `Si ${PITY.threshold} coffres d’affilée ne donnent rien de Rare ou mieux, le suivant est promu Rare. Ne garantit jamais d’Épique, de Légendaire ou de Mythique.`;
    } else this.pityLine.textContent = '';
  }

  /** Mode de l'interface : la salle des coffres ou une expédition. */
  mode: 'hall' | 'dungeon' = 'hall';
  setMode(m: 'hall' | 'dungeon'): void {
    this.mode = m;
    document.body.classList.toggle('mode-dungeon', m === 'dungeon');
    if (m === 'dungeon') {
      // une annonce du hall encore à l'écran s'efface : rien ne s'écrit sur le combat (ART_DIRECTION §6)
      for (const b of this.root.querySelectorAll<HTMLElement>('.banner')) {
        animate(b, [{ opacity: getComputedStyle(b).opacity }, { opacity: 0 }], { duration: 200, fill: 'forwards' }).then(() => b.remove());
      }
    }
    if (m === 'hall') {
      this.refresh();
      if (!this.bannerBusy && this.bannerQueue.length) setTimeout(() => this.nextBanner(), 900);
    }
  }

  selectChest(id: ChestId): void {
    if (!chestUnlocked(this.game.profile, id)) return;
    this.selectedChest = id;
    this.hooks.onChestChange(id);
    this.refreshChest();
  }

  /**
   * Carrousel : passe au coffre voisin (rareté inférieure à gauche, supérieure à droite). Sans effet au bout de
   * la rangée (le socle y est nu).
   */
  stepChest(dir: 1 | -1): boolean {
    if (this.mode !== 'hall' || this.busy || this.revealedItem || this.panelOpen) return false;
    const avail = CHEST_ORDER.filter((c) => chestUnlocked(this.game.profile, c));
    const i = avail.indexOf(this.selectedChest);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= avail.length) return false;
    const prev = this.selectedChest;
    this.selectedChest = avail[j];
    audio.uiClick();
    this.hideChestTip();
    this.hooks.onChestChange(this.selectedChest, dir, prev);
    this.refreshChest();
    return true;
  }

  /**
   * Bulle de parchemin d'un coffre (survol) : nom, taux exacts (D6), Protection du Destin, coffres disponibles
   * ou comment en obtenir. `at` : ancre en pixels CSS ; `side` : où poser la bulle par rapport à l'ancre.
   */
  showChestTip(id: ChestId, at: { x: number; y: number }, side: 'above' | 'right'): void {
    const p = this.game.profile;
    const def = CHESTS[id];
    if (!this.chestTip) {
      this.chestTip = h('div', { class: 'chest-tip passthrough', role: 'tooltip' });
      this.root.append(this.chestTip);
    }
    const tip = this.chestTip;
    const weights = chestWeights(p, id);
    const tipKey = `${id}|${weights.join(',')}`;
    if (tip.dataset.id !== tipKey) {
      tip.dataset.id = tipKey;
      clear(tip);
      const probs = buildRarityTable(weights).probabilities;
      const stock = chestStock(p, id);
      tip.append(
        h('div', { class: 'tt' }, def.name),
        h(
          'div',
          { class: 'rates' },
          probs.map((pr, i) => h('div', { class: 'rate' }, h('i', { style: `background:${RARITIES[i].color}` }), h('span', null, RARITIES[i].name), h('b', null, formatPercent(pr)))),
        ),
        h('div', { class: 'pity' }, def.pityEligible ? (p.settings.pity ? `Protection du Destin : ${p.pity[id].counter}/${PITY.threshold}` : 'Protection du Destin : désactivée') : 'Protection du Destin : sans effet sur ce coffre'),
        h('div', { class: 'stock' + (stock === 0 ? ' none' : '') }, stock === null ? 'Gratuit : il en revient toujours un.' : stock > 0 ? `Disponibles : ${stock}` : `Aucun pour l’instant. ${CHEST_HOWTO[id]}`),
      );
    }
    // la bulle reste dans la fenêtre : au-dessus de l'ancre (centrée), ou à sa droite
    const w = tip.offsetWidth || 250, hgt = tip.offsetHeight || 220;
    let x: number, y: number;
    if (side === 'above') {
      x = Math.max(8, Math.min(window.innerWidth - 8 - w, at.x - w / 2));
      y = Math.max(8, at.y - hgt - 8);
    } else {
      x = Math.min(window.innerWidth - 8 - w, at.x + 12);
      y = Math.max(8, Math.min(window.innerHeight - 8 - hgt, at.y - hgt / 2));
    }
    tip.style.left = `${Math.round(x)}px`;
    tip.style.top = `${Math.round(y)}px`;
    tip.classList.add('on');
  }

  hideChestTip(): void {
    if (!this.chestTip) return;
    this.chestTip.classList.remove('on');
    delete this.chestTip.dataset.id;
  }

  private sceneTip: HTMLElement | null = null;
  private npcBub: HTMLElement | null = null;
  private npcTimer = 0;

  /** Bulle de parchemin d'un élément de la cave (trophée, pavillons, vitrine), centrée au-dessus de `at`. */
  showSceneTip(title: string, lines: string[], at: { x: number; y: number }): void {
    if (!this.sceneTip) {
      this.sceneTip = h('div', { class: 'chest-tip scene-tip passthrough', role: 'tooltip' });
      this.root.append(this.sceneTip);
    }
    const tip = this.sceneTip;
    const key = title + lines.join('|');
    if (tip.dataset.id !== key) {
      tip.dataset.id = key;
      clear(tip);
      tip.append(h('div', { class: 'tt' }, title), ...lines.map((l) => h('div', { class: 'st-line' }, l)));
    }
    const w = tip.offsetWidth || 240, hgt = tip.offsetHeight || 80;
    tip.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - 8 - w, at.x - w / 2)))}px`;
    tip.style.top = `${Math.round(Math.max(8, at.y - hgt - 10))}px`;
    tip.classList.add('on');
  }

  hideSceneTip(): void {
    this.sceneTip?.classList.remove('on');
  }

  /** Bulle de dialogue d'un PNJ de la cave, au-dessus de sa tête, ouverte vers la gauche (les trophées restent visibles) ; se referme seule. */
  npcBubble(id: NpcId, text: string, at: { x: number; y: number }): void {
    if (!this.npcBub) {
      this.npcBub = h('div', { class: 'npc-float passthrough', role: 'status', 'aria-live': 'polite' });
      this.root.append(this.npcBub);
    }
    const b = this.npcBub;
    clear(b);
    b.append(h('div', { class: 'npc-name' }, NPCS[id].name), h('div', { class: 'npc-line' }, text));
    b.classList.remove('on');
    void b.offsetWidth;
    const w = b.offsetWidth || 260, hgt = b.offsetHeight || 70;
    b.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - 8 - w, at.x - w + 28)))}px`;
    b.style.top = `${Math.round(Math.max(8, at.y - hgt - 12))}px`;
    b.classList.add('on');
    window.clearTimeout(this.npcTimer);
    this.npcTimer = window.setTimeout(() => this.hideNpcBubble(), 2500 + text.length * 45);
  }

  hideNpcBubble(): void {
    this.npcBub?.classList.remove('on');
  }

  private objTab: 'main' | 'week' = 'main';

  private refreshObjectives(): void {
    const p = this.game.profile;
    const list = activeObjectives(p);
    clear(this.objectives);
    if (!p.unlocks.objectives) {
      this.objectives.style.display = 'none';
      return;
    }
    this.game.weeklyTick();
    const week = weeklyStatus(p);
    const weekReady = week.filter((w) => w.done && !w.claimed).length;
    if (!list.length && this.objTab === 'main') this.objTab = 'week';
    this.objectives.style.display = '';
    const tab = (id: 'main' | 'week', label: string, badge = 0) =>
      h(
        'button',
        { class: `obj-tab${this.objTab === id ? ' on' : ''}`, 'aria-pressed': String(this.objTab === id), onclick: () => ((this.objTab = id), audio.uiClick(), this.refreshObjectives()) },
        label,
        badge ? h('b', { class: 'obj-badge' }, String(badge)) : null,
      );
    this.objectives.append(h('div', { class: 'obj-tabs' }, tab('main', 'Objectifs', list.filter((o) => o.done).length), tab('week', 'Semaine', weekReady)));
    if (this.objTab === 'week') {
      for (const w of week) {
        const row = h(
          'div',
          { class: `obj${w.done ? ' done' : ''}${w.claimed ? ' claimed' : ''}` },
          h('div', { class: 'obj-name' }, w.def.title),
          h('div', { class: 'obj-bar' }, h('i', { style: `transform:scaleX(${w.cur / w.def.target})` })),
          h('div', { class: 'obj-foot' }, h('span', { class: 'faint' }, w.claimed ? 'Réclamé' : `${formatNumber(w.cur)}/${formatNumber(w.def.target)}`), costRow(w.def.reward, undefined, true)),
        );
        if (w.done && !w.claimed)
          row.append(
            h(
              'button',
              {
                class: 'btn small primary claim',
                onclick: () => {
                  if (this.game.claimWeekly(w.def.id)) {
                    audio.unlock2();
                    audio.coins(6);
                    this.toast('Défi de la semaine accompli', 'good', w.def.title);
                  }
                },
              },
              'Réclamer',
            ),
          );
        this.objectives.append(row);
      }
      const d = weeklyDaysLeft(Date.now());
      this.objectives.append(h('div', { class: 'obj-week-foot faint' }, `Nouveaux défis dans ${d} jour${d > 1 ? 's' : ''}. Rien n’est perdu si vous les laissez filer.`));
      return;
    }
    for (const o of list) {
      const row = h(
        'div',
        { class: `obj${o.done ? ' done' : ''}${o.def.giver ? ' given' : ''}` },
        h('div', { class: 'obj-name' }, o.def.giver ? h('img', { class: 'obj-giver', src: npcPortraitUrl(o.def.giver), alt: '', title: o.def.giver === 'isa' ? 'Quête d’Isa' : 'Quête de Bartholomé' }) : null, o.def.title),
        h('div', { class: 'obj-bar' }, h('i', { style: `transform:scaleX(${o.cur / o.max})` })),
        h('div', { class: 'obj-foot' }, h('span', { class: 'faint' }, `${formatNumber(o.cur)}/${formatNumber(o.max)}`), costRow(o.def.reward, undefined, true)),
      );
      if (o.done) {
        const btn = h(
          'button',
          {
            class: 'btn small primary claim',
            onclick: () => {
              const r = this.game.claim(o.def.id);
              if (r) {
                audio.unlock2();
                audio.coins(5);
                this.toast('Objectif accompli', 'good', o.def.title);
              }
            },
          },
          'Réclamer',
        );
        row.append(btn);
      }
      this.objectives.append(row);
    }
  }

  // =========================================================================
  // Révélation
  // =========================================================================

  setBusy(b: boolean, skippable = false): void {
    this.busy = b;
    this.openBtn.classList.toggle('busy', b && !skippable);
    this.hint.textContent = b && skippable ? 'Clic ou Espace : accélérer' : '';
    this.hint.classList.toggle('on', b && skippable);
  }

  setCinematic(on: boolean): void {
    this.root.classList.toggle('cinematic', on);
  }

  showRarityTitle(r: Rarity): void {
    const cls = r === Rarity.Mythic ? 'mythic' : 'legendary';
    const el = h('div', { class: `rarity-title ${cls} passthrough` }, RARITIES[r].name);
    this.root.append(el);
    const dur = r === Rarity.Mythic ? 3600 : 2800;
    animate(
      el,
      [
        { opacity: 0, transform: 'scale(1.5)', letterSpacing: '0.45em', filter: 'blur(12px) brightness(3)' },
        { opacity: 1, transform: 'scale(1)', letterSpacing: '0.2em', filter: 'blur(0) brightness(1)', offset: 0.18 },
        { opacity: 1, transform: 'scale(0.98)', offset: 0.75 },
        { opacity: 0, transform: 'scale(0.96) translateY(-10px)', filter: 'blur(4px)' },
      ],
      { duration: dur, easing: 'ease-out' },
    ).then(() => el.remove());
  }

  /** Affiche la carte de l'objet révélé (après la mise en scène). */
  showReveal(res: OpenResult): void {
    const g = this.game;
    const item = res.item;
    this.revealedItem = item;
    clear(this.revealBox);
    const cmp = compare(g.profile, item);
    const better = cmp.powerDelta > 0;
    const canEq = g.profile.level >= item.reqLevel;
    const y = salvageYield(item);
    const salvageOn = !!g.profile.unlocks.salvage;
    const sealedAct = item.sealed
      ? [identifyAction(this, item, () => (item.sealed ? undefined : this.showReveal(res)))]
      : [];
    const actions = [
      ...sealedAct,
      ...(item.sealed ? [] : [{
        label: better ? 'Équiper ▲' : 'Équiper',
        kind: (better && canEq ? 'primary' : 'ghost') as 'primary' | 'ghost',
        icon: 'mailed-fist',
        title: 'Équiper (E)',
        disabled: !canEq,
        onClick: () => this.revealAction('equip'),
      }]),
      ...(salvageOn
        ? [{ label: 'Recycler', kind: 'ghost' as const, icon: 'anvil', title: `Recycler (R) : ${Object.entries(y).map(([k, v]) => `${v} ${CURRENCIES[k as CurrencyId].short}`).join(', ')}`, onClick: () => this.revealAction('salvage') }]
        : []),
      { label: `Vendre ${sellValue(item)}`, kind: 'ghost' as const, icon: 'coins', title: 'Vendre (V)', onClick: () => this.revealAction('sell') },
    ];
    const card = itemCard(item, { compare: cmp, actions, playerLevel: g.profile.level });
    card.classList.add('reveal-card');
    const extras = h('div', { class: 'reveal-extras' });
    if (res.promoted) extras.append(h('div', { class: 'reveal-note pity' }, 'Protection du Destin : tirage promu au rang Rare.'));
    if (res.newUnique) extras.append(h('div', { class: 'reveal-note uniq' }, 'Nouvel objet unique consigné au codex !'));
    else if (res.firstOfRarity && item.rarity > 0) extras.append(h('div', { class: 'reveal-note first' }, `Premier objet ${RARITIES[item.rarity].name.toLowerCase()} !`));
    const gains = Object.entries(res.gained).filter(([, v]) => v);
    if (gains.length || res.xp) {
      extras.append(h('div', { class: 'reveal-gains' }, costRow(res.gained as Partial<Record<CurrencyId, number>>, undefined, true), h('span', { class: 'xp-gain' }, `+${res.xp} XP`)));
    }
    card.insertBefore(extras, card.querySelector('.actions'));
    const keep = h('div', { class: 'reveal-keep faint small' }, 'OUVRIR ou Espace : garder et continuer');
    // Corps qui défile + pied fixe : sur une carte longue (1280×720, unique à nombreux affixes), le texte défile et
    // l'action principale reste visible.
    const foot = h('div', { class: 'reveal-foot' });
    const acts = card.querySelector('.actions');
    if (acts) foot.append(acts);
    foot.append(keep);
    const body = h('div', { class: 'reveal-body' });
    while (card.firstChild) body.append(card.firstChild);
    card.append(body, foot);
    // fondu au bas du corps tant qu'il reste du texte à faire défiler
    const more = (): void => void body.classList.toggle('more', body.scrollTop + body.clientHeight < body.scrollHeight - 2);
    body.addEventListener('scroll', more, { passive: true });
    this.revealBox.append(card);
    more();
    const R = item.rarity;
    const dur = 420 + R * 70;
    animate(
      card,
      [
        { opacity: 0, transform: `translate(40px, 0) scale(${0.9 - R * 0.02})`, filter: 'brightness(2.2)' },
        { opacity: 1, transform: 'translate(-4px, 0) scale(1.01)', filter: 'brightness(1.2)', offset: 0.6 },
        { opacity: 1, transform: 'translate(0, 0) scale(1)', filter: 'brightness(1)' },
      ],
      { duration: dur, easing: EASE.outExpo, fill: 'both' },
    );
    // Les lignes de statistiques apparaissent en cascade.
    card.querySelectorAll('.stat-line, .power, .compare, .base-stat').forEach((el, i) => {
      animate(el, [{ opacity: 0, transform: 'translateX(14px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 140 + i * (55 + R * 8), easing: EASE.outQuart, fill: 'backwards' });
    });
    if (R >= Rarity.Epic) {
      const name = card.querySelector('.name');
      if (name) animate(name, [{ transform: 'scale(1.25)', filter: 'brightness(3)' }, { transform: 'scale(1)', filter: 'brightness(1)' }], { duration: 700 + R * 100, easing: EASE.outBack });
    }
    this.refreshChest();
  }

  private revealAction(kind: 'equip' | 'salvage' | 'sell'): void {
    const item = this.revealedItem;
    if (!item) return;
    const g = this.game;
    let ok = false;
    if (kind === 'equip') {
      const r = g.equip(item.id);
      ok = r.ok;
      if (ok) audio.anvil();
    } else if (kind === 'salvage') {
      ok = g.salvage(item.id).ok;
      if (ok) audio.salvage();
    } else {
      ok = g.sell(item.id).ok;
    }
    if (ok) this.closeReveal(kind === 'equip' ? 'equip' : 'vanish');
  }

  /** Ferme la carte. `absorb` : l'objet part dans le sac (garder). */
  closeReveal(mode: 'keep' | 'equip' | 'vanish' = 'keep'): void {
    if (!this.revealedItem) return;
    const card = this.revealBox.firstElementChild as HTMLElement | null;
    this.revealedItem = null;
    if (card) {
      const frames: Keyframe[] =
        mode === 'equip'
          ? [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate(-80px, -40px) scale(0.8)', filter: 'brightness(2)' }]
          : mode === 'vanish'
            ? [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.92)', filter: 'blur(6px)' }]
            : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate(-60px, 30px) scale(0.85)' }];
      animate(card, frames, { duration: 260, easing: 'ease-in', fill: 'forwards' }).then(() => card.remove());
    }
    this.hooks.onRevealDone(mode === 'keep');
  }

  /** Position écran du bouton Sac (cible d'absorption). */
  inventoryAnchor(): { x: number; y: number } | null {
    const el = this.navEls.get('inventory');
    if (!el || el.style.display === 'none') return null;
    // centre du losange (la rangée comprend aussi le libellé, à droite)
    const r = el.getBoundingClientRect();
    return { x: r.left + NAV_GEM_CX, y: r.top + r.height / 2 };
  }

  pulseInventory(): void {
    const el = this.navEls.get('inventory');
    const o = `${NAV_GEM_CX}px 50%`;
    if (el) animate(el, [{ filter: 'brightness(2.2)', transform: 'scale(1.12)', transformOrigin: o }, { filter: 'brightness(1)', transform: 'none', transformOrigin: o }], { duration: 450, easing: EASE.outBack });
  }

  // =========================================================================
  // Bannières & notifications
  // =========================================================================

  toast(text: string, kind: 'info' | 'good' | 'bad' | 'rare' = 'info', sub?: string): void {
    const el = h('div', { class: `toast panel ${kind}` }, text, sub ? h('small', null, sub) : null);
    this.toasts.append(el);
    while (this.toasts.childElementCount > 3) this.toasts.firstElementChild?.remove();
    if (kind === 'bad') audio.uiError();
    animate(el, [{ opacity: 0, transform: 'translateY(-14px) scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE.outBack });
    setTimeout(() => {
      animate(el, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 300, fill: 'forwards' }).then(() => el.remove());
    }, kind === 'bad' ? 2600 : 3800);
  }

  /** Retire les notifications en cours (entrée au donjon : les astuces de la salle n'y ont plus de sens). */
  clearToasts(): void {
    this.toasts.replaceChildren();
  }

  private bannerQueue: [string, string, string][] = [];
  private bannerBusy = false;

  /** Les bannières sont jouées l'une après l'autre (plusieurs déblocages simultanés). */
  private banner(title: string, sub: string, cls: string): void {
    // Plusieurs niveaux gagnés d'un coup : une seule bannière, celle du dernier niveau.
    const same = cls === 'lvl' ? this.bannerQueue.find((b) => b[2] === 'lvl') : undefined;
    if (same) {
      same[0] = title;
      return;
    }
    this.bannerQueue.push([title, sub, cls]);
    if (!this.bannerBusy) this.nextBanner();
  }

  private nextBanner(): void {
    // En expédition, les annonces du hall attendent le retour (pas de texte par-dessus le combat).
    if (this.mode !== 'hall') {
      this.bannerBusy = false;
      return;
    }
    // Le titre de rareté (Légendaire, Mythique) passe d'abord : une seule annonce à la fois (ART_DIRECTION §6).
    if (this.bannerQueue.length && this.root.querySelector('.rarity-title')) {
      this.bannerBusy = true;
      setTimeout(() => this.nextBanner(), BANNER_TITLE_WAIT);
      return;
    }
    const b = this.bannerQueue.shift();
    if (!b) {
      this.bannerBusy = false;
      return;
    }
    this.bannerBusy = true;
    const busy = this.bannerQueue.length > 0;
    this.showBanner(b[0], b[1], b[2], busy ? 1700 : 2600);
    setTimeout(() => this.nextBanner(), busy ? 1500 : 1900);
  }

  private showBanner(title: string, sub: string, cls: string, duration: number): void {
    // Objet révélé à l'écran : l'annonce monte au-dessus de lui au lieu de le couvrir.
    const high = this.revealedItem ? ' high' : '';
    const el = h('div', { class: `banner ${cls}${high} passthrough` }, h('div', { class: 'b-title' }, title), h('div', { class: 'b-sub' }, sub));
    this.root.append(el);
    animate(
      el,
      [
        { opacity: 0, transform: 'translate(-50%, -50%) scale(0.6)', filter: 'brightness(3) blur(6px)' },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1.04)', filter: 'brightness(1.4) blur(0)', offset: 0.15 },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', filter: 'brightness(1)', offset: 0.8 },
        { opacity: 0, transform: 'translate(-50%, -60%) scale(0.98)' },
      ],
      { duration, easing: 'ease-out' },
    ).then(() => el.remove());
  }

  private levelUp(level: number): void {
    audio.levelUp();
    this.banner(`Niveau ${level}`, 'Vos forces grandissent.', 'lvl');
    animate(this.lvlNum, [{ transform: 'scale(1.8)', color: '#fff' }, { transform: 'scale(1)' }], { duration: 700, easing: EASE.outBack });
  }

  private unlockFeature(id: FeatureId, name: string, hint: string): void {
    if (id === 'inventory' || id === 'character') return;
    setTimeout(() => {
      audio.unlock2();
      this.banner(`Nouveau : ${name}`, hint, 'unlock');
      const nav = NAV.find((n) => n.feature === id);
      if (nav) {
        const el = this.navEls.get(nav.id)!;
        el.style.display = '';
        el.classList.add('nav-appear', 'new');
        setTimeout(() => el.classList.remove('nav-appear'), 1000);
      }
      if (id === 'chests' && this.mode === 'hall') this.toast('Cliquez sur un coffre voisin, ou ← →, pour changer de coffre.', 'info');
    }, 600);
  }

  // =========================================================================
  // Panneaux
  // =========================================================================

  openPanel(id: string): void {
    const def = this.panels.get(id);
    if (!def) return;
    audio.uiOpenPanel();
    const nav = NAV.find((n) => n.id === id);
    if (nav) this.navEls.get(nav.id)?.classList.remove('new');
    this.closePanel(true);
    this.currentPanel = def;
    const body = h('div', { class: 'modal-body' });
    const modal = h(
      'div',
      { class: `modal panel${def.wide ? ' wide' : ''}`, role: 'dialog', 'aria-label': def.title },
      h('div', { class: 'modal-head' }, h('h2', null, def.title), h('button', { class: 'close-x', 'aria-label': 'Fermer', onclick: () => this.closePanel() }, '✕')),
      body,
    );
    this.modalLayer = h('div', { class: 'modal-backdrop', onclick: (e: Event) => e.target === this.modalLayer && this.closePanel() }, modal);
    this.root.append(this.modalLayer);
    // le reste de l'interface devient inerte (clavier, clic, lecteur d'écran) tant que la fenêtre est ouverte
    for (const c of this.root.children) if (c !== this.modalLayer) (c as HTMLElement).inert = true;
    this.renderPanel();
    animate(modal, [{ opacity: 0, transform: 'translateY(16px) scale(0.98)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: EASE.outExpo });
    animate(this.modalLayer, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
  }

  private renderPanel(): void {
    if (!this.currentPanel || !this.modalLayer) return;
    const body = this.modalLayer.querySelector('.modal-body') as HTMLElement;
    const scroll = body.scrollTop;
    const inner = body.querySelector('.panel-scroll') as HTMLElement | null;
    const innerScroll = inner?.scrollTop ?? 0;
    clear(body);
    this.currentPanel.render(body, this);
    body.scrollTop = scroll;
    const inner2 = body.querySelector('.panel-scroll') as HTMLElement | null;
    if (inner2) inner2.scrollTop = innerScroll;
  }

  get panelOpen(): boolean {
    return !!this.modalLayer;
  }

  closePanel(silent = false): void {
    if (!this.modalLayer) return;
    const layer = this.modalLayer;
    const def = this.currentPanel;
    this.modalLayer = null;
    this.currentPanel = null;
    for (const c of this.root.children) if (c !== layer) (c as HTMLElement).inert = false;
    def?.onClose?.();
    if (!silent) audio.uiClick();
    animate(layer, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).then(() => layer.remove());
  }

  // =========================================================================
  // Clavier
  // =========================================================================

  private onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (this.modalLayer) this.closePanel();
      return;
    }
    if (this.modalLayer || this.mode !== 'hall') return;
    if (k === ' ' || k === 'enter') {
      e.preventDefault();
      this.hooks.onOpenRequest();
      return;
    }
    if (this.revealedItem) {
      if (k === 'e') return this.revealAction('equip');
      if (k === 'r' && this.game.profile.unlocks.salvage) return this.revealAction('salvage');
      if (k === 'v') return this.revealAction('sell');
    }
    if (this.busy) return;
    const nav = NAV.find((n) => n.key === k);
    if (nav && this.game.profile.unlocks[nav.feature]) this.openPanel(nav.id);
    if (k === 'arrowleft') this.stepChest(-1);
    if (k === 'arrowright') this.stepChest(1);
  }
}

export { FEATURES };
