/** Panneau d'aventure : donjons (solo ; pas de coopération, D1). */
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

export interface AdventureContext {
  game: Game;
  renderer: Renderer;
  scene: HallScene;
  chest: ChestAnimationController;
  applyAct: () => void;
  dungeon: DungeonMode;
}

const ELEMENT_LABEL: Record<string, string> = { physical: 'Physique', fire: 'Feu', poison: 'Poison', void: 'Malédiction' };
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
        h('div', { class: 'ac-tier' }, `Zone ${a.id} · ${a.tier}`),
        h('div', { class: 'ac-name' }, a.name),
        h('div', { class: 'ac-sub' }, unlocked ? a.subtitle : `Vainquez le boss de la zone ${a.id - 1} pour ouvrir celle-ci.`),
        h(
          'div',
          { class: 'ac-meta' },
          h('span', null, 'Puissance conseillée ', h('b', { class: ratio >= 1 ? 'ok' : ratio >= 0.8 ? 'mid' : 'low' }, formatNumber(rec))),
          h('span', null, 'Boss : ', h('b', null, boss.name)),
          h('span', null, 'Élément : ', h('b', null, ELEMENT_LABEL[boss.boss!.element])),
          h('span', null, defeated ? '✔ Boss vaincu' : best > 0 ? `Meilleure progression : étage ${best + 1}/5` : 'Jamais exploré'),
          defeated ? h('span', null, 'Profondeurs : ', h('b', null, p.endlessBest[a.id] ? `record ${p.endlessBest[a.id]} étages` : 'aucun record')) : null,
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
  const deepOpen = p.bossesDefeated.includes(act.bossId);
  const deep = h(
    'button',
    {
      class: 'btn big dg-deep',
      disabled: !deepOpen,
      title: deepOpen ? 'Les cartes s’enchaînent, chaque gardien ouvre la suivante, plus bas. Rentrez quand vous voulez avec le coffre.' : 'Vainquez d’abord le gardien de cette zone.',
      onclick: () => {
        audio.uiClick();
        ui.game.setAct(selectedAct);
        ctx.applyAct();
        void ctx.dungeon.enter(selectedAct, true);
      },
    },
    glyph('vortex', '#f6dc98'),
    deepOpen ? `Profondeurs sans fin (record : ${p.endlessBest[selectedAct] ?? 0})` : 'Profondeurs sans fin (gardien à vaincre)',
  );
  const warn = power < rec * 0.8 ? h('p', { class: 'small warn' }, `Votre puissance (${formatNumber(power)}) est nettement inférieure à la puissance conseillée. Les mécaniques comptent plus que la puissance, mais le gardien ne pardonnera rien.`) : null;
  const legend = h(
    'div',
    { class: 'tele-legend' },
    h('div', null, h('i', { style: `--c:${TELE.parry}` }), h('b', null, 'Doré'), ' — Garde (', h('kbd', null, '2'), ') : la pare entièrement'),
    h('div', null, h('i', { style: `--c:${TELE.dodge}` }), h('b', null, 'Rouge'), ' — imparable : Briser (', h('kbd', null, '3'), ') l’interrompt'),
    h('div', null, h('i', { style: `--c:${TELE.all}` }), h('b', null, 'Violet'), ' — zone : la Garde en retient la moitié'),
    h('div', null, h('i', { style: `--c:${TELE.punish}` }), h('b', null, 'Bleu nuit'), ' — Regard : ne gardez pas, frappez'),
    h('div', null, h('i', { style: '--c:#ffe08a' }), h('b', null, 'Canalisation'), ' — Briser (', h('kbd', null, '3'), ') l’interrompt'),
  );
  body.append(
    h('p', { class: 'muted' }, 'Une expédition : cinq étages, des choix de route, un gardien. Vos PV et vos potions sont conservés d’une salle à l’autre. Un coffre d’expédition grandit à chaque salle : rentrez avec lui quand vous voulez, il est perdu si vous tombez.'),
    cards,
    h(
      'div',
      { class: 'dg-launch' },
      h('div', null, h('h3', null, boss.name), h('p', { class: 'small' }, boss.boss!.hint), warn),
      h('div', { class: 'dg-launch-btns' }, enter, deep),
    ),
    h('h3', { class: 'sec' }, 'Lire les attaques'),
    legend,
    h('p', { class: 'small muted' }, 'Butin : les objets des salles suivent les probabilités du Coffre ordinaire ; élites et trésors celles du Coffre renforcé. Le gardien laisse un Coffre de boss (ses reliques exclusives) et, la première fois, un Sceau légendaire garanti.'),
  );
}

export function registerAdventurePanels(ui: UI, ctx: AdventureContext): void {
  ui.registerPanel({ id: 'dungeon', title: 'Donjons', render: (b) => renderDungeon(b, ui, ctx) });
}
