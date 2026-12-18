/**
 * Game — façade de la logique de jeu. Détient le profil, applique les
 * systèmes, émet des événements pour l'UI / l'audio et planifie la sauvegarde.
 * Aucune dépendance au rendu : testable et réutilisable par l'hôte réseau.
 */
import { EVO_DMG, EVO_NAMES, evolutionStage } from '../loot/evolution';
import { ACTS, ChestId, CurrencyId, Rarity } from '../config/gameConfig';
import { Emitter } from '../core/events';
import type { Item } from '../loot/LootEngine';
import type { Slot } from '../loot/itemData';
import { canOpen, openChest, OpenResult, RandomSource, SECURE_RANDOM } from './ChestSystem';
import { equip, statsOf, unequip } from './EquipmentSystem';
import { addItem, bulkSalvage, bulkSell, canAdd, expand, Result, salvage, salvageYield, sell, toggleLock } from './InventorySystem';
import { AchievementDef, addXp, checkAchievements, checkUnlocks, claimObjective, claimWeekly, FeatureDef, syncWeekly } from './ProgressionSystem';
import { SaveSystem } from './SaveSystem';
import { newProfile, Profile, Settings } from './state';
import { purify, upgrade, UpgradeOutcome } from './UpgradeSystem';
import { cutGem, identify, socketGem, transmute, unsocketGem } from './CraftSystem';

import type { GemId } from '../loot/gems';
import type { Category } from '../loot/itemData';
import { recordSetPiece, validAppearance, type Appearance } from './collection';

/** Fragments de clé nécessaires pour une Clé rouillée (D22). */
export const KEY_SHARDS = 3;

export interface GameEvents {
  change: void;
  currency: { id: CurrencyId; delta: number };
  levelUp: { level: number };
  unlock: FeatureDef;
  achievement: AchievementDef;
  opened: OpenResult;
  equip: { slot: Slot; item: Item };
  upgrade: { item: Item; outcome: UpgradeOutcome };
  toast: { text: string; kind?: 'info' | 'good' | 'bad' | 'rare'; sub?: string };
  settings: Settings;
}


/** Recyclage automatique (option) : rareté ≤ seuil, jamais un unique ni un objet verrouillé. */
export function autoSalvageable(it: Item, autoMax: number): boolean {
  return autoMax >= 0 && it.rarity <= autoMax && !it.uniqueId && !it.locked;
}

export class Game {
  readonly events = new Emitter<GameEvents>();
  profile: Profile;
  rand: RandomSource = SECURE_RANDOM;

  constructor(readonly save: SaveSystem = new SaveSystem()) {
    const loaded = save.load();
    this.profile = loaded.source === 'new' ? newProfile() : loaded.profile;
    if (loaded.warning) queueMicrotask(() => this.events.emit('toast', { text: loaded.warning!, kind: 'bad' }));
    save.attach(() => this.profile);
    this.after(false);
  }

  get stats() {
    return statsOf(this.profile);
  }

  /** Post-traitement commun après toute action : déblocages, succès, sauvegarde. */
  private after(emitChange = true, before?: Record<CurrencyId, number>): void {
    const p = this.profile;
    for (const f of checkUnlocks(p)) this.events.emit('unlock', f);
    for (const a of checkAchievements(p)) this.events.emit('achievement', a);
    if (before) {
      for (const k of Object.keys(before) as CurrencyId[]) {
        const d = p.currencies[k] - before[k];
        if (d !== 0) this.events.emit('currency', { id: k, delta: d });
      }
    }
    if (emitChange) {
      this.events.emit('change', undefined);
      this.save.schedule();
    }
  }

  private snapshot(): Record<CurrencyId, number> {
    return { ...this.profile.currencies };
  }

  private wrap<T>(fn: () => Result<T>): Result<T> {
    const before = this.snapshot();
    const r = fn();
    if (!r.ok) this.events.emit('toast', { text: r.reason, kind: 'bad' });
    this.after(true, before);
    return r;
  }

