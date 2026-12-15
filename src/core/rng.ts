/**
 * Générateurs de nombres aléatoires.
 *
 * - `Rng` : PRNG déterministe (sfc32) utilisé pour la génération procédurale
 *   des objets. Un même seed produit toujours le même objet : c'est ce qui
 *   permet à l'hôte multijoueur de re-vérifier un objet annoncé par un client.
 * - `secureSeed()` : graine issue de `crypto.getRandomValues` pour les tirages
 *   de rareté (indépendants et non prédictibles).
 */

export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: number) {
    // splitmix32 pour étaler la graine sur les 4 registres
    let s = seed >>> 0;
    const next = (): number => {
      s = (s + 0x9e3779b9) >>> 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
      return (z ^ (z >>> 16)) >>> 0;
    };
    this.a = next();
    this.b = next();
    this.c = next();
    this.d = next();
    for (let i = 0; i < 12; i++) this.nextU32();
  }

  /** Entier non signé 32 bits. */
  nextU32(): number {
    const t = (((this.a + this.b) >>> 0) + this.d) >>> 0;
    this.d = (this.d + 1) >>> 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) >>> 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) >>> 0;
    return t >>> 0;
  }

  /** Flottant uniforme dans [0, 1). */
  next(): number {
    return this.nextU32() / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Entier uniforme dans [min, max] (inclus), sans biais (rejet). */
  int(min: number, max: number): number {
    return min + uniformBelow(max - min + 1, () => this.nextU32());
  }

  pick<T>(arr: readonly T[]): T {
    return arr[this.int(0, arr.length - 1)];
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}

/** Entier uniforme dans [0, n) à partir d'une source u32, par rejet (aucun biais de modulo). */
export function uniformBelow(n: number, u32: () => number): number {
  if (n <= 0 || !Number.isFinite(n)) throw new Error(`uniformBelow: borne invalide ${n}`);
  if (n > 4294967296) throw new Error('uniformBelow: borne > 2^32');
  const limit = 4294967296 - (4294967296 % n);
  for (;;) {
    const x = u32();
    if (x < limit) return x % n;
  }
}

const cryptoObj: Crypto | undefined = (globalThis as { crypto?: Crypto }).crypto;

/** u32 cryptographiquement sûr (repli sur Math.random si indisponible). */
export function secureU32(): number {
  if (cryptoObj?.getRandomValues) {
    const buf = new Uint32Array(1);
    cryptoObj.getRandomValues(buf);
    return buf[0] >>> 0;
  }
  return Math.floor(Math.random() * 4294967296) >>> 0;
}

export function secureSeed(): number {
  return secureU32();
}

/** Identifiant aléatoire court (base36), pour les instances d'objets et les messages. */
export function randomId(len = 12): string {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  let s = '';
  for (let i = 0; i < len; i++) s += alphabet[uniformBelow(36, secureU32)];
  return s;
}

/** Hash 32 bits FNV-1a d'une chaîne (pour dériver des graines stables). */
export function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
