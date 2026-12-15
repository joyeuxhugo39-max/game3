/**
 * DungeonMode — l'expédition en solo : carte → salle → combat → butin → …
 * → gardien. La simulation tourne ici ; le rendu (ArenaRenderer) et l'UI
 * (dungeonUI) sont partagés avec la coopération.
 */
import { audio } from '../audio/AudioManager';
import { ACTS, Rarity } from '../config/gameConfig';
import { secureSeed, secureU32 } from '../core/rng';
import { ACT_COMBAT, ENEMIES } from '../combat/content';
import { CombatEvent, CombatSim, CombatView, HeroCommand, HeroInit, WeaponStyle } from '../combat/CombatSim';
import { applyBlessing, BLESSINGS, bossOf, computeReward, depthScale, encounterFor, newRun, RunNode, RunState, rewardItems } from '../combat/DungeonRun';
import type { Game } from '../game/Game';
import type { Item } from '../loot/LootEngine';
import { ArenaRenderer, TELE } from '../render/ArenaRenderer';
import type { HallScene } from '../render/HallScene';
import { renderIcon, specForItem, weaponSprite } from '../render/ItemIcons';
import type { Renderer } from '../render/Renderer';
import { animate, h } from '../ui/dom';
import { itemCard } from '../ui/ItemCard';
import { itemActions } from '../ui/panels';
import { compare } from '../game/EquipmentSystem';
import type { UI } from '../ui/UI';
import { choiceCard, CombatHud, dgModal, KEYS, lootView, mapView, tipCard } from './dungeonUI';

export function weaponStyle(game: Game): WeaponStyle {
  const w = game.profile.equipped.weapon;
  if (!w) return 'melee';
  if (w.category === 'bow') return 'ranged';
  if (w.category === 'staff') return 'magic';
  return 'melee';
}

export function heroLook(game: Game, trim = '#d6a44c') {
  const eq = game.profile.equipped;
  return {
    weapon: eq.weapon ? weaponSprite(specForItem(eq.weapon), 128) : null,
    shield: eq.offhand ? renderIcon(specForItem(eq.offhand), 96) : null,
    trim,
  };
}

export function heroInit(game: Game, id: string, extra: Partial<HeroInit> = {}): HeroInit {
  return { id, name: game.profile.name, stats: game.stats, style: weaponStyle(game), ...extra };
}

type Phase = 'off' | 'map' | 'intro' | 'combat' | 'after' | 'modal';

export class DungeonMode {
  readonly arena: ArenaRenderer;
  readonly hud: CombatHud;
  private layer: HTMLElement;
  private run: RunState | null = null;
  private sim: CombatSim | null = null;
  private node: RunNode | null = null;
  private phase: Phase = 'off';
  private endTimer = 0;
  private timeScale = 1;
  private tipOpen: { id: string; el: HTMLElement; until: number } | null = null;
  private fightClock = 0;
  readonly localId = 'local';

  constructor(
    private readonly game: Game,
    private readonly ui: UI,
    private readonly renderer: Renderer,
    private readonly scene: HallScene,
    private readonly onExit: () => void,
    stage: HTMLElement,
  ) {
    this.arena = new ArenaRenderer(renderer);
    this.arena.localId = this.localId;
    this.arena.skillKey = KEYS.skill;
    this.hud = new CombatHud((c) => this.command(c));
    this.arena.onCallout = (t, k) => this.hud.callout(t, k);
    this.layer = h('div', { class: 'dg-layer' });
    window.addEventListener('keydown', (e) => this.onKey(e));
    stage.addEventListener('pointerdown', (e) => this.onPointer(e));
  }

  get active(): boolean {
    return this.phase !== 'off';
  }

  // =========================================================================
  // Entrée / sortie
  // =========================================================================

  async enter(act: number): Promise<void> {
    if (this.active) return;
    const g = this.game;
    this.ui.closePanel();
    this.ui.setMode('dungeon');
    await this.fade(true);
    const potions = 3 + (g.stats.powers.includes('pilgrim') ? 1 : 0);
    this.run = newRun(secureSeed(), act, potions);
    this.scene.setAmbient(ACTS[act - 1].ambient);
    this.scene.setArena(this.arena);
    this.arena.reset();
    this.arena.setLook(this.localId, heroLook(g));
    // vue d'attente : le héros seul dans la salle
    this.arena.view = this.idleView();
    this.ui.root.append(this.layer);
    this.layer.replaceChildren(this.hud.el);
    this.hud.el.classList.add('idle');
    audio.startAmbience(act === 4 ? 'abyss' : 'dungeon');
    this.phase = 'map';
    await this.fade(false);
    this.showMap();
  }

