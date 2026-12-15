/** Panneaux d'aventure : donjons (solo) et coopération. */
import { audio } from '../audio/AudioManager';
import { ACTS } from '../config/gameConfig';
import { formatNumber } from '../core/math';
import { ACT_COMBAT } from '../combat/content';
import { bossOf } from '../combat/DungeonRun';
import type { Game } from '../game/Game';
import type { ChestAnimationController } from '../render/ChestAnimationController';
import { TELE } from '../render/ArenaRenderer';
import type { HallScene } from '../render/HallScene';
import type { Renderer } from '../render/Renderer';
import { glyph, h } from '../ui/dom';
import type { UI } from '../ui/UI';
import type { DungeonMode } from './DungeonMode';
import { KEYS } from './dungeonUI';

export interface AdventureContext {
  game: Game;
  renderer: Renderer;
  scene: HallScene;
  chest: ChestAnimationController;
  applyAct: () => void;
  dungeon: DungeonMode;
  /** Panneau de coopération (fourni par le module réseau). */
  renderCoop?: (body: HTMLElement, ui: UI) => void;
}

const ELEMENT_LABEL: Record<string, string> = { physical: 'Physique', fire: 'Feu', poison: 'Poison', void: 'Ombre' };
let selectedAct = 0;

export function renderDungeon(body: HTMLElement, ui: UI, ctx: AdventureContext): void {
  const p = ui.game.profile;
  const power = ui.game.stats.power;
  if (!selectedAct || selectedAct > p.act) selectedAct = p.act;
  const cards = h('div', { class: 'act-cards' });
  for (const a of ACTS) {
    const unlocked = a.id <= p.act;
    const rec = ACT_COMBAT[a.id - 1].power;
    const boss = bossOf(a.id);
    const ratio = power / rec;
    const best = p.dungeonBest[a.id] ?? 0;
    const defeated = p.bossesDefeated.includes(a.bossId);
    cards.append(
      h(
        'button',
        {
          class: `act-card${unlocked ? '' : ' locked'}${selectedAct === a.id ? ' sel' : ''}`,
          style: `--ac:${a.torch}`,
          disabled: !unlocked,
          onclick: () => {
            selectedAct = a.id;
            audio.uiClick();
            ui.refresh();
          },
        },
        h('div', { class: 'ac-tier' }, `Acte ${a.id} · ${a.tier}`),
        h('div', { class: 'ac-name' }, a.name),
        h('div', { class: 'ac-sub' }, unlocked ? a.subtitle : `Vainquez le gardien de l’acte ${a.id - 1} pour ouvrir cette zone.`),
        h(
          'div',
          { class: 'ac-meta' },
          h('span', null, 'Puissance conseillée ', h('b', { class: ratio >= 1 ? 'ok' : ratio >= 0.8 ? 'mid' : 'low' }, formatNumber(rec))),
          h('span', null, 'Gardien : ', h('b', null, boss.name)),
          h('span', null, 'Élément : ', h('b', null, ELEMENT_LABEL[boss.boss!.element])),
          h('span', null, defeated ? '✔ Gardien vaincu' : best > 0 ? `Meilleure progression : étage ${best + 1}/5` : 'Jamais exploré'),
        ),
      ),
    );
  }
  const act = ACTS[selectedAct - 1];
  const boss = bossOf(selectedAct);
  const rec = ACT_COMBAT[selectedAct - 1].power;
  const enter = h(
    'button',
    {
      class: 'btn primary big',
      onclick: () => {
        audio.uiClick();
        ui.game.setAct(selectedAct);
        ctx.applyAct();
        void ctx.dungeon.enter(selectedAct);
      },
    },
    glyph('dungeon-gate', '#f6dc98'),
    `Entrer : ${act.name}`,
  );
  const warn = power < rec * 0.8 ? h('p', { class: 'small warn' }, `Votre puissance (${formatNumber(power)}) est nettement inférieure à la puissance conseillée. Les mécaniques comptent plus que la puissance, mais le gardien ne pardonnera rien.`) : null;
  const legend = h(
    'div',
    { class: 'tele-legend' },
    h('div', null, h('i', { style: `--c:${TELE.parry}` }), h('b', null, 'Doré'), ' — parez (', h('kbd', null, KEYS.parry), ') au dernier moment'),
    h('div', null, h('i', { style: `--c:${TELE.dodge}` }), h('b', null, 'Rouge'), ' — imparable : changez de couloir (', h('kbd', null, '←'), h('kbd', null, '→'), ')'),
    h('div', null, h('i', { style: `--c:${TELE.all}` }), h('b', null, 'Violet'), ' — tous les couloirs : parez'),
    h('div', null, h('i', { style: `--c:${TELE.punish}` }), h('b', null, 'Bleu nuit'), ' — Regard : ne parez pas, esquivez'),
    h('div', null, h('i', { style: '--c:#ffe08a' }), h('b', null, 'Canalisation'), ' — interrompez avec la Frappe puissante (', h('kbd', null, KEYS.skill), ')'),
  );
  body.append(
    h('p', { class: 'muted' }, 'Une expédition : cinq étages, des choix de route, un gardien. Vos PV et vos potions sont conservés d’une salle à l’autre.'),
    cards,
    h(
      'div',
      { class: 'dg-launch' },
      h('div', null, h('h3', null, boss.name), h('p', { class: 'small' }, boss.boss!.hint), warn),
      enter,
    ),
    h('h3', { class: 'sec' }, 'Lire les attaques'),
    legend,
    h('p', { class: 'small muted' }, 'Butin : les objets des salles suivent les probabilités du Coffre ordinaire ; élites et trésors celles du Coffre renforcé. Le gardien laisse un Coffre de boss (ses reliques exclusives) et, la première fois, un Sceau légendaire garanti.'),
  );
}

export function registerAdventurePanels(ui: UI, ctx: AdventureContext): void {
  ui.registerPanel({ id: 'dungeon', title: 'Donjons', render: (b) => renderDungeon(b, ui, ctx) });
  ui.registerPanel({ id: 'coop', title: 'Coopération', render: (b) => (ctx.renderCoop ? ctx.renderCoop(b, ui) : b.append(h('p', { class: 'muted' }, 'Chargement…'))) });
}
