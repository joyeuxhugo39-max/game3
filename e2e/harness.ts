/**
 * Banc d'essai partagé par les tests Playwright et les outils visuels.
 *
 * Déterminisme (deux exécutions → la même image) :
 *  1. Math.random et crypto.getRandomValues sont remplacés par un générateur à
 *     graine (script injecté avant le chargement) ;
 *  2. le temps du jeu n'avance que par `advance()` (URL `?manual`) ;
 *  3. les minuteries de la page (setTimeout, rAF, performance.now) passent par
 *     l'horloge simulée de Playwright, avancée en même temps que le jeu — sans
 *     cela, les effets DOM et sonores consomment l'aléa à des instants variables
 *     et décalent les particules.
 */
import { expect, type Page } from '@playwright/test';

export const DEFAULT_SEED = 1337;

/** Raretés (indices de l'enum Rarity). */
export const R = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 } as const;
export type RarityName = keyof typeof R;

export type Preset = 'fresh' | 'midgame' | 'veteran';

export interface Booted {
  errors: string[];
}

/** Script injecté avant le chargement de la page : aléa à graine. */
function seedRandom(seed: number): void {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Math.random = next;
  const fill = <T extends ArrayBufferView | null>(arr: T): T => {
    if (arr) {
      const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(next() * 256);
    }
    return arr;
  };
  Object.defineProperty(crypto, 'getRandomValues', { value: fill, configurable: true });
}

/** Pages lancées en temps réel (mesures de performance) : pas d'horloge simulée. */
const realTimePages = new WeakSet<Page>();

/**
 * Lance le jeu sur une sauvegarde vierge et attend la fin de l'écran titre.
 * Ensuite, l'horloge de la page est en pause : utiliser `advance()`.
 * `realTime: true` (outil de performance uniquement) : pas d'horloge simulée, pour que
 * `performance.now()` mesure le vrai temps ; les images ne sont alors plus reproductibles.
 */
export async function bootGame(page: Page, opts: { seed?: number; preset?: Preset; realTime?: boolean } = {}): Promise<Booted> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  if (opts.realTime) realTimePages.add(page);
  // date fixe : les défis de la semaine (tirés selon la semaine) restent les mêmes d'une exécution à l'autre
  else await page.clock.install({ time: new Date('2026-12-16T12:00:00Z') });
  await page.addInitScript(seedRandom, opts.seed ?? DEFAULT_SEED);
  await page.goto('/?autostart&manual');
  await page.waitForFunction(() => !!(window as any).__test && !document.querySelector('.boot'), null, { timeout: 45_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  if (!opts.realTime) {
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 1000);
  }
  await advance(page, 2.5);
  if (opts.preset && opts.preset !== 'fresh') await applyPreset(page, opts.preset);
  return { errors };
}

/**
 * Avance le temps du jeu (pas fixe de 1/60 s), les minuteries de la page (horloge
 * Playwright) ET les animations DOM (WAAPI/CSS) du même délai.
 *
 * Les animations DOM suivent normalement l'horloge réelle du document : un `await
 * el.animate(...).finished` dans le jeu reprendrait à un instant variable du temps
 * de jeu (image non reproductible). Ici, chaque animation est mise en pause à sa
 * première apparition puis avancée à la main : tout le rendu dépend uniquement du
 * temps de jeu simulé.
 */
export async function advance(page: Page, seconds: number): Promise<void> {
  const step = 0.1;
  for (let left = seconds; left > 1e-6; left -= step) {
    const d = Math.min(step, left);
    await page.evaluate((s) => {
      (window as any).__test.renderer.advance(s);
      const dt = s * 1000;
      for (const a of document.getAnimations()) {
        const any = a as Animation & { __lr?: boolean };
        if (!any.__lr) {
          any.__lr = true;
          a.pause();
          a.currentTime = 0;
          continue;
        }
        if (a.playState === 'finished') continue;
        const t = Number(a.currentTime ?? 0) + dt;
        const end = Number(a.effect?.getComputedTiming().endTime ?? Infinity);
        // Tolérance d'1 ms : un pas de 1/15 s tombe à 2799,99… ms pour une fin à 2800 ; le navigateur arrondit ce
        // temps à la fin, l'animation en pause sort alors de getAnimations() sans jamais se terminer, et ce qui
        // attend sa fin (retrait d'un titre, annonce suivante) n'arrivait jamais.
        if (Number.isFinite(end) && t >= end - 1) a.finish();
        else a.currentTime = t;
      }
    }, d);
    if (!realTimePages.has(page)) await page.clock.runFor(Math.round(d * 1000));
  }
}

