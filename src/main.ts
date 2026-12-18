/**
 * Les Coffres de la Marée Morte (anciennement LOOT RUSH) — point d'entrée. Assemble le rendu (scène + animation du coffre),
 * la logique (Game), l'audio et l'interface.
 */
import './ui/styles.css';
import './ui/panels.css';
import './ui/dungeon.css';
import './ui/wood.css';
import { applyTheme } from './render/mm/client/render/ui-art.js';
import { audio } from './audio/AudioManager';
import { ACTS, CHEST_ORDER, CHESTS, ChestId, Rarity } from './config/gameConfig';
import { chestStock, chestUnlockHint, chestUnlocked } from './game/ChestSystem';
import type { CarouselTrio } from './render/pixel/ChestCarousel';
import { autoSalvageable, Game } from './game/Game';
import type { OpenResult } from './game/ChestSystem';
import { ChestAnimationController } from './render/ChestAnimationController';
import { HallScene } from './render/HallScene';
import { TitleScene } from './render/pixel/TitleScene';
import { installCursors } from './ui/cursor';
import { renderIcon, specForItem } from './render/ItemIcons';
import { Quality, Renderer } from './render/Renderer';
import { h } from './ui/dom';
import { renderAchievements, renderCharacter, renderCodex, renderForge, renderInventory, renderRates, renderSettings } from './ui/panels';
import { UI } from './ui/UI';
import { bartholomeLines, lineAt } from './game/npcs';
import { codexState } from './ui/panels';
import { MM_LOOK } from './render/pixel/PixelArena';
import type { HallProgress, HallSpot } from './render/pixel/CellarFolk';
import { UNIQUES } from './loot/uniques';
import { ENEMIES } from './combat/content';
import { registerAdventurePanels } from './modes/adventurePanels';
import { DungeonMode } from './modes/DungeonMode';
import { detectLayout } from './modes/dungeonUI';

const params = new URLSearchParams(location.search);
const stage = document.getElementById('stage')!;
const uiRoot = document.getElementById('ui')!;

const game = new Game();
const profile = () => game.profile;

// ---------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------
const renderer = new Renderer(stage);
const q = (params.get('q') as Quality | null) ?? profile().settings.quality;
renderer.setQuality(q);
// cadres de bois, planches et parchemin de Marée Morte (lot 5.4)
applyTheme();
const materialsReady = renderer.loadMaterials(import.meta.env.BASE_URL);

let ui!: UI;
let pendingOpen = false;
let lastResult: OpenResult | null = null;

const chest = new ChestAnimationController(renderer, {
  onReveal: () => game.commitOpen(),
  onCinematic: (on) => ui.setCinematic(on),
  onTitle: (r) => ui.showRarityTitle(r),
  onEnvironment: () => undefined,
});
const scene = new HallScene(renderer, chest);

function applyAct(): void {
  const act = ACTS[profile().currentAct - 1];
  scene.setAmbient(act.ambient);
}
applyAct();

let dungeon!: DungeonMode;
// compteur d'images par seconde (option, lot 5.4)
const fpsEl = h('div', { class: 'fps-meter passthrough', 'aria-hidden': 'true' });
document.body.append(fpsEl);
let fpsT = 0;
renderer.onUpdate((dt, time) => {
  fpsT += dt;
  if (fpsT >= 0.5) {
    fpsT = 0;
    const on = profile().settings.showFps;
    fpsEl.classList.toggle('on', on);
    if (on) fpsEl.textContent = `${Math.round(renderer.fps)} i/s`;
  }
  if (dungeon?.active) dungeon.update(dt);
  scene.update(dt, time);
  if (dungeon?.active) return;
  if (pendingOpen && chest.phase === 'idle' && !ui.panelOpen) {
    pendingOpen = false;
    doOpen();
  }
});
renderer.onRender((_dt, time) => {
  scene.render(time);
  renderer.endScene();
});

function applySettings(): void {
  const s = profile().settings;
  audio.applySettings({ master: s.master, sfx: s.sfx, music: s.music, muted: s.muted });
  renderer.camera.shakeScale = s.reduceShake ? 0.25 : 1;
  renderer.reduceFlashes = s.reduceShake;
}

// ---------------------------------------------------------------------------
// Boucle principale : ouvrir → révéler → décider → suivant
// ---------------------------------------------------------------------------

function doOpen(force?: Rarity): void {
  const res = game.open(ui.selectedChest, force ?? forced());
  if (!res.ok) {
    chestNudge();
    return;
  }
  const item = res.value.item;
  const seen = profile().seenRarity[item.rarity];
  const quick = profile().settings.quickOpen && seen && item.rarity <= Rarity.Uncommon;
  lastResult = res.value;
  chest.open(item, renderIcon({ ...specForItem(item), halo: false }), { quick, skippable: seen });
  ui.setBusy(true, seen);
}