  async leave(): Promise<void> {
    if (!this.active) return;
    this.phase = 'off';
    await this.fade(true);
    this.sim = null;
    this.run = null;
    this.layer.remove();
    this.scene.setArena(null);
    this.arena.reset();
    this.ui.setMode('hall');
    this.ui.setCinematic(false);
    audio.startAmbience('hall');
    this.onExit();
    await this.fade(false);
  }

  private fadeEl: HTMLElement | null = null;
  private async fade(toBlack: boolean): Promise<void> {
    if (!this.fadeEl) {
      this.fadeEl = h('div', { class: 'dg-fade' });
      document.body.append(this.fadeEl);
    }
    await animate(this.fadeEl, toBlack ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: toBlack ? 420 : 520, fill: 'forwards', easing: 'ease-in-out' });
  }

  private idleView(): CombatView {
    const g = this.game;
    const hpMax = g.stats.hpMax;
    return {
      time: 0,
      act: this.run?.act ?? 1,
      outcome: 'running',
      darken: false,
      enemies: [],
      hazards: [],
      heroes: [{ id: this.localId, name: g.profile.name, style: weaponStyle(g), lane: 1, hp: hpMax * (this.run?.hpFrac ?? 1), hpMax, alive: true, potions: this.run?.potions ?? 3, skillLeft: 0, skillCd: 7, parryLeft: 0, parrying: false, rooted: false, invuln: false, poisoned: false, atkProgress: 0 }],
    };
  }

  // =========================================================================
  // Carte
  // =========================================================================

  private showMap(): void {
    const run = this.run!;
    this.phase = 'map';
    this.hud.el.classList.add('idle');
    this.arena.view = this.idleView();
    const blessings = run.blessings.map((id) => BLESSINGS.find((b) => b.id === id)?.name ?? id);
    const el = mapView(run, {
      actName: `${ACTS[run.act - 1].name} — ${ACTS[run.act - 1].tier}`,
      hpFrac: run.hpFrac,
      potions: run.potions,
      blessings,
      onPick: (id) => this.enterNode(id),
      onLeave: () => this.confirmLeave(),
    });
    this.setOverlay(el);
  }

  private overlay: HTMLElement | null = null;
  private setOverlay(el: HTMLElement | null): void {
    const old = this.overlay;
    this.overlay = el;
    if (old) animate(old, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).then(() => old.remove());
    if (el) {
      this.layer.append(el);
      animate(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
    }
  }

  private confirmLeave(): void {
    const run = this.run;
    if (!run) return;
    this.setOverlay(
      dgModal(
        'Abandonner l’expédition ?',
        ['Le butin déjà obtenu est conservé. La progression de cette expédition est perdue.'],
        [
          { label: 'Continuer', onClick: () => (this.phase === 'combat' ? this.setOverlay(null) : this.showMap()) },
          {
            label: 'Abandonner',
            primary: true,
            onClick: () => {
              this.game.endRun(run.act, run.at >= 0 ? run.map.nodes[run.at].floor : 0, false);
              this.setOverlay(null);
              void this.leave();
            },
          },
        ],
      ),
    );
  }

  private enterNode(id: number): void {
    const run = this.run!;
    const node = run.map.nodes[id];
    run.at = id;
    this.node = node;
    switch (node.kind) {
      case 'fight':
      case 'elite':
      case 'boss':
        this.setOverlay(null);
        void this.startCombat(node);
        break;
      case 'shrine':
        this.showShrine(node);
        break;
      case 'rest':
        this.showRest(node);
        break;
      case 'treasure':
        this.showTreasure(node);
        break;
    }
  }

  private clearNode(node: RunNode): void {
    const run = this.run!;
    if (!run.cleared.includes(node.id)) run.cleared.push(node.id);
  }

  // =========================================================================
  // Salles sans combat
  // =========================================================================

  private showShrine(node: RunNode): void {
    const run = this.run!;
    const pool = BLESSINGS.filter((b) => !run.blessings.includes(b.id));
    const a = pool.splice(secureU32() % pool.length, 1)[0];
    const b = pool[secureU32() % pool.length];
    const pick = (id: string) => {
      applyBlessing(run, id);
      this.clearNode(node);
      audio.unlock2();
      this.showMap();
    };
    const cards = h('div', { class: 'dg-choices' }, ...[a, b].filter(Boolean).map((x) => choiceCard(x.name, x.text, () => pick(x.id), x.pact)));
    this.setOverlay(dgModal('Sanctuaire', ['Une seule bénédiction peut être reçue ici. Elle dure jusqu’à la fin de l’expédition.', cards], [{ label: 'Ignorer', onClick: () => (this.clearNode(node), this.showMap()) }]));
  }

  private showRest(node: RunNode): void {
    const run = this.run!;
    const done = () => {
      this.clearNode(node);
      audio.heal();
      this.showMap();
    };
    const cards = h(
      'div',
      { class: 'dg-choices' },
      choiceCard('Se reposer', `Rend 50 % des PV (actuellement ${Math.round(run.hpFrac * 100)} %).`, () => ((run.hpFrac = Math.min(1, run.hpFrac + 0.5)), done())),
      choiceCard('Préparer une potion', `+1 potion (actuellement ${run.potions}).`, () => (run.potions++, done())),
    );
    this.setOverlay(dgModal('Feu de camp', ['Les braises crépitent. Un seul choix avant de repartir.', cards], []));
  }

  private showTreasure(node: RunNode): void {
    const run = this.run!;
    const r = computeReward({ act: run.act, floor: node.floor, kind: 'treasure', playerLevel: this.game.profile.level, lootMult: run.lootMult, goldFind: this.game.stats.goldFind, firstKill: false, u32: secureU32 });
    const items = rewardItems(r, run.act);
    const res = this.game.grantLoot(r.currencies, r.xp, items);
    this.track(r.currencies, r.xp, res.kept);
    this.clearNode(node);
    audio.coins(6);
    this.celebrate(items);
    this.setOverlay(dgModal('Trésor', [lootView(r.currencies, r.xp, res.kept, res.recycled, (it) => this.inspect(it))], [{ label: 'Continuer', primary: true, onClick: () => this.showMap() }], 'loot'));
  }

  private track(cur: Partial<Record<string, number>>, xp: number, items: Item[]): void {
    const run = this.run!;
    for (const [k, v] of Object.entries(cur)) (run.gained as Record<string, number>)[k] = ((run.gained as Record<string, number>)[k] ?? 0) + (v ?? 0);
    run.xp += xp;
    run.items.push(...items);
  }

  private celebrate(items: Item[]): void {
    const best = items.reduce((m, it) => Math.max(m, it.rarity), -1);
    if (best >= Rarity.Rare) audio.burst(best);
    if (best >= Rarity.Epic) this.renderer.flash(best >= Rarity.Legendary ? '#ffd76a' : '#b552ff', 0.25, 3);
  }

  private inspect(item: Item): void {
    const card = itemCard(item, { compare: compare(this.game.profile, item), actions: itemActions(this.ui, item, 'inventory'), playerLevel: this.game.profile.level });
    const layer = h('div', { class: 'dg-inspect', onclick: (e: Event) => e.target === layer && layer.remove() }, card);
    this.layer.append(layer);
    animate(card, [{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 220 });
    // équiper depuis la carte : la vue du héros est mise à jour
    card.addEventListener('click', () => setTimeout(() => this.arena.setLook(this.localId, heroLook(this.game)), 50));
  }

  // =========================================================================
  // Combat
  // =========================================================================

  private async startCombat(node: RunNode): Promise<void> {
    const run = this.run!;
    const g = this.game;
    const seed = secureSeed();
    const enc = encounterFor(run, node, seed);
    this.sim = new CombatSim({
      seed,
      act: run.act,
      encounter: enc,
      heroes: [heroInit(g, this.localId, { hpFrac: run.hpFrac, potions: run.potions, mods: run.mods, lane: 1 })],
      depthScale: depthScale(node.floor),
    });
    this.arena.reset();
    this.arena.setLook(this.localId, heroLook(g));
    this.hud.reset();
    this.hud.el.classList.remove('idle');
    this.fightClock = 0;
    this.endTimer = 0;
    this.arena.consume(this.sim.drainEvents(), this.sim.view());
    if (node.kind === 'boss') {
      this.phase = 'intro';
      await this.bossIntro(run.act);
    }
    const label = node.kind === 'elite' ? 'Élite' : node.kind === 'boss' ? '' : 'Combat';
    if (label) this.hud.setTitle(label, `Étage ${node.floor + 1} / ${run.map.floors}`);
    this.phase = 'combat';
    this.tutorial('move');
  }

  private async bossIntro(act: number): Promise<void> {
    const def = bossOf(act);
    this.ui.setCinematic(true);
    audio.duckMusic(0.5, 3);
    audio.thud(1.6);
    audio.reverseSwell(1.4);
    this.renderer.camera.addTrauma(0.5);
    const el = h(
      'div',
      { class: 'dg-bossintro' },
      h('small', null, def.boss!.title),
      h('h1', null, def.name),
      h('p', null, def.boss!.intro),
      h('div', { class: 'hint' }, def.boss!.hint),
    );
    this.layer.append(el);
    await animate(el, [{ opacity: 0, letterSpacing: '0.6em', filter: 'blur(8px)' }, { opacity: 1, letterSpacing: '0.12em', filter: 'blur(0)' }], { duration: 900, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
    await new Promise((r) => setTimeout(r, 2400));
    await animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
    el.remove();
    this.ui.setCinematic(false);
  }

  command(c: HeroCommand): void {
    if (this.phase !== 'combat' || !this.sim) return;
    const ok = this.sim.command(this.localId, c);
    if (ok) {
      if (c.t === 'parry') this.hud.flashButton('parry');
      if (c.t === 'skill') this.hud.flashButton('skill');
      if (c.t === 'potion') this.hud.flashButton('potion');
      // le tutoriel se ferme quand le joueur fait le bon geste
      if (this.tipOpen && ((this.tipOpen.id === 'parry' && c.t === 'parry') || (this.tipOpen.id === 'dodge' && (c.t === 'lane' || c.t === 'goto')) || (this.tipOpen.id === 'channel' && c.t === 'skill') || (this.tipOpen.id === 'punish' && (c.t === 'lane' || c.t === 'goto')))) this.closeTip();
    } else if (c.t === 'potion' && this.sim.view().heroes[0]?.potions === 0) this.hud.callout('Plus de potions', 'bad');
  }

  update(dt: number): void {
    if (this.phase === 'off') return;
    this.hud.update(this.arena.view ?? this.idleView(), this.localId, dt);
    const sim = this.sim;
    if (!sim || (this.phase !== 'combat' && this.phase !== 'after')) return;
    if (this.tipOpen && performance.now() > this.tipOpen.until) this.closeTip();
    sim.update(dt * this.timeScale);
    this.fightClock += dt;
    const events = sim.drainEvents();
    const view = sim.view();
    this.arena.consume(events, view);
    this.watchTutorial(events, view);
    if (sim.outcome !== 'running' && this.phase === 'combat') {
      this.phase = 'after';
      this.endTimer = sim.outcome === 'victory' ? 1.4 : 2.2;
      this.closeTip();
      if (sim.outcome === 'victory') {
        audio.victory();
        this.hud.callout(this.node?.kind === 'boss' ? 'GARDIEN VAINCU' : 'VICTOIRE', 'good');
      }
    }
    if (this.phase === 'after') {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.phase = 'modal';
        this.onCombatEnd(sim.outcome === 'victory');
      }
    }
  }

  private onCombatEnd(victory: boolean): void {
    const run = this.run!;
    const node = this.node!;
    const sim = this.sim!;
    const sum = sim.summary()[0];
    run.hpFrac = Math.max(0.05, sum.hpFrac);
    run.potions = sum.potions;
    const g = this.game;
    if (!victory) {
      g.endRun(run.act, node.floor, false);
      this.showSummary(false);
      return;
    }
    this.clearNode(node);
    const firstKill = node.kind === 'boss' && g.firstBossKill(run.act);
    const cursedElite = sim.enemies.some((e) => e.elite === 'cursed');
    const r = computeReward({ act: run.act, floor: node.floor, kind: node.kind, playerLevel: g.profile.level, lootMult: run.lootMult, goldFind: g.stats.goldFind, firstKill, cursedElite, u32: secureU32 });
    const items = rewardItems(r, run.act);
    const res = g.grantLoot(r.currencies, r.xp, items);
    this.track(r.currencies, r.xp, res.kept);
    this.celebrate(items);
    if (node.kind === 'boss') {
      run.bossDown = true;
      run.over = true;
      g.bossDefeated(run.act, false);
      this.showSummary(true, r.currencies, r.xp, res.kept, res.recycled, firstKill);
      return;
    }
    const stats = h('p', { class: 'small muted' }, `Parades parfaites : ${sum.perfects} · Esquives : ${sum.dodges} · PV restants : ${Math.round(sum.hpFrac * 100)} %`);
    this.setOverlay(dgModal(node.kind === 'elite' ? 'Élite vaincue' : 'Victoire', [lootView(r.currencies, r.xp, res.kept, res.recycled, (it) => this.inspect(it)), stats], [{ label: 'Continuer', primary: true, onClick: () => this.showMap() }], 'loot'));
  }

  private showSummary(victory: boolean, cur: Partial<Record<string, number>> = {}, xp = 0, items: Item[] = [], recycled: Item[] = [], firstKill = false): void {
    const run = this.run!;
    const act = ACTS[run.act - 1];
    const body: (HTMLElement | string | null)[] = [];
    if (victory) {
      body.push(h('p', { class: 'gold' }, `${bossOf(run.act).name} est vaincu. Un Coffre de boss vous attend dans la salle des coffres.`));
      if (firstKill && run.act < ACTS.length) body.push(h('p', null, `Nouvel acte débloqué : ${ACTS[run.act].name} (${ACTS[run.act].tier}).`));
      body.push(lootView(cur as never, xp, items, recycled, (it) => this.inspect(it)));
    } else {
      body.push(h('p', null, 'Vous êtes tombé. Le butin obtenu pendant l’expédition est conservé.'));
      body.push(h('p', { class: 'small muted' }, conseil(this.game, run.act)));
    }
    const total = h('p', { class: 'small muted' }, `Total de l’expédition : ${run.items.length} objet(s), ${Math.round(run.gained.gold ?? 0)} or, ${run.xp} XP.`);
    body.push(total);
    this.setOverlay(
      dgModal(victory ? `${act.name} — Victoire` : 'Défaite', body, [
        {
          label: victory ? 'Ouvrir le Coffre de boss' : 'Retour à la salle',
          primary: true,
          onClick: () => {
            this.setOverlay(null);
            if (victory) this.ui.selectChest('boss');
            void this.leave();
          },
        },
      ], victory ? 'loot victory' : 'defeat'),
    );
  }

  // =========================================================================
  // Tutoriel progressif (une seule fois par notion)
  // =========================================================================

  private tutorial(id: string): boolean {
    const g = this.game;
    if (g.tipSeen(id) || this.tipOpen) return false;
    const TIPS: Record<string, [string, string, string, boolean]> = {
      move: ['Trois couloirs', `Votre héros attaque seul. Changez de couloir avec ← → (ou ${KEYS.left} / ${KEYS.right}), cliquez un ennemi pour le cibler.`, '#d6a44c', false],
      parry: ['Attaque dorée : PAREZ', `Appuyez sur ${KEYS.parry} quand le balayage atteint votre couloir. Parade parfaite : aucun dégât, l’ennemi vacille.`, TELE.parry, true],
      dodge: ['Attaque rouge : ESQUIVEZ', 'Imparable. Changez de couloir avant que le balayage ne vous atteigne.', TELE.dodge, true],
      all: ['Attaque violette : PAREZ', 'Elle frappe tous les couloirs : impossible de l’esquiver. Parez-la.', TELE.all, true],
      punish: ['Regard bleu : NE PAREZ PAS', 'Parer le Regard double ses dégâts. Changez de couloir.', TELE.punish, true],
      channel: ['Canalisation', `Un ennemi prépare un sort. Interrompez-le avec la Frappe puissante (${KEYS.skill}).`, '#ffe08a', true],
      skill: ['Frappe puissante', `${KEYS.skill} : 300 % de dégâts, brise les armures, interrompt les sorts et libère des racines.`, '#ffcf70', false],
      potion: ['Potion', `${KEYS.potion} : rend 40 % de vos PV. Elles ne se rechargent qu’aux feux de camp.`, '#ff4d6a', false],
    };
    const t = TIPS[id];
    if (!t) return false;
    g.markTip(id);
    const [title, text, color, slow] = t;
    const el = tipCard(title, text, color, () => this.closeTip());
    this.layer.append(el);
    this.tipOpen = { id, el, until: performance.now() + (slow ? 4500 : 6000) };
    if (slow) this.timeScale = 0.12;
    return true;
  }

  private closeTip(): void {
    const t = this.tipOpen;
    if (!t) return;
    this.tipOpen = null;
    this.timeScale = 1;
    animate(t.el, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).then(() => t.el.remove());
  }

  private watchTutorial(events: CombatEvent[], view: CombatView): void {
    const me = view.heroes.find((x) => x.id === this.localId);
    if (!me) return;
    for (const ev of events) {
      if (ev.k !== 'telegraph') continue;
      if (ev.channel) {
        if (ev.channel !== 'shield' || !ENEMIES[view.enemies.find((e) => e.uid === ev.uid)?.id ?? '']?.boss) this.tutorial('channel');
        continue;
      }
      if (!ev.lanes.includes(me.lane)) continue;
      if (ev.punish) this.tutorial('punish');
      else if (ev.all) this.tutorial('all');
      else if (ev.parry) this.tutorial('parry');
      else this.tutorial('dodge');
    }
    if (this.fightClock > 6 && me.skillLeft <= 0) this.tutorial('skill');
    if (me.hp < me.hpMax * 0.5 && me.potions > 0) this.tutorial('potion');
  }

  // =========================================================================
  // Entrées
  // =========================================================================

  private onKey(e: KeyboardEvent): void {
    if (!this.active) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'Escape') {
      const insp = this.layer.querySelector('.dg-inspect');
      if (insp) insp.remove();
      else if (this.phase === 'combat') this.confirmLeave();
      return;
    }
    if (this.phase !== 'combat') return;
    if (e.repeat && e.code !== 'Space') return;
    let c: HeroCommand | null = null;
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        c = { t: 'lane', dir: -1 };
        break;
      case 'ArrowRight':
      case 'KeyD':
        c = { t: 'lane', dir: 1 };
        break;
      case 'Space':
      case 'ArrowDown':
      case 'KeyS':
        c = { t: 'parry' };
        break;
      case 'KeyE':
      case 'ArrowUp':
      case 'KeyW':
        c = { t: 'skill' };
        break;
      case 'KeyR':
        c = { t: 'potion' };
        break;
      case 'Digit1':
      case 'Digit2':
      case 'Digit3':
        c = { t: 'goto', lane: Number(e.code.slice(-1)) - 1 };
        break;
      case 'Tab': {
        const v = this.sim?.view();
        const alive = v?.enemies.filter((x) => x.alive) ?? [];
        if (alive.length) {
          const cur = this.sim!.heroes[0].targetUid;
          const i = alive.findIndex((x) => x.uid === cur);
          c = { t: 'target', uid: alive[(i + 1) % alive.length].uid };
        }
        break;
      }
    }
    if (c) {
      e.preventDefault();
      this.command(c);
    }
  }

  private onPointer(e: PointerEvent): void {
    if (this.phase !== 'combat') return;
    const v = this.renderer.toVirtual(e.clientX, e.clientY);
    const uid = this.arena.enemyAt(v.x, v.y);
    if (uid !== null) {
      this.command({ t: 'target', uid });
      return;
    }
    // clic au sol (moitié basse) : changer de couloir
    if (v.y > 120) this.command({ t: 'goto', lane: this.arena.laneAt(v.x) });
  }
}

/** Conseil après une défaite (choix d'équipement concrets). */
function conseil(game: Game, act: number): string {
  const s = game.stats;
  const boss = bossOf(act);
  const el = boss.boss!.element;
  const res = el === 'fire' ? s.fireRes : el === 'poison' ? s.poisonRes : el === 'void' ? s.voidRes : null;
  if (res !== null && res < 25) return `Conseil : ${boss.name} inflige surtout des dégâts ${el === 'fire' ? 'de feu' : el === 'poison' ? 'de poison' : 'd’ombre'}. Votre résistance n’est que de ${Math.round(res)} %.`;
  if (s.power < ACT_POWER(act)) return `Conseil : puissance conseillée ${ACT_POWER(act)}, la vôtre est de ${s.power}. Améliorez votre équipement à la forge.`;
  return 'Conseil : parez les attaques dorées au dernier moment et gardez la Frappe puissante pour interrompre.';
}

const ACT_POWER = (act: number) => ACT_COMBAT[act - 1].power;