/** Avance par pas de 0,1 s jusqu'à ce que `pred` soit vrai (ou échec au bout de `maxSeconds`). */
export async function advanceUntil(page: Page, pred: () => boolean, maxSeconds = 20, what = 'condition'): Promise<void> {
  for (let t = 0; t <= maxSeconds; t += 0.1) {
    if (await page.evaluate(pred)) return;
    await advance(page, 0.1);
  }
  throw new Error(`advanceUntil : ${what} non atteint en ${maxSeconds} s de temps de jeu`);
}

/** Alias historique : `advance` synchronise désormais toujours les animations DOM. */
export const advanceSynced = advance;

/**
 * Profils types :
 *  - midgame : 30 coffres ouverts, niveau ~24, équipement du meilleur butin ;
 *  - veteran : midgame + les 4 actes débloqués.
 * Les conseils de tutoriel du donjon sont marqués comme vus (images stables).
 */
export async function applyPreset(page: Page, preset: Preset): Promise<void> {
  await page.evaluate((preset) => {
    const t = (window as any).__test;
    const g = t.game;
    const seq = [0, 0, 1, 0, 2, 0, 1, 0, 3, 0, 1, 2, 0, 0, 4, 1, 0, 2, 0, 1, 3, 0, 0, 1, 2, 0, 5, 0, 1, 0];
    for (const r of seq) g.open('ordinary', r);
    g.grant({ gold: 25000, iron: 400, essence: 120, ember: 30, voidshard: 6 }, 60000, []);
    const best: Record<string, any> = {};
    for (const it of g.profile.inventory) if (!best[it.category] || it.rarity > best[it.category].rarity) best[it.category] = it;
    // objets scellés (Épique+, lot 2.4) : identifiés d'office pour la mise en place
    for (const it of g.profile.inventory) it.sealed = false;
    for (const it of Object.values(best)) if (it.reqLevel <= g.profile.level) g.equip(it.id);
    g.markAllSeen();
    for (const id of ['turn', 'guard', 'heavy', 'zone', 'gaze', 'channel', 'weak']) g.markTip(id);
    if (preset === 'veteran') g.profile.act = 4;
    g.touch();
  }, preset);
  await advance(page, 0.5);
}

/** Ouvre un coffre en forçant la rareté (dev) et attend la révélation complète. */
export async function openChestAndSettle(page: Page, rarity: number, extra = 1.2): Promise<void> {
  await page.evaluate((r) => (window as any).__test.openChest(r), rarity);
  await advanceUntil(page, () => (window as any).__test.chest.phase === 'revealed', 30, 'révélation du coffre');
  await advance(page, extra);
  await expect(page.locator('.reveal-box')).not.toBeEmpty();
}

export async function openPanel(page: Page, id: string): Promise<void> {
  await page.evaluate((id) => (window as any).__test.ui.openPanel(id), id);
  await expect(page.locator('.modal')).toBeVisible();
  await advance(page, 0.3);
}

export async function closePanel(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).__test.ui.closePanel());
}

/** Entre dans le donjon de l'acte donné et attend la carte. */
export async function enterDungeon(page: Page, act = 1): Promise<void> {
  await page.evaluate((act) => {
    void (window as any).__test.dungeon.enter(act);
  }, act);
  await expect(page.locator('.dg-map')).toBeVisible({ timeout: 15_000 });
  await advance(page, 0.5);
}

