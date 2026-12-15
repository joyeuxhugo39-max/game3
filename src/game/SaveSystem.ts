/**
 * SaveSystem — sauvegarde locale robuste.
 *
 *  - enveloppe versionnée + somme de contrôle (détection de corruption) ;
 *  - rotation de deux copies de secours ; au chargement, on remonte vers la
 *    plus récente copie valide ;
 *  - écriture différée (regroupe les modifications) + écriture forcée à la
 *    fermeture de l'onglet ;
 *  - export / import d'un code de sauvegarde.
 *
 * Le stockage est abstrait (`KeyValueStore`) : prêt pour une sauvegarde
 * distante sécurisée, et testable en mémoire.
 */
import { hashString } from '../core/rng';
import { deserializeProfile, Profile, SAVE_VERSION, serializeProfile } from './state';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
}

interface Envelope {
  v: number;
  t: number;
  sum: string;
  data: string;
}

const KEY = 'lootrush.save';
const BACKUPS = [`${KEY}.bak1`, `${KEY}.bak2`];

function checksum(data: string): string {
  return (hashString(data) >>> 0).toString(36) + ':' + data.length.toString(36);
}

export type LoadOutcome = { profile: Profile; source: 'main' | 'backup' | 'new'; warning?: string };

export class SaveSystem {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastBackup = 0;
  /** Fonction fournissant le profil courant (pour les écritures différées). */
  private provider: (() => Profile) | null = null;
  lastSavedAt = 0;

  constructor(private store: KeyValueStore = safeLocalStorage()) {}

  attach(provider: () => Profile): void {
    this.provider = provider;
    if (typeof window !== 'undefined') {
      const flush = () => this.flush();
      window.addEventListener('pagehide', flush);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flush();
      });
    }
  }

  private wrap(p: Profile): string {
    const data = serializeProfile(p);
    const env: Envelope = { v: SAVE_VERSION, t: Date.now(), sum: checksum(data), data };
    return JSON.stringify(env);
  }

  private unwrap(text: string | null): Profile | null {
    if (!text) return null;
    try {
      const env = JSON.parse(text) as Envelope;
      if (typeof env.data !== 'string' || env.sum !== checksum(env.data)) return null;
      if (env.v > SAVE_VERSION) return null;
      return deserializeProfile(env.data);
    } catch {
      return null;
    }
  }

  load(): LoadOutcome {
    const main = this.store.getItem(KEY);
    const p = this.unwrap(main);
    if (p) return { profile: p, source: 'main' };
    for (const k of BACKUPS) {
      const b = this.unwrap(this.store.getItem(k));
      if (b) return { profile: b, source: 'backup', warning: main ? 'La sauvegarde principale était endommagée : une copie de secours a été restaurée.' : undefined };
    }
    // Rien de valide : on conserve la sauvegarde illisible pour diagnostic.
    if (main) this.store.setItem(`${KEY}.corrupt`, main);
    return { profile: null as unknown as Profile, source: 'new', warning: main ? 'Sauvegarde illisible : une nouvelle partie a été créée (l’ancienne est conservée à part).' : undefined };
  }

  /** Écrit immédiatement. Renvoie false si le stockage a échoué (quota, navigation privée…). */
  save(p: Profile): boolean {
    p.updatedAt = Date.now();
    const text = this.wrap(p);
    try {
      const now = Date.now();
      // Rotation des copies de secours au plus toutes les 60 s.
      if (now - this.lastBackup > 60_000) {
        const prev = this.store.getItem(KEY);
        if (prev && this.unwrap(prev)) {
          const b1 = this.store.getItem(BACKUPS[0]);
          if (b1) this.store.setItem(BACKUPS[1], b1);
          this.store.setItem(BACKUPS[0], prev);
        }
        this.lastBackup = now;
      }
      this.store.setItem(KEY, text);
      this.lastSavedAt = now;
      return true;
    } catch {
      return false;
    }
  }

  /** Programme une écriture (regroupe les changements rapprochés). */
  schedule(delay = 600): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.provider) this.save(this.provider());
    }, delay);
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.provider) this.save(this.provider());
  }

  exportCode(p: Profile): string {
    const text = this.wrap(p);
    return btoa(unescape(encodeURIComponent(text)));
  }

  importCode(code: string): Profile {
    let text: string;
    try {
      text = decodeURIComponent(escape(atob(code.trim())));
    } catch {
      throw new Error('Code de sauvegarde invalide.');
    }
    const p = this.unwrap(text);
    if (!p) throw new Error('Code de sauvegarde corrompu ou incompatible.');
    return p;
  }

  wipe(): void {
    this.store.removeItem(KEY);
    for (const k of BACKUPS) this.store.removeItem(k);
  }
}

function safeLocalStorage(): KeyValueStore {
  try {
    const ls = globalThis.localStorage;
    const probe = '__lr_probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return new MemoryStore();
  }
}