  canOpen(id: ChestId) {
    return canOpen(this.profile, id);
  }

  /**
   * Ouvre un coffre. Les conséquences visibles (monnaies, niveau) sont émises
   * par l'appelant via `commitOpen` une fois l'animation de révélation jouée,
   * pour ne jamais divulguer la rareté avant la mise en scène.
   */
  open(id: ChestId, force?: Rarity): Result<OpenResult> {
    const before = this.snapshot();
    const r = openChest(this.profile, id, this.rand, force);
    if (!r.ok) {
      this.events.emit('toast', { text: r.reason, kind: 'bad' });
      return r;
    }
    this.pendingOpen = { result: r.value, before };
    this.save.schedule(); // le résultat est enregistré tout de suite (pas d'abus par rechargement)
    return r;
  }

  private pendingOpen: { result: OpenResult; before: Record<CurrencyId, number> } | null = null;


  /** Appelé au moment de la révélation : déclenche les retours UI. */
  commitOpen(): void {
    const po = this.pendingOpen;
    if (!po) return;
    this.pendingOpen = null;
    this.profile.seenRarity[po.result.item.rarity] = true;
    this.events.emit('opened', po.result);
    for (const lv of po.result.levelUps) this.events.emit('levelUp', { level: lv });
    this.after(true, po.before);
  }

  equip(itemId: string, slot?: Slot) {
    const r = this.wrap(() => equip(this.profile, itemId, slot));
    if (r.ok) {
      const item = this.profile.equipped[r.value.slot]!;
      this.events.emit('equip', { slot: r.value.slot, item });
    }
    return r;
  }

  unequip(slot: Slot) {
    return this.wrap(() => unequip(this.profile, slot));
  }

  sell(itemId: string) {
    return this.wrap(() => sell(this.profile, itemId));
  }

  salvage(itemId: string) {
    return this.wrap(() => salvage(this.profile, itemId));
  }

  bulkSalvage(maxRarity: Rarity, ids?: Set<string>) {
    const before = this.snapshot();
    const r = bulkSalvage(this.profile, maxRarity, ids);
    this.after(true, before);
    return r;
  }

  bulkSell(maxRarity?: Rarity) {
    const before = this.snapshot();
    const r = bulkSell(this.profile, maxRarity);
    this.after(true, before);
    return r;
  }

  toggleLock(itemId: string) {
    return this.wrap(() => toggleLock(this.profile, itemId));
  }

  expandInventory() {
    return this.wrap(() => expand(this.profile));
  }

  upgrade(itemId: string) {
    const r = this.wrap(() => upgrade(this.profile, itemId));
    if (r.ok) {
      const item = [...this.profile.inventory, ...Object.values(this.profile.equipped)].find((i) => i?.id === itemId)!;
      this.events.emit('upgrade', { item, outcome: r.value });
    }
    return r;
  }

  purify(itemId: string) {
    return this.wrap(() => purify(this.profile, itemId));
  }

  identify(itemId: string) {
    return this.wrap(() => identify(this.profile, itemId));
  }

  transmute(ids: readonly string[], category: Category) {
    return this.wrap(() => transmute(this.profile, ids, category));
  }

  cutGem(gem: GemId) {
    return this.wrap(() => cutGem(this.profile, gem));
  }

  socketGem(itemId: string, gem: GemId) {
    return this.wrap(() => socketGem(this.profile, itemId, gem));
  }

  unsocketGem(itemId: string, index: number) {
    return this.wrap(() => unsocketGem(this.profile, itemId, index));
  }

  claim(objectiveId: string) {
    const before = this.snapshot();
    const r = claimObjective(this.profile, objectiveId);
    this.after(true, before);
    return r;
  }

  /** Tire les défis d'une nouvelle semaine si besoin (lot 5.2) ; vrai si la liste a changé. */
  weeklyTick(now = Date.now()): boolean {
    if (!syncWeekly(this.profile, now)) return false;
    this.save.schedule();
    return true;
  }