function forced(): Rarity | undefined {
  if (!import.meta.env.DEV || !params.has('force')) return undefined;
  return Number(params.get('force')) as Rarity;
}

/** Petit refus physique du coffre (ouverture impossible). */
function chestNudge(): void {
  renderer.camera.kick(6, 0);
  audio.uiError();
}

function requestOpen(): void {
  ui.hideChestTip();
  audio.unlock();
  if (ui.panelOpen) return;
  switch (chest.phase) {
    case 'opening':
      chest.skip();
      return;
    case 'revealed':
      ui.closeReveal('keep');
      pendingOpen = true;
      return;
    case 'idle':
      doOpen();
      return;
    default:
      pendingOpen = true;
  }
}

function absorbTarget(): { x: number; y: number } | null {
  const a = ui.inventoryAnchor();
  return a ? renderer.toVirtual(a.x, a.y) : null;
}

game.events.on('opened', (res) => {
  ui.setBusy(false);
  ui.showReveal(res);
  if (res.item.rarity >= Rarity.Legendary) audio.duckMusic(0.2, 3);
});

ui = new UI(uiRoot, game, {
  onOpenRequest: requestOpen,
  onRevealDone: (absorb) => {
    // recyclage automatique (option) : jamais un unique ni un objet verrouillé
    const it = lastResult?.item;
    const auto = !!(absorb && it && autoSalvageable(it, profile().settings.autoSalvage) && profile().inventory.some((x) => x.id === it.id));
    if (auto && it) game.salvage(it.id);
    chest.dismiss(ui.selectedChest, absorb && !auto ? absorbTarget() : null);
    if (absorb && !auto) setTimeout(() => ui.pulseInventory(), 480);
  },
  onChestChange: (id: ChestId, dir?: 1 | -1, prev?: ChestId) => {
    if (chest.phase !== 'idle' && chest.phase !== 'empty') return;
    if (dir && prev && chest.phase === 'idle') {
      scene.carousel.start(dir, trioFor(prev));
      chest.swap(id);
    } else chest.arrive(id);
  },
});

ui.registerPanel({ id: 'inventory', title: 'Sac', wide: true, render: renderInventory, onClose: () => game.markAllSeen() });
ui.registerPanel({ id: 'character', title: 'Héros', wide: true, render: renderCharacter });
ui.registerPanel({ id: 'forge', title: 'Forge', wide: true, render: renderForge });
ui.registerPanel({ id: 'codex', title: 'Codex', wide: true, render: renderCodex });
ui.registerPanel({ id: 'achievements', title: 'Hauts faits', render: renderAchievements });
ui.registerPanel({ id: 'rates', title: 'Probabilités', wide: true, render: renderRates });
ui.registerPanel({
  id: 'settings',
  title: 'Options',
  render: (body, u) =>
    renderSettings(body, u, {
      onQuality: (nq) => {
        renderer.setQuality(nq);
        void renderer.loadMaterials(import.meta.env.BASE_URL);
      },
    }),
});
dungeon = new DungeonMode(game, ui, renderer, scene, () => {
  applyAct();
  chest.arrive(ui.selectedChest);
}, stage);
void detectLayout();
registerAdventurePanels(ui, { game, renderer, scene, chest, applyAct, dungeon });

game.events.on('settings', applySettings);
game.events.on('change', () => {
  applyAct();
});
applySettings();

// ---------------------------------------------------------------------------
// Carrousel des coffres (lot 1.2) : le coffre choisi au centre, ses voisins de rareté à gauche et à droite
// ---------------------------------------------------------------------------
function trioFor(id: ChestId): CarouselTrio {
  const p = game.profile;
  const avail = CHEST_ORDER.filter((c) => chestUnlocked(p, c));
  const i = Math.max(0, avail.indexOf(id));
  const slot = (c: ChestId | undefined) => (c ? { id: c, count: chestStock(p, c) } : null);
  // au bout de la rangée : aperçu du prochain coffre encore verrouillé (U18)
  const next = avail[i + 1] ? null : CHEST_ORDER.slice(CHEST_ORDER.indexOf(id) + 1).find((c) => !chestUnlocked(p, c));
  return { l: slot(avail[i - 1]), c: { id, count: chestStock(p, id) }, r: next ? { id: next, count: 0, locked: true } : slot(avail[i + 1]) };
}
scene.trio = () => trioFor(ui.selectedChest);

