/**
 * Coffre en pixel art (lot 1.3), vu de face et un peu d'en haut, dans le style des coffres de Marée Morte.
 *
 * Il consomme la même pose que l'ancien rendu (`ChestPose` : couvercle, lueur, fente, éclair, serrure, gemme,
 * runes, chaleur, obscurité) : le contrôleur d'animation et ses 10 étapes ne changent pas.
 * Le couvercle est un vrai profil (bandeau + dôme) qui pivote autour de sa charnière arrière ; chaque rangée de
 * pixels de l'écran prend la couleur du segment du profil qui la couvre (le coffre est de face : une rangée
 * couvre toute la largeur), ce qui donne un couvercle qui s'ouvre réellement, intérieur visible, sans flou.
 * Image par image dans un petit tampon (≈ 80 × 60), réutilisé : aucune allocation par image.
 */
import type { ChestPose, ChestStyle } from '../ChestRenderer';
import { hash2 } from '../mm/shared/rng.js';

type Px = number;

const CP = Math.cos(0.5);
const SP = Math.sin(0.5);
const MAX_OPEN = 2.2;
/** Lumière venant d'en haut et de face, dans le plan (y, z) du profil. */
const LY = 0.8;
const LZ = -0.6;
const OUTLINE = 0x140c08;
const RUNE = [
  [0b010, 0b111, 0b010, 0b010, 0b010],
  [0b101, 0b110, 0b100, 0b110, 0b101],
  [0b111, 0b001, 0b011, 0b001, 0b111],
];

const hexPx = (s: string): Px => parseInt(s.slice(1, 7), 16);
const ch = (c: Px, k: number) => (c >> k) & 255;
function mixPx(a: Px, b: Px, t: number): Px {
  const u = Math.max(0, Math.min(1, t));
  const r = ch(a, 16) + (ch(b, 16) - ch(a, 16)) * u;
  const g = ch(a, 8) + (ch(b, 8) - ch(a, 8)) * u;
  const bl = ch(a, 0) + (ch(b, 0) - ch(a, 0)) * u;
  return ((r & 255) << 16) | ((g & 255) << 8) | (bl & 255);
}
function shadePx(c: Px, f: number): Px {
  const k = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return (k(ch(c, 16)) << 16) | (k(ch(c, 8)) << 8) | k(ch(c, 0));
}
/** Rampe de 5 teintes à partir des 3 teintes d'un style (sombre, moyen, clair). */
function ramp(h: [string, string, string]): Px[] {
  const [d, m, l] = h.map(hexPx);
  return [shadePx(d, 0.7), mixPx(d, m, 0.5), m, mixPx(m, l, 0.55), l];
}

export interface PixelChestGeo {
  W: number;
  HB: number;
  D: number;
  HF: number;
  HL: number;
  straps: number[];
  strapW: number;
}

export function chestGeo(k: number): PixelChestGeo {
  const W = Math.round((72 * k) / 2) * 2;
  const sx = Math.round(W * 0.31);
  return { W, HB: Math.round(30 * k), D: Math.round(22 * k), HF: Math.max(3, Math.round(5 * k)), HL: Math.round(11 * k), straps: [-sx, sx], strapW: Math.max(3, Math.round(7 * k)) | 1 };
}

interface Seg {
  y0: number;
  y1: number;
  depth: number;
  facing: number;
  light: number;
  u: number;
  band: boolean;
}

export class PixelChest {
  readonly cv = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private readonly img: ImageData;
  private readonly buf: Uint32Array;
  private readonly mask: Uint8Array;
  readonly geo: PixelChestGeo;
  /** Taille du tampon et origine (centre de l'arête avant basse du coffre). */
  readonly PW: number;
  readonly PH: number;
  readonly ax: number;
  readonly ay: number;
  private readonly profile: { y: number; z: number; band: boolean }[] = [];
  private segs: Seg[] = [];