/** Choisit le premier nœud accessible et attend le combat. */
export async function startFirstFight(page: Page): Promise<void> {
  await page.locator('.dg-node.can').first().click();
  await advanceUntil(page, () => (window as any).__test.dungeon.phase === 'combat', 10, 'début du combat');
}

/** Saute directement au gardien (outil de test : ignore les étages intermédiaires). */
export async function jumpToBoss(page: Page): Promise<void> {
  await page.evaluate(() => {
    const d = (window as any).__test.dungeon;
    const run = d.run;
    const boss = run.map.nodes.find((n: any) => n.kind === 'boss');
    const prev = run.map.nodes.find((n: any) => n.next.includes(boss.id));
    d.sim = null;
    d.phase = 'map';
    run.at = prev.id;
    run.cleared.push(prev.id);
    d.enterNode(boss.id);
  });
  // introduction cinématique du gardien (≈ 3,8 s, minuteries de la page)
  await advanceUntil(page, () => (window as any).__test.dungeon.phase === 'combat', 15, 'fin de l’introduction du gardien');
}

/**
 * Remplace les ennemis du combat en cours (outil de test : composer une rencontre précise, par exemple
 * tout le bestiaire d'un acte). Les ennemis apparaissent aussitôt (animation de surgissement).
 */
export async function stageFight(page: Page, spawns: { id: string; lane: number; row: number }[]): Promise<void> {
  await page.evaluate((spawns) => {
    const sim = (window as any).__test.dungeon.sim;
    sim.enemies.length = 0;
    for (const s of spawns) sim.spawn(s, 0);
  }, spawns);
}

/** Bestiaire de l'acte 1 au complet : guerrier, brute, archer, nécromancien. */
export const ACT1_ROSTER = [
  { id: 'a1_necro', lane: 0, row: 0 },
  { id: 'a1_brute', lane: 1, row: 0 },
  { id: 'a1_skel', lane: 2, row: 0 },
  { id: 'a1_archer', lane: 2, row: 1 },
];

/** Bestiaire complet d'un acte (mêmes couloirs et rangs que ACT1_ROSTER). */
export function actRoster(act: number): { id: string; lane: number; row: number }[] {
  const ids: Record<number, string[]> = {
    1: ['a1_necro', 'a1_brute', 'a1_skel', 'a1_archer'],
    2: ['a2_druid', 'a2_sylvan', 'a2_ghoul', 'a2_thorn'],
    3: ['a3_priest', 'a3_colossus', 'a3_drowned', 'a3_xbow'],
    4: ['a4_voice', 'a4_devourer', 'a4_spawn', 'a4_eye'],
    5: ['a5_bell', 'a5_crab', 'a5_drowned', 'a5_guard'],
  };
  return ids[act].map((id, i) => ({ id, lane: [0, 1, 2, 2][i], row: [0, 0, 0, 1][i] }));
}

async function actScene(page: Page, act: number, boss: boolean): Promise<void> {
  await applyPreset(page, 'veteran');
  if (act > 4) await page.evaluate((a) => ((window as any).__test.game.profile.act = a), act);
  await enterDungeon(page, act);
  if (boss) {
    await jumpToBoss(page);
    await advanceUntilPlayerTurn(page);
  } else {
    await startFirstFight(page);
    await stageFight(page, actRoster(act));
  }
  await advance(page, 1.5);
}

/** Tour par tour : attend que le joueur ait la main (intentions des ennemis affichées). */
export async function advanceUntilPlayerTurn(page: Page, maxSeconds = 12): Promise<void> {
  await advanceUntil(page, () => {
    const v = (window as any).__test.dungeon.sim?.view();
    return !!v && v.phase === 'player' && !v.busy;
  }, maxSeconds, 'tour du joueur');
}