// ---------------------------------------------------------------------------
// La cave qui raconte la partie (lot 5) : Bartholomé, trophées, pavillons, vitrine
// ---------------------------------------------------------------------------
const PENNANT_COLORS = ['#4f6fb0', '#2fa88a', '#8a9a3a', '#c8502a', '#3a8ac8'];
const TROPHY_IDS = ['warden', 'briarmother', 'drownedking', 'velzhar', 'ysking', 'captain'];
function hallProgress(): HallProgress {
  const p = game.profile;
  const won = (id: string) => p.bossesDefeated.includes(id) || (p.bestiary[id] ?? 0) > 0;
  const found = UNIQUES.filter((u) => p.codexUniques[u.id]);
  return {
    trophies: TROPHY_IDS.map((id) => ({ look: MM_LOOK[id], won: won(id), name: ENEMIES[id]?.name ?? id, zone: id === 'captain' ? 'Boss rare des donjons' : ACTS[TROPHY_IDS.indexOf(id)].name })),
    pennants: ACTS.map((a, i) => ({ color: PENNANT_COLORS[i], name: a.name, on: (p.dungeonBest[a.id] ?? 0) > 0 })),
    showcase: [...found].sort((a, b) => b.rarity - a.rarity).slice(0, 3).map((u) => ({ baseId: u.baseId, rarity: u.rarity, uniqueId: u.id })),
    uniquesFound: found.length,
    uniquesTotal: UNIQUES.length,
  };
}
scene.setHallProgress(hallProgress);
let bartTalk = 0;
function hallSpotTip(spot: HallSpot): { title: string; lines: string[] } | null {
  const p = game.profile;
  const prog = hallProgress();
  if (spot.kind === 'trophy') {
    const t = prog.trophies[spot.i];
    const n = p.bestiary[TROPHY_IDS[spot.i]] ?? 0;
    return t.won ? { title: t.name, lines: [t.zone, n > 1 ? `Vaincu ${n} fois.` : 'Vaincu.'] } : { title: 'Trophée à gagner', lines: [t.zone, TROPHY_IDS[spot.i] === 'captain' ? 'Il apparaît rarement (1 %) dans une salle de combat.' : 'Vainquez son gardien pour accrocher sa tête ici.'] };
  }
  if (spot.kind === 'pennants') {
    const on = prog.pennants.filter((q) => q.on);
    return { title: 'Pavillons des zones', lines: on.length ? on.map((q) => `${q.name} : explorée`) : ['Aucune zone explorée. Chaque expédition hisse le pavillon de sa zone.'] };
  }
  if (spot.kind === 'showcase') return { title: 'Vitrine des uniques', lines: [`${prog.uniquesFound} / ${prog.uniquesTotal} uniques trouvés.`, prog.uniquesFound ? 'Les trois plus rares sont exposés. Cliquer : codex.' : 'Le premier unique trouvé sera exposé ici.'] };
  return null;
}
function onHallSpot(spot: HallSpot): void {
  const a = scene.hallAnchor(spot);
  if (!a) return;
  const sp = renderer.toScreen(a.x, a.y);
  if (spot.kind === 'npc') {
    ui.hideSceneTip();
    audio.uiClick();
    ui.npcBubble('bartholome', lineAt(bartholomeLines(game.profile), bartTalk++), sp);
  } else if (spot.kind === 'showcase' && game.profile.unlocks.codex) {
    audio.uiClick();
    codexState.tab = 'uniques';
    ui.openPanel('codex');
  }
}

