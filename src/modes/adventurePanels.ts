/** Panneaux d'aventure : donjons (solo) et coopération. */
import type { Game } from '../game/Game';
import type { ChestAnimationController } from '../render/ChestAnimationController';
import type { HallScene } from '../render/HallScene';
import type { Renderer } from '../render/Renderer';
import { h } from '../ui/dom';
import type { UI } from '../ui/UI';

export interface AdventureContext {
  game: Game;
  renderer: Renderer;
  scene: HallScene;
  chest: ChestAnimationController;
  applyAct: () => void;
}

export function registerAdventurePanels(ui: UI, ctx: AdventureContext): void {
  void ctx;
  ui.registerPanel({ id: 'dungeon', title: 'Donjons', render: (b) => b.append(h('p', { class: 'muted' }, 'Bientôt.')) });
  ui.registerPanel({ id: 'coop', title: 'Coopération', render: (b) => b.append(h('p', { class: 'muted' }, 'Bientôt.')) });
}