  constructor(scale = 1) {
    this.geo = chestGeo(scale);
    const G = this.geo;
    this.PW = G.W + 10;
    const top = Math.ceil((G.HB + G.HF + G.HL) * CP + (G.D / 2) * SP);
    // couvercle grand ouvert : il monte jusqu'à environ HB·cos + (HF+HL+D)
    const open = Math.ceil(G.HB * CP + (G.D + G.HF + G.HL) * 1.05);
    this.ay = Math.max(top, open) + 4;
    this.PH = this.ay + 4;
    this.ax = this.PW / 2;
    this.cv.width = this.PW;
    this.cv.height = this.PH;
    this.g = this.cv.getContext('2d')!;
    this.img = this.g.createImageData(this.PW, this.PH);
    this.buf = new Uint32Array(this.img.data.buffer);
    this.mask = new Uint8Array(this.PW * this.PH);
    // profil du couvercle, de l'arête avant basse à l'arête arrière basse (charnière)
    const P = this.profile;
    P.push({ y: G.HB, z: 0, band: true }, { y: G.HB + G.HF, z: 0, band: true });
    const N = 14;
    for (let i = 1; i < N; i++) {
      const phi = (i / N) * Math.PI;
      P.push({ y: G.HB + G.HF + G.HL * Math.sin(phi), z: G.D / 2 - (G.D / 2) * Math.cos(phi), band: false });
    }
    P.push({ y: G.HB + G.HF, z: G.D, band: false }, { y: G.HB, z: G.D, band: true });
    for (let i = 0; i < P.length - 1; i++) this.segs.push({ y0: 0, y1: 0, depth: 0, facing: 0, light: 0, u: i / (P.length - 1), band: P[i].band && P[i + 1].band });
  }

