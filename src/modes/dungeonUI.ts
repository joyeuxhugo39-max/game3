/**
 * Interface du donjon (DOM) : HUD de combat, barre de boss, carte de
 * l'expédition, fenêtres de choix et d'information. Réutilisée en solo et en
 * coopération.
 */
import { audio } from '../audio/AudioManager';
import { CurrencyId, RARITIES } from '../config/gameConfig';
import { formatNumber } from '../core/math';
import { ENEMIES } from '../combat/content';
import type { CombatView, EnemyView, HeroView } from '../combat/CombatSim';
import { TURN, type TurnAction, type TurnCommand, type TurnView } from '../combat/TurnCombat';
import { CHEST_TIERS, chestRarity, CURSES, nextChestTier, NODE_INFO, reachable, RunNode, RunState, SURPRISES } from '../combat/DungeonRun';
import type { Item } from '../loot/LootEngine';
import { iconDataUrl, specForItem } from '../render/ItemIcons';
import { INTENT_COLOR, INTENT_HINT } from '../render/ArenaRenderer';
import { animate, currencyChip, EASE, glyph, h } from '../ui/dom';

/** Libellés de touches (adaptés à la disposition du clavier quand c'est possible). */
export const KEYS = { left: 'A', right: 'D', parry: 'Espace', skill: 'E', potion: 'R' };

