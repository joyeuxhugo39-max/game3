/**
 * DungeonMode — l'expédition en solo : carte → salle → combat → butin → …
 * → gardien. La simulation tourne ici ; le rendu en pixel art (PixelArena, lot 4.1)
 * et l'UI (dungeonUI) la suivent.
 */
import { audio } from '../audio/AudioManager';
import { ACTS, Rarity } from '../config/gameConfig';
import { secureSeed, secureU32 } from '../core/rng';
import { ACT_COMBAT } from '../combat/content';
import { CombatEvent, CombatView, HeroInit, WeaponStyle } from '../combat/CombatSim';
import { TurnCombat, type TurnAction, type TurnCommand, type TurnView } from '../combat/TurnCombat';
import { applyBlessing, BLESSINGS, bossOf, computeReward, depthScale, encounterFor, newRun, RunNode, RunState, rewardItems } from '../combat/DungeonRun';
import { KEY_SHARDS, type Game } from '../game/Game';
import type { Item } from '../loot/LootEngine';
import { TELE } from '../render/ArenaRenderer';
import { PixelArena } from '../render/pixel/PixelArena';
import type { HallScene } from '../render/HallScene';
import { gearOf } from '../render/HeroArt';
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
  return { gear: gearOf(game.profile.equipped), trim };
}

export function heroInit(game: Game, id: string, extra: Partial<HeroInit> = {}): HeroInit {
  return { id, name: game.profile.name, stats: game.stats, style: weaponStyle(game), ...extra };
}

type Phase = 'off' | 'map' | 'intro' | 'combat' | 'after' | 'modal';