  private put(x: number, y: number, c: Px): void {
    if (x < 0 || y < 0 || x >= this.PW || y >= this.PH) return;
    const i = y * this.PW + x;
    this.buf[i] = (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255)) >>> 0;
    this.mask[i] = 1;
  }

  private get(x: number, y: number): Px {
    const v = this.buf[y * this.PW + x];
    return ((v & 255) << 16) | (v & 0xff00) | ((v >> 16) & 255);
  }

  /** Dessine la pose dans le tampon. `hover` : liseré clair (le coffre se clique). */
  render(style: ChestStyle, pose: ChestPose, time: number, hover = false, grey = false): HTMLCanvasElement {
    const G = this.geo, W = G.W, PW = this.PW, ox = this.ax - W / 2, ay = this.ay;
    this.buf.fill(0);
    this.mask.fill(0);
    const heat = Math.min(1, pose.heat), dark = Math.min(1, pose.dark);
    const tone = (c: Px) => {
      let v = heat > 0.01 ? mixPx(c, 0xff5a1e, heat * 0.35) : c;
      if (grey) {
        const l = Math.round(0.3 * ch(v, 16) + 0.55 * ch(v, 8) + 0.15 * ch(v, 0));
        v = mixPx(v, (l << 16) | (l << 8) | l, 0.8);
      }
      return shadePx(v, 1 - dark * 0.55);
    };
    const wood = ramp(style.wood).map(tone), metal = ramp(style.metal).map(tone), trim = ramp(style.trim).map(tone);
    const gemC = hexPx(style.gem);
    const glowC = (Math.round(pose.glowColor.r) << 16) | (Math.round(pose.glowColor.g) << 8) | Math.round(pose.glowColor.b);
    const glow = Math.min(1.5, pose.glow);
    const strapAt = (x: number) => {
      for (const s of G.straps) if (Math.abs(x - W / 2 - s) <= (G.strapW - 1) / 2) return x - W / 2 - s;
      return 99;
    };
    const heavy = !!style.heavy, ornate = !!style.ornate;
    const edgeW = heavy ? 3 : 2;
    const FH = Math.round(G.HB * CP);

    // --- caisse : face avant ---
    for (let r = 0; r < FH; r++) {
      const py = ay - 1 - r;
      const plank = Math.floor(r / 6);
      const vshade = 0.8 + 0.25 * (r / FH);
      for (let x = 0; x < W; x++) {
        const sd = strapAt(x);
        let c: Px;
        if (x < edgeW || x >= W - edgeW) c = trim[x === 0 || x === W - 1 ? 1 : x < W / 2 ? 3 : 2];
        else if (r === FH - 1) c = wood[0];
        else if (r < 2 || r === FH - 2) c = trim[r === 0 ? 1 : 2];
        else if (sd !== 99) {
          const hw = (G.strapW - 1) / 2;
          c = metal[sd === -hw ? 3 : sd === hw ? 1 : 2];
          if (sd === 0 && r % 5 === 2) c = metal[4];
        } else if (r % 6 === 0) c = wood[0];
        else {
          const h = hash2(plank, Math.floor((x + plank * 7) / 13), 3);
          c = wood[h > 0.55 ? 3 : 2];
          // fil du bois : courts traits horizontaux, sans bruit pixel à pixel
          if (hash2(Math.floor((x + r * 5) / 5), r, 5) < 0.1) c = wood[1];
          if (r % 6 === 1) c = mixPx(c, wood[4], 0.35); // arête haute de la planche
          c = shadePx(c, vshade);
        }
        this.put(ox + x, py, c);
      }
    }
    // filigrane (coffres ouvragés), runes, chaînes
    if (ornate) {
      for (let r = 4; r < FH - 3; r += 12)
        for (let x = edgeW + 4; x < W - edgeW - 4; x += 10) {
          if (strapAt(x) !== 99 || strapAt(x + 1) !== 99 || Math.abs(x - W / 2) < 7) continue;
          this.put(ox + x, ay - 1 - r, trim[3]);
          this.put(ox + x + 1, ay - 2 - r, trim[4]);
          this.put(ox + x + 2, ay - 1 - r, trim[3]);
        }
    }
    if (style.runes) {
      const rc = tone(hexPx(style.runes));
      const k = Math.min(1, 0.25 + pose.runeGlow * 0.75 + 0.08 * Math.sin(time * 2.2));
      const xs = [Math.round(W * 0.1), Math.round(W * 0.42), Math.round(W * 0.55), Math.round(W * 0.86) - 3];
      xs.forEach((x0, i) => {
        if (strapAt(x0) !== 99 || strapAt(x0 + 2) !== 99) return;
        const glyph = RUNE[i % RUNE.length];
        for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) if (glyph[r] & (4 >> b)) this.put(ox + x0 + b, ay - FH + 4 + r, mixPx(wood[0], rc, k));
      });
    }
    if (style.chains) {
      const ic = metal[2], ih = metal[4];
      for (let i = 0; i < W - 4; i++) {
        const x = 2 + i, y = Math.round(3 + (i / (W - 4)) * (FH - 7));
        if ((i & 3) === 0) continue;
        this.put(ox + x, ay - 1 - y, (i & 1) === 0 ? ih : ic);
        this.put(ox + W - 1 - x, ay - 1 - y, (i & 1) === 0 ? ih : ic);
      }
    }
    // serrure
    const lw = ornate ? 11 : 9, lh = 9;
    const lx = ox + W / 2 - Math.floor(lw / 2), ly = ay - FH + 1;
    const broken = pose.lockBroken;
    for (let r = 0; r < lh; r++)
      for (let x = 0; x < lw; x++) {
        const edge = x === 0 || x === lw - 1 || r === lh - 1;
        let c = edge ? metal[1] : metal[r < 2 ? 4 : 3];
        if (style.skull && !broken) {
          // crâne gravé
          const sx = x - Math.floor(lw / 2), sr = r - 3;
          if (sr >= 0 && sr < 4 && Math.abs(sx) <= 2) c = sr === 1 && Math.abs(sx) === 1 ? OUTLINE : trim[4];
          if (sr === 3 && Math.abs(sx) === 2) c = metal[3];
        }
        if (broken && (x + r) % 4 === 0) c = metal[1];
        this.put(lx + x, ly + r + (broken ? 2 : 0), c);
      }
    if (!style.skull || broken) {
      this.put(lx + Math.floor(lw / 2), ly + 4 + (broken ? 2 : 0), OUTLINE);
      this.put(lx + Math.floor(lw / 2), ly + 5 + (broken ? 2 : 0), OUTLINE);
    }
    // gemme au-dessus de la serrure
    const gk = Math.min(1, Math.max(0, pose.gem));
    const gc = mixPx(shadePx(gemC, 0.35), gemC, gk);
    const gx = ox + W / 2, gy = ly - 2 + (broken ? 2 : 0);
    if (!broken) {
      this.put(gx, gy - 1, gc);
      this.put(gx - 1, gy, gc);
      this.put(gx, gy, pose.gem > 1 ? 0xfff6e0 : mixPx(gc, 0xffffff, 0.35));
      this.put(gx + 1, gy, shadePx(gc, 0.75));
      this.put(gx, gy + 1, shadePx(gc, 0.7));
    }
    // pieds
    for (const fx of [2, W - 6]) for (let x = 0; x < 4; x++) for (let r = 0; r < 2; r++) this.put(ox + fx + x, ay + r, metal[r === 0 ? 2 : 1]);

    // --- ouverture : intérieur visible quand le couvercle se lève ---
    const theta = Math.max(-0.05, pose.lid * MAX_OPEN + pose.lidJitter);
    const TD = Math.round(G.D * SP);
    if (theta > 0.04) {
      for (let j = 0; j < TD; j++) {
        const py = ay - FH - 1 - j;
        for (let x = 0; x < W; x++) {
          let c: Px;
          if (x < 2 || x >= W - 2 || j === TD - 1) c = wood[x === 0 || x === W - 1 ? 1 : 3];
          else {
            const depthK = 1 - Math.abs(x - W / 2) / (W / 2);
            c = mixPx(wood[0], glowC, Math.min(1, glow * (0.35 + 0.5 * depthK) * (0.6 + 0.4 * (j / TD))));
          }
          this.put(ox + x, py, c);
        }
      }
    }

    // --- couvercle ---
    const hy = G.HB, hz = G.D;
    const cs = Math.cos(theta), sn = Math.sin(theta);
    const P = this.profile;
    const rotY = (p: { y: number; z: number }) => hy + (p.y - hy) * cs - (p.z - hz) * sn;
    const rotZ = (p: { y: number; z: number }) => hz + (p.y - hy) * sn + (p.z - hz) * cs;
    for (let i = 0; i < this.segs.length; i++) {
      const a = P[i], b = P[i + 1];
      const ya = rotY(a), za = rotZ(a), yb = rotY(b), zb = rotZ(b);
      const s = this.segs[i];
      s.y0 = -(ya * CP + za * SP);
      s.y1 = -(yb * CP + zb * SP);
      s.depth = ((za + zb) / 2) * CP - ((ya + yb) / 2) * SP;
      let ny = zb - za, nz = -(yb - ya);
      const l = Math.hypot(ny, nz) || 1;
      ny /= l;
      nz /= l;
      s.facing = ny * SP - nz * CP;
      s.light = ny * LY + nz * LZ;
    }
    const order = this.segs.slice().sort((p, q) => q.depth - p.depth);
    const jit = 0;
    let lidTop = this.PH;
    for (const s of order) {
      const lo = Math.min(s.y0, s.y1), hi = Math.max(s.y0, s.y1);
      const r0 = Math.floor(lo), r1 = Math.max(r0 + 1, Math.round(hi));
      const outer = s.facing > 0;
      for (let ry = r0; ry < r1; ry++) {
        const py = ay + ry + jit;
        if (py < 0 || py >= this.PH) continue;
        lidTop = Math.min(lidTop, py);
        const lit = outer ? 0.5 + 0.65 * Math.max(0, s.light) + (ry === r0 && s.light > 0.75 ? 0.15 : 0) : 0.5 - 0.25 * s.light;
        for (let x = -1; x <= W; x++) {
          const sd = strapAt(x);
          let c: Px;
          if (x === -1 || x === W) c = trim[1];
          else if (!outer) {
            // dessous du couvercle : bois sombre, éclairé par la lueur du coffre
            const plank = Math.floor(s.u * 5);
            c = shadePx(wood[hash2(plank, Math.floor(x / 13), 7) > 0.5 ? 2 : 1], lit);
            if (hash2(Math.floor((x + plank * 3) / 5), plank, 9) < 0.1) c = wood[1];
            const seamRow = Math.floor(s.u * 5 + 0.08) !== plank;
            if (sd !== 99) {
              const hw = (G.strapW - 1) / 2;
              c = metal[sd === -hw ? 2 : sd === hw ? 0 : 1];
            }
            // la lueur du coffre éclaire surtout le bas du couvercle (près de l'ouverture) ;
            // plafonnée pour que planches et ferrures restent lisibles sous la lumière de la révélation
            const near = 1 - Math.abs(s.u - 0.5) * 1.2;
            c = mixPx(c, glowC, Math.min(0.22, glow * 0.18 * (0.5 + 0.5 * near)));
            if (seamRow && sd === 99) c = wood[0];
            // planches verticales du dessous (joints sombres) et ombre vers le bord libre du couvercle
            if (sd === 99 && (x - 2) % 9 === 0) c = wood[0];
            else if (sd === 99 && (x - 2) % 9 === 1) c = shadePx(c, 1.12);
            c = shadePx(c, 0.78 + 0.22 * Math.max(0, near));
            if (x < 2 || x >= W - 2) c = wood[0];
          } else if (x < edgeW || x >= W - edgeW) c = trim[x < W / 2 ? 3 : 2];
          else if (s.band) c = trim[ry === r0 && s.light > 0.3 ? 3 : 2];
          else if (sd !== 99) {
            const hw = (G.strapW - 1) / 2;
            c = metal[sd === -hw ? 3 : sd === hw ? 1 : 2];
          } else {
            const plank = Math.floor(s.u * 5);
            c = wood[hash2(plank, Math.floor(x / 13), 7) > 0.5 ? 3 : 2];
            if (hash2(Math.floor((x + plank * 3) / 5), plank, 9) < 0.1) c = wood[1];
            if (Math.floor(s.u * 5 + 0.08) !== plank) c = wood[0];
          }
          if (outer) c = shadePx(c, lit);
          this.put(ox + x, py, c);
        }
      }
    }
    // coins arrondis du dôme (vu de face, le couvercle bombé a des épaules rondes)
    if (theta < 0.6 && lidTop < this.PH) {
      const cut = [3, 2, 1, 1];
      for (let i = 0; i < cut.length; i++)
        for (let k = 0; k < cut[i]; k++)
          for (const x of [ox - 1 + k, ox + W - k]) {
            const j = (lidTop + i) * PW + x;
            this.buf[j] = 0;
            this.mask[j] = 0;
          }
    }
    // moraillon (la languette du couvercle sur la serrure)
    if (theta < 0.15 && !broken) {
      const top = ay - FH - Math.round(G.HF * CP);
      for (let r = 0; r < Math.round(G.HF * CP) + 3; r++) for (let x = -1; x <= 1; x++) this.put(ox + W / 2 + x, top + r, metal[x === -1 ? 4 : x === 1 ? 1 : 3]);
    }
    // pointes (coffre du capitaine)
    if (style.spikes && theta < 0.3) {
      for (const fx of [0.12, 0.34, 0.66, 0.88]) {
        const x = ox + Math.round(W * fx);
        this.put(x, lidTop - 1, metal[3]);
        this.put(x, lidTop - 2, metal[4]);
        this.put(x - 1, lidTop - 1, metal[2]);
      }
    }
    // lumière qui fuit par la fente
    if (pose.seam > 0.01 && theta < 0.35) {
      const py = ay - FH - 1;
      const k = Math.min(1, pose.seam);
      for (let x = 1; x < W - 1; x++) {
        if (strapAt(x) !== 99) continue;
        const cur = this.get(ox + x, py);
        this.put(ox + x, py, mixPx(cur, mixPx(glowC, 0xffffff, 0.35), k));
        if (k > 0.5 && hash2(x, Math.floor(time * 12), 11) < (k - 0.5) * 0.5) this.put(ox + x, py - 1, mixPx(this.get(ox + x, py - 1), glowC, 0.6));
      }
    }
    // contour
    const oc = hover ? mixPx(trim[4], 0xfff0c0, 0.5) : OUTLINE;
    const M = this.mask;
    for (let y = 0; y < this.PH; y++)
      for (let x = 0; x < PW; x++) {
        const i = y * PW + x;
        if (M[i]) continue;
        if ((x > 0 && M[i - 1] === 1) || (x < PW - 1 && M[i + 1] === 1) || (y > 0 && M[i - PW] === 1) || (y < this.PH - 1 && M[i + PW] === 1)) {
          this.buf[i] = (0xff000000 | ((oc & 255) << 16) | (oc & 0xff00) | ((oc >> 16) & 255)) >>> 0;
          M[i] = 2;
        }
      }
    // éclair : silhouette qui blanchit
    const fl = Math.min(0.7, pose.flash * 0.6);
    if (fl > 0.01) {
      for (let i = 0; i < this.buf.length; i++) {
        if (!M[i]) continue;
        const v = this.buf[i];
        const r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255;
        this.buf[i] = (0xff000000 | ((b + (255 - b) * fl) << 16) | ((g + (250 - g) * fl) << 8) | (r + (240 - r) * fl)) >>> 0;
      }
    }
    this.g.putImageData(this.img, 0, 0);
    return this.cv;
  }
}