export async function detectLayout(): Promise<void> {
  try {
    const kb = (navigator as unknown as { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard;
    if (!kb) return;
    const map = await kb.getLayoutMap();
    const a = map.get('KeyA');
    const d = map.get('KeyD');
    if (a) KEYS.left = a.toUpperCase();
    if (d) KEYS.right = d.toUpperCase();
  } catch {
    /* indisponible : libellés QWERTY */
  }
}

// ===========================================================================
// HUD de combat
// ===========================================================================

export class CombatHud {
  readonly el: HTMLElement;
  private hpFill: HTMLElement;
  private hpLag: HTMLElement;
  private hpText: HTMLElement;
  private hpBox: HTMLElement;
  private btns: Record<TurnAction, { el: HTMLElement; cd: HTMLElement; sub: HTMLElement }>;
  private apBox: HTMLElement;
  private turnBox: HTMLElement;
  private boss: HTMLElement;
  private bossFill: HTMLElement;
  private bossLag: HTMLElement;
  private bossShield: HTMLElement;
  private bossName: HTMLElement;
  private bossCast: HTMLElement;
  private title: HTMLElement;
  private callouts: HTMLElement;
  private party: HTMLElement;
  private lagHp = 1;
  private lagBoss = 1;
  /** Bouton de vitesse des combats ×1 / ×2 (D15, lot 5.4). */
  speedBtn: HTMLButtonElement;
  private lastHp = -1;

  setSpeed(fast: boolean): void {
    this.speedBtn.textContent = fast ? '×2' : '×1';
    this.speedBtn.setAttribute('aria-pressed', String(fast));
    this.speedBtn.classList.toggle('on', fast);
  }

  constructor(onCmd: (c: TurnCommand) => void) {
    const mk = (id: TurnAction, label: string, key: string, icon: string, title: string) => {
      const cd = h('i', { class: 'cd' });
      const sub = h('small');
      const cost = id === 'end' ? 0 : TURN.cost[id];
      const el = h(
        'button',
        { class: `dg-btn b-${id}`, title: `${title} (${key})`, onpointerdown: (e: Event) => (e.preventDefault(), onCmd({ t: id })) },
        cd,
        glyph(icon, '#f6dc98'),
        h('span', { class: 'lbl' }, label),
        h('kbd', null, key),
        cost ? h('span', { class: 'pa' }, '◆'.repeat(cost)) : null,
        sub,
      );
      return { el, cd, sub };
    };
    this.btns = {
      strike: mk('strike', 'Frapper', '1', 'crossed-swords', 'Frapper la cible : 1 PA'),
      guard: mk('guard', 'Garde', '2', 'shield-reflect', 'Garde : 1 PA, absorbe un coup (paré si or, moitié si rouge ou violet ; ne gardez pas contre le Regard bleu)'),
      break: mk('break', 'Briser', '3', 'hammer-drop', 'Briser : 2 PA, coup puissant qui interrompt une attaque lourde ou une canalisation, ×3 contre les boucliers, brise l’armure'),
      skill: mk('skill', 'Tempête', '4', 'sword-spin', `Tempête d’acier : 2 PA, frappe tous les ennemis, recharge ${TURN.skillCd} tours`),
      potion: mk('potion', 'Potion', '5', 'health-potion', 'Potion : 1 PA, rend 40 % des PV'),
      end: mk('end', 'Fin du tour', 'Espace', 'hourglass', 'Terminer le tour : les ennemis agissent'),
    };
    this.apBox = h('div', { class: 'dg-ap', 'aria-label': 'Points d’action' });
    this.turnBox = h('div', { class: 'dg-turn' });
    this.hpFill = h('i', { class: 'fill' });
    this.hpLag = h('i', { class: 'lag' });
    this.hpText = h('span', { class: 'txt' });
    this.hpBox = h('div', { class: 'dg-hp' }, this.hpLag, this.hpFill, this.hpText);
    const b = this.btns;
    this.speedBtn = h('button', { class: 'dg-speed', title: 'Vitesse des combats (V)', 'aria-pressed': 'false' }, '×1');
    const bar = h('div', { class: 'dg-hud' }, h('div', { class: 'dg-hprow' }, this.hpBox, this.apBox, this.turnBox, this.speedBtn), h('div', { class: 'dg-btns' }, b.strike.el, b.guard.el, b.break.el, b.skill.el, b.potion.el, b.end.el));
    this.bossFill = h('i', { class: 'fill' });
    this.bossLag = h('i', { class: 'lag' });
    this.bossShield = h('i', { class: 'shield' });
    this.bossName = h('div', { class: 'bname' });
    this.bossCast = h('div', { class: 'bcast' });
    this.boss = h('div', { class: 'dg-boss hidden' }, this.bossName, h('div', { class: 'bbar' }, this.bossLag, this.bossFill, this.bossShield, h('b', { class: 'mark', style: 'left:60%' })), this.bossCast);
    this.title = h('div', { class: 'dg-title' });
    this.callouts = h('div', { class: 'dg-callouts' });
    this.party = h('div', { class: 'dg-party' });
    this.el = h('div', { class: 'dg-combat' }, this.title, this.boss, this.callouts, this.party, bar);
  }

  setTitle(text: string, sub = ''): void {
    this.title.replaceChildren(h('div', { class: 't' }, text), sub ? h('div', { class: 's' }, sub) : '');
    animate(this.title, [{ opacity: 0, transform: 'translate(-50%, -10px)' }, { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.12 }, { opacity: 1, offset: 0.75 }, { opacity: 0, transform: 'translate(-50%, 0)' }], { duration: 2600, fill: 'forwards' });
  }

  callout(text: string, kind: 'phase' | 'info' | 'bad' | 'good' = 'info'): void {
    const dur = kind === 'phase' ? 3200 : 2200;
    if (!this.boss.classList.contains('hidden') && !this.boss.classList.contains('dead')) {
      // combat de boss : l'annonce prend la place du nom dans la barre du haut, le temps de sa lecture — le boss
      // occupe tout le centre de l'écran, une annonce ailleurs serait écrite sur lui (A9)
      for (const old of this.boss.querySelectorAll('.bcall')) old.remove();
      const call = h('div', { class: `bcall ${kind}` }, text);
      this.boss.append(call);
      void animate(this.bossName, [{ opacity: 1 }, { opacity: 0, offset: 0.06 }, { opacity: 0, offset: 0.9 }, { opacity: 1 }], { duration: dur });
      animate(call, [{ opacity: 0, transform: 'translate(-50%, 4px)' }, { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.08 }, { opacity: 1, offset: 0.86 }, { opacity: 0 }], { duration: dur, easing: 'ease-out' }).then(() => call.remove());
      return;
    }
    const el = h('div', { class: `dg-callout ${kind}` }, text);
    this.callouts.append(el);
    animate(el, [{ opacity: 0, transform: 'scale(0.8)' }, { opacity: 1, transform: 'scale(1.04)', offset: 0.1 }, { opacity: 1, transform: 'scale(1)', offset: 0.8 }, { opacity: 0 }], { duration: dur, easing: 'ease-out' }).then(() => el.remove());
  }

  setBoss(e: EnemyView | null): void {
    if (!e) {
      this.boss.classList.add('hidden');
      return;
    }
    const def = ENEMIES[e.id];
    this.boss.classList.remove('hidden');
    const marks = def.boss?.phases.map((p) => `<b class="mark" style="left:${p.at * 100}%"></b>`).join('') ?? '';
    this.boss.querySelector('.bbar')!.querySelectorAll('.mark').forEach((m) => m.remove());
    this.boss.querySelector('.bbar')!.insertAdjacentHTML('beforeend', marks);
    this.bossName.replaceChildren(h('span', null, def.name), h('small', null, def.boss?.title ?? ''));
  }

  update(view: CombatView, localId: string, dt: number): void {
    const me = view.heroes.find((x) => x.id === localId);
    if (me) {
      const k = Math.max(0, me.hp / me.hpMax);
      this.hpFill.style.width = `${k * 100}%`;
      this.lagHp = Math.max(k, this.lagHp - dt * 0.35);
      if (this.lagHp < k) this.lagHp = k;
      this.hpLag.style.width = `${this.lagHp * 100}%`;
      this.hpText.textContent = `${formatNumber(Math.ceil(me.hp))} / ${formatNumber(me.hpMax)}`;
      this.hpBox.classList.toggle('low', k < 0.3);
      this.hpBox.classList.toggle('poison', me.poisoned);
      if (this.lastHp >= 0 && me.hp < this.lastHp - me.hpMax * 0.02) animate(this.hpBox, [{ transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 180 });
      this.lastHp = me.hp;
      const tv = view as TurnView;
      if (tv.apMax !== undefined) this.updateTurn(tv);
      this.el.classList.toggle('down', !me.alive);
    }
    // boss
    const boss = view.enemies.find((e) => ENEMIES[e.id]?.boss);
    if (boss) {
      if (this.boss.classList.contains('hidden')) this.setBoss(boss);
      const k = Math.max(0, boss.hp / boss.hpMax);
      this.bossFill.style.width = `${k * 100}%`;
      this.lagBoss = Math.max(k, this.lagBoss - dt * 0.25);
      this.bossLag.style.width = `${this.lagBoss * 100}%`;
      this.bossShield.style.width = boss.shield > 0 ? `${(boss.shield / Math.max(1, boss.shieldMax)) * 100}%` : '0';
      const tvb = (view as TurnView).enemies?.find((e) => e.uid === boss.uid) as TurnView['enemies'][number] | undefined;
      const it = !boss.cast && tvb?.intent && (view as TurnView).phase !== 'over' ? tvb.intent : null;
      const weak = tvb?.weak ? ` · Faible : ${tvb.weak}` : '';
      const dmg = it && it.kind !== 'channel' && it.kind !== 'stunned' ? ` · ${it.hits > 1 ? `${it.hits} × ${Math.round(it.dmg / it.hits)}` : it.dmg}` : '';
      this.bossCast.textContent = boss.cast ? boss.cast.name : it ? `◆ ${it.name}${dmg} · ${INTENT_HINT[it.kind]}${weak}` : '';
      this.bossCast.style.color = it ? INTENT_COLOR[it.kind] : '';
      this.boss.classList.toggle('dead', !boss.alive);
    }
    this.renderParty(view.heroes.filter((x) => x.id !== localId));
  }

  private renderParty(others: HeroView[]): void {
    if (!others.length) {
      if (this.party.childElementCount) this.party.replaceChildren();
      return;
    }
    if (this.party.childElementCount !== others.length) this.party.replaceChildren(...others.map(() => h('div', { class: 'pf' }, h('span'), h('div', { class: 'pbar' }, h('i')))));
    others.forEach((o, i) => {
      const el = this.party.children[i] as HTMLElement;
      (el.firstChild as HTMLElement).textContent = o.name + (o.alive ? '' : ' — à terre');
      ((el.lastChild as HTMLElement).firstChild as HTMLElement).style.width = `${Math.max(0, o.hp / o.hpMax) * 100}%`;
      el.classList.toggle('down', !o.alive);
    });
  }

  private updateTurn(v: TurnView): void {
    const b = this.btns;
    const mine = v.phase === 'player' && !v.busy && v.outcome === 'running';
    const can = (a: TurnAction) => mine && (a === 'end' || (v.ap >= (a === 'guard' ? v.guardCost ?? TURN.cost.guard : TURN.cost[a as Exclude<TurnAction, 'end'>]) && (a !== 'skill' || v.skillCd <= 0) && (a !== 'potion' || v.potions > 0) && (a !== 'guard' || v.guard < TURN.guardMax)));
    for (const k of Object.keys(b) as TurnAction[]) b[k].el.classList.toggle('disabled', !can(k));
    b.skill.cd.style.height = `${(v.skillCd / TURN.skillCd) * 100}%`;
    b.skill.sub.textContent = v.skillCd > 0 ? `${v.skillCd} t.` : '';
    b.potion.sub.textContent = `×${v.potions}`;
    b.guard.sub.textContent = v.guard ? `×${v.guard}` : '';
    b.guard.el.classList.toggle('active', v.guard > 0);
    b.end.el.classList.toggle('ready', mine && v.ap === 0);
    const pips = `${v.ap}/${v.apMax}`;
    if (this.apBox.dataset.k !== pips + v.phase) {
      this.apBox.dataset.k = pips + v.phase;
      this.apBox.replaceChildren(...Array.from({ length: Math.max(v.apMax, v.ap) }, (_, i) => h('i', { class: i < v.ap ? 'on' : '' })), h('span', null, 'PA'));
    }
    this.turnBox.textContent = v.phase === 'enemy' ? 'Tour ennemi…' : `Tour ${v.turn}`;
    this.turnBox.classList.toggle('enemy', v.phase === 'enemy');
  }

  flashButton(id: TurnAction): void {
    animate(this.btns[id].el, [{ transform: 'scale(0.9)', filter: 'brightness(2)' }, { transform: 'scale(1)', filter: 'brightness(1)' }], { duration: 220, easing: EASE.outBack });
  }

  reset(): void {
    this.lagHp = 1;
    this.lagBoss = 1;
    this.lastHp = -1;
    this.boss.classList.add('hidden');
    this.callouts.replaceChildren();
  }
}

// ===========================================================================
// Carte de l'expédition
// ===========================================================================

export interface MapOptions {
  onPick: (id: number) => void;
  onLeave: () => void;
  /** Statut d'équipe (coopération) : votes par nœud. */
  votes?: Record<number, string[]>;
  /** En coopération, seul l'hôte valide : message d'attente. */
  note?: string;
  actName: string;
  hpFrac: number;
  potions: number;
  blessings: string[];
  /** Malédictions volontaires (avant la première salle) : prise / retrait. */
  onCurse?: (id: string) => void;
}

// ===========================================================================
// Coffre d'expédition (lot 4.2, D23)
// ===========================================================================

/** Pastille du coffre d'expédition, toujours visible pendant l'expédition. */
export function chestBadge(pts: number, endlessFloors: number | null = null): HTMLElement {
  const r = chestRarity(pts);
  const nx = nextChestTier(pts);
  const def = RARITIES[r];
  const lo = CHEST_TIERS[r];
  const frac = nx ? (pts - lo) / (CHEST_TIERS[r + 1] - lo) : 1;
  return h(
    'div',
    { class: 'dg-chest', style: `--rc:${def.color}`, title: 'Coffre d’expédition : il monte de rareté à chaque salle franchie. Rentrez pour le garder ; si vous tombez, il est perdu.' },
    glyph('locked-chest', def.color),
    h('div', { class: 'dgc-txt' }, h('span', null, 'Coffre d’expédition'), h('b', null, def.name)),
    h('div', { class: 'dgc-bar' }, h('i', { style: `width:${Math.round(frac * 100)}%` })),
    h('small', null, nx ? `${RARITIES[nx.rarity].name} dans ${nx.need} pt${nx.need > 1 ? 's' : ''}` : 'Rareté maximale'),
    endlessFloors !== null ? h('small', { class: 'dgc-depth' }, `Profondeur : ${endlessFloors} étage${endlessFloors > 1 ? 's' : ''}`) : null,
  );
}

/** Paliers du coffre (points requis par rareté), affichés tels qu'ils sont dans le code (D6). */
export function chestTiers(pts: number): HTMLElement {
  const r = chestRarity(pts);
  return h(
    'div',
    { class: 'dg-tiers' },
    ...CHEST_TIERS.map((t, i) => h('span', { class: i <= r ? 'on' : '', style: `--rc:${RARITIES[i].color}` }, h('b', null, RARITIES[i].name), `${t} pt${t > 1 ? 's' : ''}`)),
  );
}

export function mapView(run: RunState, o: MapOptions): HTMLElement {
  const W = 760;
  const H = 520;
  const pos = (n: RunNode) => {
    const row = run.map.nodes.filter((x) => x.floor === n.floor);
    const x = row.length === 1 ? W / 2 : 140 + (n.col / (row.length - 1)) * (W - 280);
    const y = H - 50 - (n.floor / (run.map.floors - 1)) * (H - 100);
    return { x, y };
  };
  const reach = new Set(reachable(run).map((n) => n.id));
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'dg-map-svg');
  for (const n of run.map.nodes) {
    const a = pos(n);
    for (const id of n.next) {
      const b = pos(run.map.nodes[id]);
      const path = document.createElementNS(svgNS, 'path');
      const midY = (a.y + b.y) / 2;
      path.setAttribute('d', `M${a.x},${a.y} C${a.x},${midY} ${b.x},${midY} ${b.x},${b.y}`);
      const walked = run.cleared.includes(n.id) && (run.cleared.includes(id) || run.at === id);
      const open = run.at === n.id && reach.has(id);
      path.setAttribute('class', `link${walked ? ' walked' : ''}${open ? ' open' : ''}`);
      svg.append(path);
    }
  }
  const wrap = h('div', { class: 'dg-map-nodes' });
  for (const n of run.map.nodes) {
    const p = pos(n);
    const info = NODE_INFO[n.kind];
    const can = reach.has(n.id);
    const done = run.cleared.includes(n.id);
    const cur = run.at === n.id;
    const votes = o.votes?.[n.id];
    const el = h(
      'button',
      {
        class: `dg-node k-${n.kind}${can ? ' can' : ''}${done ? ' done' : ''}${cur ? ' cur' : ''}`,
        style: `left:${(p.x / W) * 100}%;top:${(p.y / H) * 100}%;--nc:${info.color}`,
        title: `${info.name} — ${info.text}`,
        disabled: !can,
        onclick: () => {
          if (!can) return;
          audio.uiClick();
          o.onPick(n.id);
        },
      },
      glyph(info.icon, can || cur ? info.color : '#6d6458'),
      h('span', { class: 'nl' }, info.name),
      votes?.length ? h('span', { class: 'votes' }, votes.join(', ')) : null,
    );
    wrap.append(el);
  }
  const hpPct = Math.round(o.hpFrac * 100);
  const side = h(
    'div',
    { class: 'dg-runinfo panel' },
    h('h3', null, o.actName),
    h('div', { class: 'ri-row' }, h('span', null, 'Points de vie'), h('div', { class: 'ri-hp' }, h('i', { style: `width:${hpPct}%` })), h('b', null, `${hpPct} %`)),
    h('div', { class: 'ri-row' }, h('span', null, 'Potions'), h('b', null, `×${o.potions}`)),
    o.blessings.length ? h('div', { class: 'ri-bless' }, h('span', null, 'Bénédictions'), ...o.blessings.map((b) => h('em', null, b))) : null,
    h('h4', { class: 'ri-sec' }, 'Coffre d’expédition'),
    chestTiers(run.chestPts),
    h('p', { class: 'small muted' }, `${run.chestPts} pt${run.chestPts > 1 ? 's' : ''}. Combat +1, élite +2, trésor +1, gardien +3. Perdu si vous tombez.`),
    o.onCurse && run.at < 0 && run.depthBase === 0
      ? h(
          'div',
          { class: 'ri-curses' },
          h('h4', { class: 'ri-sec' }, 'Malédictions (+1 pt chacune)'),
          ...CURSES.map((c) => {
            const on = run.curses.includes(c.id);
            return h('button', { class: `ri-curse${on ? ' on' : ''}`, 'aria-pressed': on ? 'true' : 'false', onclick: () => o.onCurse!(c.id) }, h('b', null, c.name), h('span', null, c.text));
          }),
        )
      : run.curses.length
        ? h('div', { class: 'ri-bless' }, h('span', null, 'Malédictions'), ...run.curses.map((id) => h('em', null, CURSES.find((c) => c.id === id)?.name ?? id)))
        : null,
    h('p', { class: 'small muted ri-surprise' }, 'Surprises d’une salle de combat : ', SURPRISES.map((x) => `${x.name}\u00a0${String(Math.round(x.rate * 1000) / 10).replace('.', ',')}\u00a0%`).join(' · '), '.'),
    o.note ? h('p', { class: 'small gold' }, o.note) : null,
    h('button', { class: 'btn ghost small', onclick: () => o.onLeave() }, run.at >= 0 ? 'Rentrer avec le coffre' : 'Quitter l’expédition'),
  );
  const legend = h('div', { class: 'dg-legend' }, ...(['fight', 'elite', 'shrine', 'treasure', 'rest', 'boss'] as const).map((k) => h('span', null, glyph(NODE_INFO[k].icon, NODE_INFO[k].color), NODE_INFO[k].name)));
  const board = h('div', { class: 'dg-board' }, svg, wrap);
  return h('div', { class: 'dg-map' }, h('div', { class: 'dg-map-inner' }, h('div', { class: 'dg-map-head' }, h('h2', null, 'Choisissez votre route'), legend), board), side);
}

// ===========================================================================
// Fenêtres
// ===========================================================================

export interface ModalAction {
  label: string;
  primary?: boolean;
  onClick: () => void;
  disabled?: boolean;
}

export function dgModal(title: string, body: (HTMLElement | string | null)[], actions: ModalAction[], cls = ''): HTMLElement {
  const box = h(
    'div',
    { class: `dg-modal panel ${cls}` },
    h('h2', null, title),
    h('div', { class: 'dg-modal-body' }, ...body.filter((x): x is HTMLElement | string => x !== null)),
    h('div', { class: 'dg-modal-actions' }, ...actions.map((a) => h('button', { class: `btn${a.primary ? ' primary' : ''}`, disabled: !!a.disabled, onclick: () => (audio.uiClick(), a.onClick()) }, a.label))),
  );
  const layer = h('div', { class: 'dg-modal-layer' }, box);
  animate(box, [{ opacity: 0, transform: 'translateY(16px) scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: EASE.outBack });
  return layer;
}

/** Carte de choix (sanctuaire, feu de camp). */
export function choiceCard(title: string, text: string, onClick: () => void, pact = false): HTMLElement {
  return h('button', { class: `dg-choice${pact ? ' pact' : ''}`, onclick: () => (audio.uiClick(), onClick()) }, h('b', null, title), h('span', null, text), pact ? h('em', null, 'Pacte') : null);
}

/** Butin d'une salle : monnaies + objets (tuiles cliquables). */
export function lootView(currencies: Partial<Record<CurrencyId, number>>, xp: number, items: Item[], recycled: Item[], onItem: (it: Item) => void): HTMLElement {
  const chips = h('div', { class: 'dg-loot-cur' }, ...(Object.entries(currencies) as [CurrencyId, number][]).filter(([, v]) => v > 0).map(([k, v]) => currencyChip(k, v, { plus: true })), xp > 0 ? h('span', { class: 'cost xp' }, `+${formatNumber(xp)} XP`) : null);
  const tiles = h(
    'div',
    { class: 'dg-loot-items' },
    ...items.map((it, i) => {
      const t = h('button', { class: `tile r${it.rarity}`, title: it.name, onclick: () => onItem(it) }, h('img', { src: iconDataUrl(specForItem(it), 96), alt: '' }), h('span', { class: 't-lvl' }, String(it.ilvl)));
      const cap = h('div', { class: `dg-loot-name r${it.rarity}` }, it.name, h('small', null, RARITIES[it.rarity].name));
      const cell = h('div', { class: 'dg-loot-cell' }, t, cap);
      animate(cell, [{ opacity: 0, transform: 'translateY(12px) scale(0.8)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 200 + i * 140, easing: EASE.outBack, fill: 'backwards' });
      return cell;
    }),
  );
  const note = recycled.length ? h('p', { class: 'small muted' }, `Sac plein : ${recycled.map((r) => r.name).join(', ')} recyclé(s) automatiquement.`) : null;
  return h('div', { class: 'dg-loot' }, chips, items.length ? tiles : null, note);
}

/** Carte du tutoriel : apparaît une seule fois par notion. */
export function tipCard(title: string, text: string, color: string, onOk: () => void): HTMLElement {
  const el = h('div', { class: 'dg-tip panel', style: `--tc:${color}` }, h('b', null, title), h('p', null, text), h('button', { class: 'btn small', onclick: () => onOk() }, 'Compris'));
  animate(el, [{ opacity: 0, transform: 'translateX(20px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE.outBack });
  return el;
}