export class DungeonMode {
  readonly arena: PixelArena;
  readonly hud: CombatHud;
  private layer: HTMLElement;
  private run: RunState | null = null;
  private sim: TurnCombat | null = null;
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
    this.arena = new PixelArena(renderer);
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
    this.arena.setAct(act);
    this.scene.setPixelArena(this.arena);
    this.arena.reset();
    this.arena.setEquipment(g.profile.equipped);
    // vue d'attente : le héros seul dans la salle
    this.arena.view = this.idleView();
    this.ui.root.append(this.layer);
    this.ui.clearToasts();
    this.layer.replaceChildren(this.hud.el);
    this.hud.el.classList.add('idle');
    audio.zoneAmbience(act);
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
    this.scene.setPixelArena(null);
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
      heroes: [{ id: this.localId, name: g.profile.name, style: weaponStyle(g), lane: 1, hp: hpMax * (this.run?.hpFrac ?? 1), hpMax, alive: true, potions: this.run?.potions ?? 3, skillLeft: 0, skillCd: 7, parryLeft: 0, parrying: false, rooted: false, invuln: false, poisoned: false, atkIn: 1 }],
    };
  }

  // =========================================================================
  // Carte
  // =========================================================================

  private showMap(): void {
    const run = this.run!;
    this.phase = 'map';
    audio.bossMusic(false, run.act);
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
    card.addEventListener('click', () => setTimeout(() => this.arena.setEquipment(this.game.profile.equipped), 50));
  }

  // =========================================================================
  // Combat
  // =========================================================================

  private async startCombat(node: RunNode): Promise<void> {
    const run = this.run!;
    const g = this.game;
    const seed = secureSeed();
    const enc = encounterFor(run, node, seed);
    this.sim = new TurnCombat({
      seed,
      act: run.act,
      encounter: enc,
      heroes: [heroInit(g, this.localId, { hpFrac: run.hpFrac, potions: run.potions, mods: run.mods, lane: 1 })],
      depthScale: depthScale(node.floor),
      knownWeak: g.profile.weakKnown,
    });
    this.arena.reset();
    this.arena.setEquipment(g.profile.equipped);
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
    this.tutorial('turn');
  }

  private async bossIntro(act: number): Promise<void> {
    const def = bossOf(act);
    this.ui.setCinematic(true);
    audio.bossMusic(true, act);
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

  command(c: TurnCommand): void {
    if (this.phase !== 'combat' || !this.sim) return;
    const ok = this.sim.command(this.localId, c);
    if (ok) {
      if (c.t !== 'target') this.hud.flashButton(c.t);
      if (c.t === 'target') audio.uiClick();
      if (this.tipOpen && c.t !== 'target') this.closeTip();
    } else if (c.t !== 'target') {
      const v = this.sim.view();
      if (v.phase !== 'player' || v.busy) return;
      audio.uiError();
      if (c.t === 'potion' && v.potions === 0) this.hud.callout('Plus de potions', 'bad');
      else if (c.t === 'skill' && v.skillCd > 0) this.hud.callout(`Tempête : encore ${v.skillCd} tour${v.skillCd > 1 ? 's' : ''}`, 'bad');
      else if (c.t !== 'end') this.hud.callout('Pas assez de points d’action', 'bad');
    }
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
    g.recordBestiary(
      sim.enemies.filter((e) => !e.alive).map((e) => e.def.id),
      [...sim.revealed],
    );
    if (!victory) {
      g.endRun(run.act, node.floor, false);
      this.showSummary(false);
      return;
    }
    this.clearNode(node);
    g.weaponKills(sim.enemies.filter((e) => !e.alive).length);
    const firstKill = node.kind === 'boss' && g.firstBossKill(run.act);
    const cursedElite = sim.enemies.some((e) => e.elite === 'cursed');
    const r = computeReward({ act: run.act, floor: node.floor, kind: node.kind, playerLevel: g.profile.level, lootMult: run.lootMult, goldFind: g.stats.goldFind, firstKill, cursedElite, u32: secureU32 });
    const items = rewardItems(r, run.act);
    const res = g.grantLoot(r.currencies, r.xp, items);
    this.track(r.currencies, r.xp, res.kept);
    this.celebrate(items);
    const shard = r.shards ? shardLine(r.shards, g.addKeyShards(r.shards)) : null;
    if (node.kind === 'boss') {
      run.bossDown = true;
      run.over = true;
      g.bossDefeated(run.act, false);
      this.showSummary(true, r.currencies, r.xp, res.kept, res.recycled, firstKill, sum, shard);
      return;
    }
    const stats = h('p', { class: 'small muted' }, `${sum.turns} tour${sum.turns > 1 ? 's' : ''} · Coups parés : ${sum.perfects} · Interruptions : ${sum.interrupts} · PV restants : ${Math.round(sum.hpFrac * 100)} %`);
    this.setOverlay(dgModal(node.kind === 'elite' ? 'Élite vaincue' : 'Victoire', [lootView(r.currencies, r.xp, res.kept, res.recycled, (it) => this.inspect(it)), shard, stats], [{ label: 'Continuer', primary: true, onClick: () => this.showMap() }], 'loot'));
  }

  private showSummary(
    victory: boolean,
    cur: Partial<Record<string, number>> = {},
    xp = 0,
    items: Item[] = [],
    recycled: Item[] = [],
    firstKill = false,
    sum?: ReturnType<TurnCombat['summary']>[number],
    shard: HTMLElement | null = null,
  ): void {
    const run = this.run!;
    const act = ACTS[run.act - 1];
    const body: (HTMLElement | string | null)[] = [];
    if (victory) {
      // écran de victoire du gardien (D22) : nom, première victoire, bilan du combat, zone débloquée, butin
      const boss = bossOf(run.act);
      body.push(
        h('div', { class: 'bw-head' },
          h('span', { class: 'bw-kicker' }, 'Gardien vaincu'),
          h('strong', { class: 'bw-name' }, boss.name),
          firstKill ? h('span', { class: 'bw-first' }, 'Première victoire') : null,
        ),
      );
      if (sum) {
        const cell = (v: string, l: string) => h('div', { class: 'bw-stat' }, h('b', null, v), h('span', null, l));
        body.push(
          h('div', { class: 'bw-stats' },
            cell(String(sum.turns), sum.turns > 1 ? 'tours' : 'tour'),
            cell(fmtNum(sum.dealt), 'dégâts infligés'),
            cell(fmtNum(sum.taken), 'dégâts subis'),
            cell(String(sum.perfects), 'coups parés'),
            cell(String(sum.interrupts), 'interruptions'),
            cell(String(sum.weakHits), 'coups sur faiblesse'),
          ),
        );
      }
      if (firstKill && run.act < ACTS.length) body.push(h('p', { class: 'bw-unlock' }, `Nouvelle zone débloquée : ${ACTS[run.act].name} (${ACTS[run.act].tier}).`));
      body.push(lootView(cur as never, xp, items, recycled, (it) => this.inspect(it)));
      body.push(shard);
      body.push(h('p', { class: 'gold small' }, 'Un Coffre de boss vous attend dans la salle des coffres.'));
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
      ], victory ? 'loot victory boss-win' : 'defeat'),
    );
  }

  // =========================================================================
  // Tutoriel progressif (une seule fois par notion)
  // =========================================================================

  private tutorial(id: string): boolean {
    const g = this.game;
    if (g.tipSeen(id) || this.tipOpen) return false;
    const TIPS: Record<string, [string, string, string, boolean]> = {
      turn: ['Tour par tour', '3 points d’action (PA) par tour : 1 Frapper, 2 Garde, 3 Briser, 4 Tempête, 5 Potion, Espace pour finir le tour. Au-dessus de chaque ennemi : ce qu’il fera à son tour. Cliquez un ennemi (ou Tab) pour le cibler.', '#d6a44c', false],
      guard: ['Attaque dorée : GARDE', 'Une Garde (2) pare entièrement une attaque dorée. Une charge par coup.', TELE.parry, false],
      heavy: ['Attaque rouge : BRISEZ-LA', 'Imparable : la Garde n’en retient que la moitié. Briser (3) sur cet ennemi l’interrompt.', TELE.dodge, false],
      zone: ['Attaque violette', 'Elle vous atteint toujours. Une Garde en retient la moitié, ou la totalité si elle est dorée.', TELE.all, false],
      gaze: ['Regard bleu : PAS DE GARDE', 'Garder contre le Regard augmente ses dégâts de 50 %. Gardez vos PA pour frapper.', TELE.punish, false],
      channel: ['Canalisation', 'Un ennemi prépare un sort (invocation, soin, bouclier). Briser (3) l’interrompt.', '#ffe08a', false],
      weak: ['Faiblesse', 'Un élément fait ×1,5 contre cet ennemi. Les faiblesses découvertes restent au Bestiaire (Codex).', '#7fd3ff', false],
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
    const v = view as TurnView;
    for (const ev of events) {
      if (ev.k === 'weakness') {
        this.hud.callout(ev.text, 'good');
        this.tutorial('weak');
      }
      if (ev.k === 'phase') this.hud.callout(ev.text, 'phase');
    }
    if (v.phase !== 'player' || v.busy || this.tipOpen) return;
    const kinds = new Set(v.enemies.filter((e) => e.alive && e.intent).map((e) => e.intent!.kind));
    if (kinds.has('gaze')) this.tutorial('gaze');
    else if (kinds.has('channel')) this.tutorial('channel');
    else if (kinds.has('heavy')) this.tutorial('heavy');
    else if (kinds.has('zone')) this.tutorial('zone');
    else if (kinds.has('strike')) this.tutorial('guard');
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
    let c: TurnCommand | null = null;
    const ACT: Record<string, TurnAction> = { Digit1: 'strike', Digit2: 'guard', Digit3: 'break', Digit4: 'skill', Digit5: 'potion', Numpad1: 'strike', Numpad2: 'guard', Numpad3: 'break', Numpad4: 'skill', Numpad5: 'potion', Space: 'end', Enter: 'end', NumpadEnter: 'end' };
    if (ACT[e.code]) c = { t: ACT[e.code] };
    else if (e.code === 'Tab' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      const v = this.sim?.view();
      const alive = (v?.enemies.filter((x) => x.alive) ?? []).sort((a, b) => a.lane - b.lane || a.row - b.row);
      if (alive.length) {
        const i = alive.findIndex((x) => x.uid === v!.targetUid);
        const d = e.code === 'ArrowLeft' || (e.code === 'Tab' && e.shiftKey) ? -1 : 1;
        c = { t: 'target', uid: alive[(i + d + alive.length) % alive.length].uid };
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
    if (uid !== null) this.command({ t: 'target', uid });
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
  return 'Conseil : gardez contre les attaques dorées, brisez les rouges et les canalisations, et ciblez les faiblesses (Bestiaire du Codex).';
}

const ACT_POWER = (act: number) => ACT_COMBAT[act - 1].power;

/** Ligne « fragment de clé » d'une récompense (D22). */
function shardLine(n: number, res: { keys: number; shards: number }): HTMLElement {
  const txt = res.keys
    ? `+${n} fragment${n > 1 ? 's' : ''} de clé : ${res.keys > 1 ? `${res.keys} Clés rouillées forgées` : 'une Clé rouillée est forgée'} !`
    : `+${n} fragment${n > 1 ? 's' : ''} de clé (${res.shards}/${KEY_SHARDS} pour une Clé rouillée)`;
  return h('p', { class: `dg-shard${res.keys ? ' done' : ''}` }, txt);
}

function fmtNum(n: number): string {
  return Math.round(n).toLocaleString('fr-FR');
}