  claimWeekly(id: string) {
    const before = this.snapshot();
    const r = claimWeekly(this.profile, id);
    this.after(true, before);
    return r;
  }

  markSeen(itemId: string): void {
    const it = this.profile.inventory.find((i) => i.id === itemId);
    if (it && it.isNew) {
      it.isNew = false;
      this.save.schedule();
    }
  }

  markAllSeen(): void {
    let any = false;
    for (const it of this.profile.inventory) if (it.isNew) ((it.isNew = false), (any = true));
    if (any) this.after(true);
  }

  /** Récompenses de combat / donjon (déjà validées par l'appelant ou l'hôte). */
  grant(rewards: Partial<Record<CurrencyId, number>>, xp = 0, items: Item[] = []): number[] {
    const before = this.snapshot();
    for (const [k, v] of Object.entries(rewards) as [CurrencyId, number][]) {
      if (!Number.isFinite(v) || v <= 0) continue;
      this.profile.currencies[k] += Math.floor(v);
      if (k === 'gold') this.profile.stats.goldEarned += Math.floor(v);
    }
    const ups = xp > 0 ? addXp(this.profile, xp) : [];
    for (const it of items) {
      recordSetPiece(this.profile, it);
      if (this.profile.inventory.length < this.profile.invSlots) this.profile.inventory.push(it);
    }
    for (const lv of ups) this.events.emit('levelUp', { level: lv });
    this.after(true, before);
    return ups;
  }

  /**
   * Arme évolutive (lot 2.3) : `n` ennemis vaincus avec l'arme portée. Message quand un palier est franchi.
   */
  weaponKills(n: number): void {
    const w = this.profile.equipped.weapon;
    if (!w || n <= 0) return;
    const before = evolutionStage(w.kills);
    w.kills += n;
    const after = evolutionStage(w.kills);
    if (after > before) this.events.emit('toast', { text: `${w.name} évolue : ${EVO_NAMES[after]} (+${Math.round(EVO_DMG * 100 * after)} % de dégâts de base).`, kind: 'good' });
    this.after(true);
  }

  /**
   * Butin d'une salle de donjon (calculé et validé par l'hôte / la simulation).
   * Les objets sans place dans le sac sont recyclés automatiquement.
   */
  grantLoot(currencies: Partial<Record<CurrencyId, number>>, xp: number, items: Item[]): { kept: Item[]; recycled: Item[]; levelUps: number[] } {
    const p = this.profile;
    const before = this.snapshot();
    for (const [k, v] of Object.entries(currencies) as [CurrencyId, number][]) {
      if (!Number.isFinite(v) || v <= 0 || !(k in p.currencies)) continue;
      p.currencies[k] += Math.floor(v);
      if (k === 'gold') p.stats.goldEarned += Math.floor(v);
    }
    const kept: Item[] = [];
    const recycled: Item[] = [];
    for (const it of items) {
      p.codexBases[it.baseId] = (p.codexBases[it.baseId] ?? 0) | (1 << it.rarity);
      if (it.uniqueId) p.codexUniques[it.uniqueId] = (p.codexUniques[it.uniqueId] ?? 0) + 1;
      recordSetPiece(p, it);
      p.stats.byRarity[it.rarity]++;
      p.stats.best = Math.max(p.stats.best, it.rarity);
      if (canAdd(p)) {
        addItem(p, it);
        kept.push(it);
      } else {
        for (const [k, v] of Object.entries(salvageYield(it)) as [CurrencyId, number][]) p.currencies[k] += v;
        recycled.push(it);
      }
    }
    const levelUps = xp > 0 ? addXp(p, Math.round(xp)) : [];
    for (const lv of levelUps) this.events.emit('levelUp', { level: lv });
    this.after(true, before);
    return { kept, recycled, levelUps };
  }

