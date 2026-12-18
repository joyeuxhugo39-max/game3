/**
 * DungeonMode — l'expédition en solo : carte → salle → combat → butin → …
 * → gardien. La simulation tourne ici ; le rendu en pixel art (PixelArena, lot 4.1)
 * et l'UI (dungeonUI) la suivent.
 */
import { audio } from '../audio/AudioManager';
import { ACTS, RARITIES, Rarity } from '../config/gameConfig';
import { formatNumber } from '../core/math';
import { secureSeed, secureU32 } from '../core/rng';
import { ACT_COMBAT } from '../combat/content';
import { CombatEvent, CombatView, HeroInit, WeaponStyle } from '../combat/CombatSim';
import { TurnCombat, type TurnAction, type TurnCommand, type TurnView } from '../combat/TurnCombat';
import { ALTAR, applyBlessing, BLESSINGS, bossOf, chestGold, chestPayout, chestRarity, computeReward, depthScale, descend, encounterFor, floorsCleared, merchantStock, newRun, ROOM_POINTS, RunNode, RunState, rewardItems, SURPRISES, surpriseFor, toggleCurse, type SurpriseId } from '../combat/DungeonRun';
import { KEY_SHARDS, type Game } from '../game/Game';
import { createItem, sealFound, type Item } from '../loot/LootEngine';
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
import { chestBadge, chestTiers, choiceCard, CombatHud, dgModal, KEYS, lootView, mapView, tipCard } from './dungeonUI';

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
  /** Pastille du coffre d'expédition (toujours visible pendant l'expédition). */
  private chestEl: HTMLElement | null = null;
  /** Surprise de la salle en cours (mimique, capitaine…). */
  private surprise: SurpriseId | null = null;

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
    this.hud.speedBtn.addEventListener('click', () => this.toggleSpeed());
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

  async enter(act: number, endless = false): Promise<void> {
    if (this.active) return;
    const g = this.game;
    this.ui.closePanel();
    this.ui.setMode('dungeon');
    await this.fade(true);
    const potions = 3 + (g.stats.powers.includes('pilgrim') ? 1 : 0);
    this.run = newRun(secureSeed(), act, potions, endless);
    this.scene.setAmbient(ACTS[act - 1].ambient);
    this.arena.setAct(act);
    this.scene.setPixelArena(this.arena);
    this.arena.reset();
    this.arena.setEquipment(g.profile.equipped, g.profile.appearance);
    // vue d'attente : le héros seul dans la salle
    this.arena.view = this.idleView();
    this.ui.root.append(this.layer);
    this.ui.clearToasts();
    this.layer.replaceChildren(this.hud.el);
    this.refreshChest();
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
    this.chestEl?.remove();
    this.chestEl = null;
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
      onCurse: (id) => {
        if (toggleCurse(run, id)) audio.uiClick();
        else this.hud.callout('Pas assez de potions', 'bad');
        this.refreshChest();
        this.showMap();
      },
    });
    this.setOverlay(el);
    this.refreshChest();
  }

  /** Met à jour la pastille du coffre d'expédition. */
  private refreshChest(): void {
    const run = this.run;
    this.chestEl?.remove();
    this.chestEl = null;
    if (!run) return;
    // sur la carte, le panneau de l'expédition détaille déjà le coffre
    if (this.phase === 'map' && this.overlay?.classList.contains('dg-map')) return;
    this.chestEl = chestBadge(run.chestPts, run.endless ? floorsCleared(run) : null);
    this.layer.append(this.chestEl);
  }

  /** Ajoute des points au coffre ; annonce le changement de rareté. */
  private addChest(pts: number): HTMLElement | null {
    const run = this.run!;
    if (pts <= 0) return null;
    const before = chestRarity(run.chestPts);
    run.chestPts += pts;
    const after = chestRarity(run.chestPts);
    this.refreshChest();
    if (after > before) {
      audio.burst(after);
      this.hud.callout(`Coffre d’expédition : ${RARITIES[after].name}`, 'good');
    }
    return h(
      'div',
      { class: 'dg-chest-gain', style: `--rc:${RARITIES[after].color}` },
      h('div', null, h('b', null, `Coffre d’expédition +${pts}`), after > before ? h('span', null, ` → ${RARITIES[after].name} !`) : null, h('small', null, ` (${run.chestPts} pt${run.chestPts > 1 ? 's' : ''} au total)`)),
      chestTiers(run.chestPts),
    );
  }

  /** Profondeurs sans fin : record des étages franchis. */
  private recordDepth(): void {
    const run = this.run!;
    if (run.endless && this.game.recordEndless(run.act, floorsCleared(run))) this.hud.callout(`Nouveau record : ${floorsCleared(run)} étages`, 'good');
  }

  /** Après une salle franchie : garder le coffre et rentrer, ou continuer. */
  private afterRoom(title: string, body: (HTMLElement | string | null)[], cls = 'loot'): void {
    const run = this.run!;
    const r = chestRarity(run.chestPts);
    this.setOverlay(
      dgModal(title, [...body, h('p', { class: 'small muted' }, `Rentrer maintenant : un objet ${RARITIES[r].name.toLowerCase()} et ${chestGold(run.act, run.chestPts)} doublons. Continuer : le coffre peut monter… ou être perdu si vous tombez.`)], [
        { label: 'Rentrer avec le coffre', onClick: () => this.bankChest() },
        { label: 'Continuer', primary: true, onClick: () => this.showMap() },
      ], cls),
    );
  }

  /** Rentre de l'expédition avec le coffre : son contenu est donné, l'expédition se termine. */
  private bankChest(): void {
    const run = this.run!;
    const g = this.game;
    const r = chestPayout(run.act, run.chestPts, g.profile.level, secureU32);
    const items = rewardItems(r, run.act);
    const res = g.grantLoot(r.currencies, 0, items);
    this.track(r.currencies, 0, res.kept);
    this.celebrate(items);
    audio.coins(8);
    this.recordDepth();
    const floor = run.at >= 0 ? run.map.nodes[run.at].floor : 0;
    g.endRun(run.act, run.endless ? 4 : floor, false);
    run.over = true;
    const rarity = chestRarity(run.chestPts);
    this.setOverlay(
      dgModal(
        'Retour avec le coffre',
        [
          h('p', null, `Coffre d’expédition ${RARITIES[rarity].name.toLowerCase()} rapporté à bon port.`),
          lootView(r.currencies, 0, res.kept, res.recycled, (it) => this.inspect(it)),
          run.endless ? h('p', { class: 'gold small' }, `Profondeur atteinte : ${floorsCleared(run)} étages (record : ${g.profile.endlessBest[run.act] ?? 0}).`) : null,
          h('p', { class: 'small muted' }, `Total de l’expédition : ${run.items.length} objet(s), ${Math.round(run.gained.gold ?? 0)} doublons, ${run.xp} XP.`),
        ],
        [{ label: 'Retour à la salle', primary: true, onClick: () => (this.setOverlay(null), void this.leave()) }],
        'loot',
      ),
    );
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
    if (this.phase === 'map' && run.at >= 0) {
      // entre deux salles : on rentre avec le coffre (rien n'est perdu)
      this.setOverlay(
        dgModal('Rentrer avec le coffre ?', [chestTiers(run.chestPts), h('p', null, `Le coffre d’expédition (${RARITIES[chestRarity(run.chestPts)].name}) et le butin obtenu sont conservés.`)], [
          { label: 'Continuer l’expédition', onClick: () => this.showMap() },
          { label: 'Rentrer avec le coffre', primary: true, onClick: () => this.bankChest() },
        ]),
      );
      return;
    }
    this.setOverlay(
      dgModal(
        'Abandonner l’expédition ?',
        [run.at >= 0 ? 'Le butin déjà obtenu est conservé, mais le coffre d’expédition est perdu.' : 'Vous n’avez encore rien gagné ici.'],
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
    this.surprise = surpriseFor(run, node);
    if (this.surprise === 'merchant') return this.showMerchant(node);
    if (this.surprise === 'altar') return this.showAltar(node);
    if (this.surprise) {
      const sp = SURPRISES.find((x) => x.id === this.surprise)!;
      this.hud.callout(`Surprise : ${sp.name} !`, 'bad');
    }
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
    const gain = this.addChest(ROOM_POINTS.treasure);
    this.recordDepth();
    this.afterRoom('Trésor', [lootView(r.currencies, r.xp, res.kept, res.recycled, (it) => this.inspect(it)), gain]);
  }

  /** Surprise : le marchand des brumes vend trois objets contre des doublons. */
  private showMerchant(node: RunNode): void {
    const run = this.run!;
    const g = this.game;
    const stock = merchantStock(run, node, g.profile.level);
    const sold = new Set<number>();
    const render = () => {
      const cards = h(
        'div',
        { class: 'dg-shop' },
        ...stock.map((s, i) => {
          const it = sealFound(createItem({ seed: s.seed, rarity: s.rarity, ilvl: s.ilvl, source: 'dungeon', act: run.act }));
          const can = !sold.has(i) && g.profile.currencies.gold >= s.price;
          return h(
            'div',
            { class: `dg-ware${sold.has(i) ? ' sold' : ''}`, style: `--rc:${RARITIES[s.rarity].color}` },
            h('button', { class: 'dgw-item', onclick: () => this.inspect(it) }, h('b', null, it.name), h('span', null, `${RARITIES[s.rarity].name} · niv. ${s.ilvl}`)),
            h(
              'button',
              {
                class: 'btn small',
                disabled: !can,
                onclick: () => {
                  if (!g.spendGold(s.price)) return;
                  sold.add(i);
                  const res = g.grantLoot({}, 0, [it]);
                  this.track({}, 0, res.kept);
                  audio.coins(4);
                  render();
                },
              },
              sold.has(i) ? 'Vendu' : `${s.price} doublons`,
            ),
          );
        }),
      );
      this.setOverlay(
        dgModal('Marchand des brumes', [h('p', null, 'Une barque sort du brouillard. « Tout se vend, capitaine. Même ce qui mord. »'), cards, h('p', { class: 'small muted' }, `Vos doublons : ${formatNumber(Math.floor(g.profile.currencies.gold))}. Rareté des objets : celle du Coffre cerclé de fer.`)], [
          { label: 'Reprendre la route', primary: true, onClick: () => (this.clearNode(node), this.recordDepth(), this.showMap()) },
        ]),
      );
    };
    audio.unlock2();
    render();
  }

  /** Surprise : l'autel du pacte échange des PV contre des points de coffre. */
  private showAltar(node: RunNode): void {
    const run = this.run!;
    const ok = run.hpFrac >= ALTAR.minHp;
    const pact = () => {
      run.hpFrac = Math.max(0.05, run.hpFrac - ALTAR.hp);
      this.clearNode(node);
      this.recordDepth();
      audio.playerHurt();
      const gain = this.addChest(ALTAR.pts);
      this.setOverlay(dgModal('Pacte scellé', [h('p', null, 'Le sang coule sur la pierre. Le coffre s’alourdit.'), gain], [{ label: 'Continuer', primary: true, onClick: () => this.showMap() }]));
    };
    const cards = h(
      'div',
      { class: 'dg-choices' },
      ok ? choiceCard('Offrir votre sang', `−${Math.round(ALTAR.hp * 100)} % de PV (actuellement ${Math.round(run.hpFrac * 100)} %), +${ALTAR.pts} points de coffre.`, pact, true) : h('p', { class: 'small warn' }, `Trop faible : il faut au moins ${Math.round(ALTAR.minHp * 100)} % de PV.`),
    );
    this.setOverlay(dgModal('Autel du pacte', ['Une pierre noire, tiède, qui attend une offrande.', cards], [{ label: 'Passer son chemin', onClick: () => (this.clearNode(node), this.recordDepth(), this.showMap()) }]));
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
    card.addEventListener('click', () => setTimeout(() => this.arena.setEquipment(this.game.profile.equipped, this.game.profile.appearance), 50));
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
      depthScale: depthScale(node.floor + run.depthBase),
      knownWeak: g.profile.weakKnown,
    });
    this.arena.reset();
    this.arena.setEquipment(g.profile.equipped, g.profile.appearance);
    this.hud.reset();
    this.hud.setSpeed(this.game.profile.settings.fastCombat);
    this.hud.el.classList.remove('idle');
    this.fightClock = 0;
    this.endTimer = 0;
    this.arena.consume(this.sim.drainEvents(), this.sim.view());
    if (node.kind === 'boss') {
      this.phase = 'intro';
      await this.bossIntro(run.act);
    }
    const label = node.kind === 'elite' ? 'Élite' : node.kind === 'boss' ? '' : 'Combat';
    const sp = this.surprise ? SURPRISES.find((x) => x.id === this.surprise) : null;
    if (sp && sp.id !== 'captain') this.hud.setTitle(sp.name, `Étage ${run.depthBase + node.floor + 1}`);
    else if (label && !sp) this.hud.setTitle(label, run.endless ? `Profondeur ${run.depthBase + node.floor + 1}` : `Étage ${node.floor + 1} / ${run.map.floors}`);
    this.refreshChest();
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
    sim.update(dt * this.timeScale * (this.timeScale < 1 ? 1 : this.speed));
    this.arena.speed = this.speed;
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
      this.recordDepth();
      g.endRun(run.act, run.endless ? 4 : node.floor, false);
      this.showSummary(false);
      return;
    }
    this.clearNode(node);
    g.weaponKills(sim.enemies.filter((e) => !e.alive).length);
    const firstKill = node.kind === 'boss' && g.firstBossKill(run.act);
    const cursedElite = sim.enemies.some((e) => e.elite === 'cursed');
    const r = computeReward({ act: run.act, floor: node.floor, kind: node.kind, playerLevel: g.profile.level, lootMult: run.lootMult, goldFind: g.stats.goldFind, firstKill, cursedElite, surprise: this.surprise, u32: secureU32 });
    const items = rewardItems(r, run.act);
    const res = g.grantLoot(r.currencies, r.xp, items);
    this.track(r.currencies, r.xp, res.kept);
    this.celebrate(items);
    const shard = r.shards ? shardLine(r.shards, g.addKeyShards(r.shards)) : null;
    const sp = this.surprise ? SURPRISES.find((x) => x.id === this.surprise) : null;
    const gain = this.addChest(ROOM_POINTS[node.kind] + (sp?.pts ?? 0));
    this.recordDepth();
    if (node.kind === 'boss') {
      run.bossDown = true;
      g.bossDefeated(run.act, false);
      if (run.endless) {
        // profondeurs sans fin : le gardien ouvre la carte suivante, plus bas
        this.setOverlay(
          dgModal(`${bossOf(run.act).name} vaincu`, [lootView(r.currencies, r.xp, res.kept, res.recycled, (it) => this.inspect(it)), shard, gain, h('p', { class: 'small muted' }, `Un Coffre de capitaine vous attend dans la salle des coffres. Plus bas, les ennemis sont plus coriaces (profondeur ${floorsCleared(run) + 1}).`)], [
            { label: 'Rentrer avec le coffre', onClick: () => this.bankChest() },
            { label: 'Descendre plus bas', primary: true, onClick: () => (descend(run), this.refreshChest(), this.showMap()) },
          ], 'loot'),
        );
        return;
      }
      run.over = true;
      // le gardien vaincu : le coffre d'expédition rentre avec le héros
      const cp = chestPayout(run.act, run.chestPts, g.profile.level, secureU32);
      const cItems = rewardItems(cp, run.act);
      const cRes = g.grantLoot(cp.currencies, 0, cItems);
      this.track(cp.currencies, 0, cRes.kept);
      for (const [k, v] of Object.entries(cp.currencies)) (r.currencies as Record<string, number>)[k] = ((r.currencies as Record<string, number>)[k] ?? 0) + (v ?? 0);
      this.showSummary(true, r.currencies, r.xp, [...res.kept, ...cRes.kept], [...res.recycled, ...cRes.recycled], firstKill, sum, shard);
      return;
    }
    const stats = h('p', { class: 'small muted' }, `${sum.turns} tour${sum.turns > 1 ? 's' : ''} · Coups parés : ${sum.perfects} · Interruptions : ${sum.interrupts} · PV restants : ${Math.round(sum.hpFrac * 100)} %`);
    this.afterRoom(sp ? `${sp.name} vaincu${sp.id === 'mimic' ? 'e' : ''}` : node.kind === 'elite' ? 'Élite vaincue' : 'Victoire', [lootView(r.currencies, r.xp, res.kept, res.recycled, (it) => this.inspect(it)), shard, gain, stats]);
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
      else if (firstKill && run.act === ACTS.length) body.push(h('p', { class: 'bw-unlock' }, 'Les cloches d’Ys se taisent. Toutes les zones sont vaincues : les profondeurs sans fin restent ouvertes.'));
      body.push(lootView(cur as never, xp, items, recycled, (it) => this.inspect(it)));
      body.push(shard);
      body.push(h('p', { class: 'gold small' }, `Le coffre d’expédition (${RARITIES[chestRarity(run.chestPts)].name}) est inclus dans ce butin. Un Coffre de capitaine vous attend dans la salle des coffres.`));
    } else {
      body.push(h('p', null, `Vous êtes tombé. Le butin obtenu pendant l’expédition est conservé, mais le coffre d’expédition (${RARITIES[chestRarity(run.chestPts)].name}) est perdu.`));
      if (run.endless) body.push(h('p', { class: 'gold small' }, `Profondeur atteinte : ${floorsCleared(run)} étages (record : ${this.game.profile.endlessBest[run.act] ?? 0}).`));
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

  /** Vitesse des combats ×1 / ×2 (D15) : réglage sauvegardé, appliqué aussitôt. */
  private toggleSpeed(): void {
    const fast = !this.game.profile.settings.fastCombat;
    this.game.updateSettings({ fastCombat: fast });
    this.hud.setSpeed(fast);
    audio.uiClick();
  }

  /** Échelle de temps du combat : vitesse choisie, ralentie pendant un conseil de tutoriel. */
  private get speed(): number {
    return this.game.profile.settings.fastCombat ? 2 : 1;
  }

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
    if (e.code === 'KeyV' && !e.repeat) return void (e.preventDefault(), this.toggleSpeed());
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