// ---------------------------------------------------------------------------
// Entrées sur la scène
// ---------------------------------------------------------------------------
stage.addEventListener('pointerdown', (e) => {
  if (ui.panelOpen || dungeon.active) return;
  const v = renderer.toVirtual(e.clientX, e.clientY);
  const spot = chest.phase === 'idle' ? scene.hallSpotAt(v.x, v.y) : null;
  if (spot) return onHallSpot(spot);
  ui.hideNpcBubble();
  const side = chest.phase === 'idle' ? scene.carousel.hit(v.x, v.y) : 0;
  if (side && trioFor(ui.selectedChest)[side < 0 ? 'l' : 'r']?.locked) {
    audio.uiError();
    return;
  }
  if (side) {
    ui.stepChest(side);
    return;
  }
  if (chest.phase === 'opening' || chest.phase === 'revealed' || chest.hitTest(v.x, v.y)) {
    if (chest.phase === 'idle') chest.pokeHover();
    requestOpen();
  }
});
stage.addEventListener('pointermove', (e) => {
  if (dungeon.active) {
    chest.hovered = false;
    return;
  }
  const v = renderer.toVirtual(e.clientX, e.clientY);
  const idle = chest.phase === 'idle' && !ui.panelOpen;
  const over = idle && chest.hitTest(v.x, v.y);
  const side = idle && !over ? scene.carousel.hit(v.x, v.y) : 0;
  if ((over && !chest.hovered) || (side && side !== scene.carousel.hover)) audio.uiHover();
  const spot = idle && !over && !side ? scene.hallSpotAt(v.x, v.y) : null;
  scene.hallHover = spot;
  const st = spot && spot.kind !== 'npc' ? hallSpotTip(spot) : null;
  const an = st && spot ? scene.hallAnchor(spot) : null;
  if (st && an) ui.showSceneTip(st.title, st.lines, renderer.toScreen(an.x, an.y));
  else ui.hideSceneTip();
  chest.hovered = over;
  scene.carousel.hover = side;
  stage.style.cursor = over || side || spot ? 'var(--cur-hand, pointer)' : '';
  // bulle de parchemin : taux, Protection du Destin, coffres disponibles
  if (side) {
    const a = scene.carousel.anchor(side);
    const t = trioFor(ui.selectedChest)[side < 0 ? 'l' : 'r'];
    const sp = renderer.toScreen(a.x, a.y);
    if (t?.locked) {
      ui.hideChestTip();
      ui.showSceneTip(`${CHESTS[t.id].name} — verrouillé`, [chestUnlockHint(game.profile, t.id)], sp);
    } else if (t) ui.showChestTip(t.id, sp, 'above');
  } else if (over) {
    const sp = renderer.toScreen(chest.baseX + 200, chest.chestCenterY);
    ui.showChestTip(ui.selectedChest, sp, 'right');
  } else ui.hideChestTip();
});
stage.addEventListener('pointerleave', () => {
  scene.carousel.hover = 0;
  scene.hallHover = null;
  ui.hideSceneTip();
  ui.hideChestTip();
});

// ---------------------------------------------------------------------------
// Écran de démarrage (déverrouille l'audio au premier geste)
// ---------------------------------------------------------------------------
function boot(): void {
  const isNew = profile().stats.opened === 0;
  let title: TitleScene | null = null;
  let entered = false;
  const enter = () => {
    if (entered) return;
    entered = true;
    audio.unlock();
    audio.startAmbience('hall');
    applySettings();
    screen.style.opacity = '0';
    setTimeout(() => {
      title?.stop();
      screen.remove();
    }, 800);
    chest.arrive(ui.selectedChest);
    if (isNew) setTimeout(() => ui.toast('Cliquez sur le coffre ou appuyez sur OUVRIR', 'info', 'Espace fonctionne aussi.'), 1400);
  };
  const screen = h(
    'div',
    { class: 'boot' },
    h(
      'div',
      null,
      h('div', { class: 'logo' + (params.has('autostart') ? '' : ' pixel') }, h('span', { class: 'l1' }, 'Les Coffres de la '), h('span', { class: 'l2' }, 'Marée Morte')),
      h('div', { class: 'tag-line' }, 'Les coffres des morts ne restent jamais fermés.'),
      h('div', { class: 'menu' }, h('button', { class: 'btn primary', onclick: enter }, isNew ? 'Commencer' : 'Continuer'), h('div', { class: 'small faint' }, isNew ? 'Une sauvegarde locale sera créée automatiquement.' : `Niveau ${profile().level} · ${profile().stats.opened} coffres ouverts`)),
    ),
    h('div', { class: 'credits' }, 'Casque recommandé · Aucun achat réel · Graphismes et musique : Marée Morte (même auteur) · Crédits dans les Options'),
  );
  uiRoot.append(screen);
  if (params.has('autostart')) {
    enter();
    return;
  }
  // Écran titre vivant : tempête en pixel art ; le son démarre au premier geste (politique d'autoplay).
  try {
    title = new TitleScene(screen);
    title.onThunder = (near) => audio.thunder(near);
    title.start();
  } catch {
    title = null; // pas de canevas 2D : l'écran reste lisible sans le décor
  }
  let stormOn = false;
  screen.addEventListener('pointerdown', () => {
    if (stormOn || entered) return;
    stormOn = true;
    audio.unlock();
    applySettings();
    audio.music('sea');
    audio.storm();
  });
}

chest.phase = 'empty';
// Tests visuels (?manual, dev uniquement) : pas de boucle temps réel, le temps
// avance via __test.renderer.advance() — captures image par image déterministes.
if (import.meta.env.DEV && params.has('manual')) renderer.manual = true;
installCursors();
renderer.start();
void materialsReady.finally(boot);

if (import.meta.env.DEV) {
  (window as unknown as { __test: unknown }).__test = {
    game,
    ui,
    renderer,
    chest,
    scene,
    dungeon,
    openChest: (force?: Rarity) => {
      if (chest.phase === 'revealed') ui.closeReveal('keep');
      doOpen(force);
    },
    get last() {
      return lastResult;
    },
    CHESTS,
  };
}