/** Scènes nommées : état de départ = jeu démarré (bootGame). */
export const SCENES: Record<string, (page: Page) => Promise<void>> = {
  hall: async (page) => {
    await applyPreset(page, 'midgame');
    await advance(page, 1.5);
  },
  'hall-fresh': async (page) => {
    await advance(page, 1.5);
  },
  // outil (hors régression) : aperçu cadenassé du prochain coffre (U18), survolé
  'hall-locked': async (page) => {
    await advance(page, 1.5);
    const pt = await page.evaluate(() => {
      const t = (window as any).__test;
      const a = t.scene.carousel.anchor(1);
      return t.renderer.toScreen(a.x, a.y + 60);
    });
    await page.mouse.move(pt.x, pt.y);
    await advance(page, 0.4);
  },
  // outil (hors régression) : onglet « Semaine » des objectifs, un défi accompli
  'hall-weekly': async (page) => {
    await applyPreset(page, 'veteran');
    await page.evaluate(() => {
      const t = (window as any).__test;
      t.game.weeklyTick();
      t.game.profile.stats.opened += 45;
      t.game.touch();
    });
    await page.locator('.obj-tab', { hasText: 'Semaine' }).click();
    await advance(page, 4);
  },
  // outil (hors régression) : cave d'un joueur avancé — trophées, pavillons, vitrine ; bulle de Bartholomé ouverte
  'hall-trophies': async (page) => {
    await applyPreset(page, 'veteran');
    await page.evaluate(() => {
      const p = (window as any).__test.game.profile;
      p.bossesDefeated.push('warden', 'briarmother');
      p.bestiary.warden = 3;
      p.bestiary.briarmother = 1;
      p.bestiary.captain = 1;
      p.dungeonBest[1] = 5;
      p.dungeonBest[2] = 5;
      p.dungeonBest[3] = 2;
    });
    await advance(page, 4);
    await page.evaluate(() => {
      const t = (window as any).__test;
      const a = t.scene.hallAnchor({ kind: 'npc', id: 'bartholome' });
      const s = t.renderer.toScreen(a.x, a.y);
      t.ui.npcBubble('bartholome', 'Les morts du cimetière gardent des coffres. Prends un peu de bouteille avant d’aller les leur voler.', s);
    });
    await advance(page, 0.5);
  },
  'reveal-common': async (page) => openChestAndSettle(page, R.common),
  'reveal-uncommon': async (page) => openChestAndSettle(page, R.uncommon),
  'reveal-rare': async (page) => openChestAndSettle(page, R.rare),
  'reveal-epic': async (page) => openChestAndSettle(page, R.epic),
  'reveal-legendary': async (page) => openChestAndSettle(page, R.legendary),
  'reveal-mythic': async (page) => openChestAndSettle(page, R.mythic),
  'panel-inventory': async (page) => (await applyPreset(page, 'midgame'), openPanel(page, 'inventory')),
  'panel-character': async (page) => (await applyPreset(page, 'midgame'), openPanel(page, 'character')),
  'panel-forge': async (page) => (await applyPreset(page, 'midgame'), openPanel(page, 'forge')),
  'panel-codex': async (page) => (await applyPreset(page, 'midgame'), openPanel(page, 'codex')),
  // outil (hors régression) : Codex › Bestiaire avec quelques ennemis vaincus et faiblesses connues
  'panel-bestiary': async (page) => {
    await applyPreset(page, 'midgame');
    await page.evaluate(() => (window as any).__test.game.recordBestiary(['a1_skel', 'a1_skel', 'a1_archer', 'a1_brute', 'warden', 'a2_ghoul'], ['a1_skel', 'a1_archer', 'warden']));
    await openPanel(page, 'codex');
    await page.locator('.tabs .tab', { hasText: 'Bestiaire' }).click();
    await advance(page, 0.5);
  },
  // outil (hors régression) : Codex › Ensembles avec quelques pièces trouvées
  'panel-sets': async (page) => {
    await applyPreset(page, 'midgame');
    await page.evaluate(() => {
      const p = (window as any).__test.game.profile;
      p.codexSets = { morgane: 0b1011, kraken: 0b0001, bokor: 0b1111 };
    });
    await openPanel(page, 'codex');
    await page.locator('.tabs .tab', { hasText: 'Ensembles' }).click();
    await advance(page, 0.5);
  },
  // outil (hors régression) : Héros › Apparence
  'panel-look': async (page) => {
    await applyPreset(page, 'midgame');
    await openPanel(page, 'character');
    await page.locator('.doll-look').click();
    await page.locator('.app-btn[aria-label="Cheveux suivant"]').click();
    await page.locator('.app-btn[aria-label="Coiffure suivant"]').click();
    await advance(page, 0.5);
  },
  'panel-rates': async (page) => (await applyPreset(page, 'midgame'), openPanel(page, 'rates')),
  'panel-dungeon': async (page) => (await applyPreset(page, 'midgame'), openPanel(page, 'dungeon')),
  'dungeon-map': async (page) => {
    await applyPreset(page, 'midgame');
    await enterDungeon(page, 1);
  },
  'dungeon-combat': async (page) => {
    await applyPreset(page, 'midgame');
    await enterDungeon(page, 1);
    await startFirstFight(page);
    await advanceUntilPlayerTurn(page);
    await advance(page, 1.2);
  },
  // outil (hors régression) : les quatre ennemis de l'acte 1 dans la même image
  'dungeon-act1': async (page) => {
    await applyPreset(page, 'midgame');
    await enterDungeon(page, 1);
    await startFirstFight(page);
    await stageFight(page, ACT1_ROSTER);
    await advance(page, 1.2);
  },
  // outils (hors régression) : bestiaire et gardien de chaque zone (vue en pixel art, lot 4)
  'dungeon-act2': (page) => actScene(page, 2, false),
  'dungeon-act3': (page) => actScene(page, 3, false),
  'dungeon-act4': (page) => actScene(page, 4, false),
  'dungeon-boss2': (page) => actScene(page, 2, true),
  'dungeon-boss3': (page) => actScene(page, 3, true),
  'dungeon-boss4': (page) => actScene(page, 4, true),
  'dungeon-act5': (page) => actScene(page, 5, false),
  'dungeon-boss5': (page) => actScene(page, 5, true),
  // outils (hors régression) : lot 4.2 — choix après une salle, marchand, mimique, capitaine
  'dungeon-room': async (page) => {
    await applyPreset(page, 'midgame');
    await enterDungeon(page, 1);
    await startFirstFight(page);
    await advanceUntilPlayerTurn(page);
    await page.evaluate(() => {
      const sim = (window as any).__test.dungeon.sim;
      for (const e of sim.enemies) (e.hp = 0), (e.alive = false);
      sim.outcome = 'victory';
    });
    await advanceUntil(page, () => (window as any).__test.dungeon.phase === 'modal', 10, 'choix après la salle');
    await advance(page, 1);
  },
  'dungeon-merchant': async (page) => {
    await applyPreset(page, 'midgame');
    await enterDungeon(page, 2);
    await page.evaluate(() => {
      const d = (window as any).__test.dungeon;
      d.run.at = 0;
      d.showMerchant(d.run.map.nodes[1]);
    });
    await advance(page, 1);
  },
  'dungeon-mimic': async (page) => {
    await applyPreset(page, 'midgame');
    await enterDungeon(page, 1);
    await startFirstFight(page);
    await stageFight(page, [{ id: 'mimic', lane: 1, row: 0 }, { id: 'captain', lane: 2, row: 1 }]);
    await advance(page, 1.5);
  },
  // outil (hors régression) : écran de victoire du gardien (combat conclu d'office)
  'dungeon-bosswin': async (page) => {
    await applyPreset(page, 'veteran');
    await enterDungeon(page, 1);
    await jumpToBoss(page);
    await advanceUntilPlayerTurn(page);
    await page.evaluate(() => {
      const sim = (window as any).__test.dungeon.sim;
      for (const e of sim.enemies) (e.hp = 0), (e.alive = false);
      sim.outcome = 'victory';
    });
    await advanceUntil(page, () => (window as any).__test.dungeon.phase === 'modal', 10, 'écran de victoire');
    await advance(page, 1.5);
  },
  'dungeon-boss': async (page) => {
    await applyPreset(page, 'veteran');
    await enterDungeon(page, 1);
    await jumpToBoss(page);
    await advanceUntilPlayerTurn(page);
    await advance(page, 2.0);
  },
};