  /** Boss vaincu : coffre de boss, acte suivant débloqué, statistiques. */
  bossDefeated(act: number, coop: boolean): void {
    const p = this.profile;
    const boss = ACTS[act - 1].bossId;
    p.bossChests.push(act);
    if (!p.bossesDefeated.includes(boss)) p.bossesDefeated.push(boss);
    p.stats.bosses++;
    if (act === p.act && p.act < ACTS.length) p.act++;
    this.endRun(act, 4, coop, true);
  }

  /** Fin d'expédition (victoire ou non). */
  endRun(act: number, floorReached: number, coop: boolean, completed = false): void {
    const p = this.profile;
    p.dungeonBest[act] = Math.max(p.dungeonBest[act] ?? 0, floorReached);
    if (completed) {
      p.stats.dungeons++;
      if (coop) p.stats.coopRuns++;
    }
    this.after(true);
    this.save.flush();
  }

  /** Bestiaire : compte les ennemis vaincus et retient les faiblesses découvertes. */
  recordBestiary(killed: string[], revealed: string[]): void {
    const b = this.profile.bestiary;
    for (const id of killed) b[id] = (b[id] ?? 0) + 1;
    for (const id of revealed) if (!this.profile.weakKnown.includes(id)) this.profile.weakKnown.push(id);
    this.touch();
  }

  /** Fragments de clé (D22) : 3 fragments forment une Clé rouillée. Rend les clés formées et le reste. */
  addKeyShards(n: number): { keys: number; shards: number } {
    const p = this.profile;
    const total = p.keyShards + Math.max(0, Math.floor(n));
    const keys = Math.floor(total / KEY_SHARDS);
    p.keyShards = total % KEY_SHARDS;
    if (keys) p.currencies.shadowKey += keys;
    this.touch();
    return { keys, shards: p.keyShards };
  }

  /** Dépense des doublons (marchand des brumes) ; false si le joueur n'en a pas assez. */
  spendGold(n: number): boolean {
    const p = this.profile;
    if (n < 0 || p.currencies.gold < n) return false;
    p.currencies.gold -= n;
    this.touch();
    return true;
  }

  /** Profondeurs sans fin : retient le record (étages franchis) ; vrai si c'est un nouveau record. */
  recordEndless(act: number, floors: number): boolean {
    const p = this.profile;
    if (floors <= (p.endlessBest[act] ?? 0)) return false;
    p.endlessBest[act] = floors;
    this.touch();
    return true;
  }

  firstBossKill(act: number): boolean {
    return !this.profile.bossesDefeated.includes(ACTS[act - 1].bossId);
  }

  /** Conseils du tutoriel déjà montrés. */
  tipSeen(id: string): boolean {
    return this.profile.tips.includes(id);
  }

  markTip(id: string): void {
    if (!this.profile.tips.includes(id)) {
      this.profile.tips.push(id);
      this.save.schedule();
    }
  }

  /** Apparence du héros (lot 5) : purement visuelle, sans effet de jeu. */
  setAppearance(patch: Partial<Appearance>): void {
    this.profile.appearance = validAppearance({ ...this.profile.appearance, ...patch });
    this.events.emit('change', undefined);
    this.save.schedule(200);
  }

  updateSettings(patch: Partial<Settings>): void {
    Object.assign(this.profile.settings, patch);
    this.events.emit('settings', this.profile.settings);
    this.save.schedule(200);
  }

  setAct(act: number): void {
    if (act >= 1 && act <= this.profile.act) {
      this.profile.currentAct = act;
      this.after(true);
    }
  }

  /** Force les vérifications (après des modifications directes du profil). */
  touch(): void {
    this.after(true);
  }

  reset(): void {
    const settings = this.profile.settings;
    this.save.wipe();
    this.profile = newProfile();
    this.profile.settings = settings;
    this.save.save(this.profile);
    this.after(true);
  }

  replaceProfile(p: Profile): void {
    this.profile = p;
    this.save.save(p);
    this.after(true);
  }
}
