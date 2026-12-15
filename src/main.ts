import './ui/styles.css';
import { audio } from './audio/AudioManager';
import { CHESTS, Rarity } from './config/gameConfig';
import { secureSeed } from './core/rng';
import { createItem } from './loot/LootEngine';
import { rollRarity } from './loot/RaritySystem';
import { ChestAnimationController } from './render/ChestAnimationController';
import { HallScene } from './render/HallScene';
import { renderIcon, specForItem } from './render/ItemIcons';
import { Renderer } from './render/Renderer';

const stage = document.getElementById('stage')!;
const renderer = new Renderer(stage);
const params = new URLSearchParams(location.search);
renderer.setQuality((params.get('q') as 'high' | 'low') ?? 'high');
void renderer.loadMaterials(import.meta.env.BASE_URL);

const chest = new ChestAnimationController(renderer, {
  onReveal: (item) => console.log('reveal', item.name),
  onCinematic: () => {},
  onTitle: () => {},
  onEnvironment: () => {},
});
const scene = new HallScene(renderer, chest);
chest.arrive('ordinary');

renderer.onUpdate((dt, time) => scene.update(dt, time));
renderer.onRender((_dt, time) => {
  scene.render(time);
  renderer.endScene();
});
renderer.start();

function openChest(force?: Rarity) {
  audio.unlock();
  if (chest.phase === 'revealed') {
    chest.dismiss('ordinary', null);
    return;
  }
  if (chest.phase !== 'idle') {
    chest.skip();
    return;
  }
  const rarity = force ?? rollRarity(CHESTS.ordinary.weights);
  const item = createItem({ seed: secureSeed(), rarity, ilvl: 5, source: 'ordinary', act: 1 });
  chest.open(item, renderIcon(specForItem(item)), { quick: false, skippable: true });
}

window.addEventListener('pointerdown', () => openChest(params.has('force') ? (Number(params.get('force')) as Rarity) : undefined));
(window as unknown as { __test: unknown }).__test = { openChest, renderer, chest };
