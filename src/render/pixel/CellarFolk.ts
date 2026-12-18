/**
 * La cave qui raconte la partie (lots 5.1 et 5.3), peinte dans l'espace d'art de `CellarScene` :
 * - Bartholomé, le tavernier (`humanSheet` de Marée Morte), sous la lanterne de gauche ; il tourne parfois la tête
 *   vers le coffre ;
 * - les trophées des gardiens vaincus (tête du gardien sur un écu de bois) dans la voûte, silhouettes noires pour
 *   ceux qui restent à battre ;
 * - les pavillons des zones explorées, en guirlande sous la clé de voûte ;
 * - la vitrine des uniques sous la lanterne de droite (trois plus beaux uniques trouvés).
 * Hasard : aucun (tout dépend du temps et de la progression). Les zones cliquables sont rendues par `hit`.
 */
import { NPCS } from '../../game/npcs';
import { humanSheet, mobSheet, type CharSheet } from '../mm/client/render/sprites-chars.js';
import { Dir } from './pixel';
import { pixelItemIcon, type PixelIconInput } from './ItemPixelIcons';

export interface HallProgress {
  /** Gardiens dans l'ordre d'affichage : apparence Marée Morte, vaincu ou non, nom, nombre de victoires. */
  trophies: { look: string; won: boolean; name: string; zone: string }[];
  /** Zones explorées : couleur de pavillon et nom. */
  pennants: { color: string; name: string; on: boolean }[];
  /** Uniques à exposer (au plus 3), du plus rare au moins rare. */
  showcase: PixelIconInput[];
  uniquesFound: number;
  uniquesTotal: number;
}

export type HallSpot = { kind: 'npc'; id: 'bartholome' } | { kind: 'trophy'; i: number } | { kind: 'pennants' } | { kind: 'showcase' };

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  spot: HallSpot;
}

const BART_DX = -52;
const CASE_DX = 56;
const TROPHY_Y = -60;
const PENNANT_Y = -84;

/** Copie sombre d'un canevas (personnage dans la pénombre de la cave). */
function darkCopy(src: HTMLCanvasElement, a: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = `rgba(10,6,14,${a})`;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

/** Tête d'un gardien, ramenée à la taille d'un personnage de 20 px (planches « grandes » réduites de moitié). */
function headOf(look: string, black: boolean): HTMLCanvasElement {
  const sh: CharSheet = mobSheet(look);
  const k = sh.fw > 24 ? 2 : 1;
  const w = Math.round(sh.fw / k), hh = 13;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = hh;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  // une image sur deux en lignes et colonnes : une planche Scale2x redonne son dessin d'origine
  g.drawImage(sh.cv, 0, Dir.Down * sh.fh, sh.fw, hh * k, 0, 0, w, hh);
  if (black) {
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = '#0c0a10';
    g.fillRect(0, 0, w, hh);
  }
  return c;
}

export class CellarFolk {
  private bart: { lit: HTMLCanvasElement[]; dark: HTMLCanvasElement[]; sh: CharSheet } | null = null;
  private heads = new Map<string, HTMLCanvasElement>();
  private rects: Rect[] = [];
  /** Point le plus haut de Bartholomé (ancre de sa bulle), en pixels d'art. */
  bartTop = { x: 0, y: 0 };
  hover: HallSpot | null = null;

  private bartSheet() {
    if (!this.bart) {
      const sh = humanSheet(NPCS.bartholome.look);
      const lit: HTMLCanvasElement[] = [], dark: HTMLCanvasElement[] = [];
      for (const d of [Dir.Down, Dir.Right]) {
        const c = document.createElement('canvas');
        c.width = sh.fw;
        c.height = sh.fh;
        c.getContext('2d')!.drawImage(sh.cv, 0, d * sh.fh, sh.fw, sh.fh, 0, 0, sh.fw, sh.fh);
        lit.push(c);
        dark.push(darkCopy(c, 0.6));
      }
      this.bart = { lit, dark, sh };
    }
    return this.bart;
  }

  private head(look: string, black: boolean): HTMLCanvasElement {
    const k = `${look}|${black ? 1 : 0}`;
    let c = this.heads.get(k);
    if (!c) {
      c = headOf(look, black);
      this.heads.set(k, c);
    }
    return c;
  }

  /** Zone de la cave sous un point d'art, ou null. */
  hit(ax: number, ay: number): HallSpot | null {
    for (const r of this.rects) if (ax >= r.x && ax < r.x + r.w && ay >= r.y && ay < r.y + r.h) return r.spot;
    return null;
  }

  /** Centre haut d'une zone (ancre de bulle), en pixels d'art. */
  anchor(spot: HallSpot): { x: number; y: number } | null {
    const r = this.rects.find((q) => JSON.stringify(q.spot) === JSON.stringify(spot));
    return r ? { x: r.x + r.w / 2, y: r.y } : null;
  }

  draw(g: CanvasRenderingContext2D, cx: number, cy: number, fy: number, time: number, lit: number, prog: HallProgress | null): void {
    this.rects = [];
    g.imageSmoothingEnabled = false;
    const hov = (s: HallSpot) => this.hover !== null && JSON.stringify(this.hover) === JSON.stringify(s);
    // --- pavillons des zones : guirlande sous la clé de voûte
    if (prog) {
      const n = prog.pennants.length, span = 64, x0 = cx - span / 2, y0 = cy + PENNANT_Y;
      g.fillStyle = '#2a1e16';
      for (let x = 0; x <= span; x++) {
        const t = x / span;
        g.fillRect(Math.round(x0 + x), Math.round(y0 + Math.sin(t * Math.PI) * 6), 1, 1);
      }
      for (let i = 0; i < n; i++) {
        const p = prog.pennants[i];
        const t = (i + 0.5) / n, px = Math.round(x0 + t * span), py = Math.round(y0 + Math.sin(t * Math.PI) * 6) + 1;
        if (!p.on) continue;
        const sway = Math.round(Math.sin(time * 1.3 + i * 1.7) * 0.6);
        // fanion triangulaire, liseré clair, ombre à droite
        for (let r = 0; r < 9; r++) {
          const w = Math.max(1, Math.round((9 - r) * 0.8));
          g.fillStyle = p.color;
          g.fillRect(px - (w >> 1) + (r > 4 ? sway : 0), py + r, w, 1);
        }
        g.fillStyle = 'rgba(255,240,200,0.35)';
        g.fillRect(px - 3, py, 7, 1);
        g.fillStyle = 'rgba(0,0,0,0.3)';
        g.fillRect(px + 1, py + 1, 2, 4);
      }
      this.rects.push({ x: x0 - 4, y: y0 - 2, w: span + 8, h: 18, spot: { kind: 'pennants' } });
    }
    // --- trophées : têtes des gardiens vaincus sur des écus ; écu vide marqué « ? » pour ceux qui restent
    if (prog) {
      const n = prog.trophies.length, step = 18, x0 = cx - ((n - 1) * step) / 2, y0 = cy + TROPHY_Y;
      for (let i = 0; i < n; i++) {
        const t = prog.trophies[i], x = Math.round(x0 + i * step);
        const spot: HallSpot = { kind: 'trophy', i };
        const hv = hov(spot);
        // écu : bord sombre, bois, pointe en bas
        for (let r = 0; r < 14; r++) {
          const w = r < 9 ? 11 : 11 - (r - 8) * 2;
          if (w <= 0) break;
          g.fillStyle = '#1e120c';
          g.fillRect(x - (w >> 1) - 1, y0 + r, w + 2, 1);
          g.fillStyle = t.won ? (r === 0 ? '#9a6a38' : '#6a4426') : r === 0 ? '#5a3e26' : '#3a281c';
          g.fillRect(x - (w >> 1), y0 + r + (r === 13 ? -1 : 0), w, 1);
        }
        // clou
        g.fillStyle = hv ? '#ffe6a0' : '#b8a070';
        g.fillRect(x, y0 - 2, 1, 2);
        if (t.won) {
          const hd = this.head(t.look, false);
          g.drawImage(hd, Math.round(x - hd.width / 2), y0 - 3);
        } else {
          // point d'interrogation gravé
          g.fillStyle = hv ? '#d8b070' : '#8a6a40';
          for (const [px, py] of [[-1, 3], [0, 2], [1, 2], [2, 3], [2, 4], [1, 5], [0, 6], [0, 7], [0, 9]]) g.fillRect(x + px, y0 + py, 1, 1);
        }
        if (hv) {
          g.fillStyle = 'rgba(255,220,140,0.35)';
          g.fillRect(x - 6, y0 - 1, 13, 1);
        }
        this.rects.push({ x: x - 8, y: y0 - 4, w: 17, h: 19, spot });
      }
    }
    // --- vitrine : le plus rare des uniques trouvés, sous une cloche de verre, sur une colonne de pierre
    if (prog) {
      const x = cx + CASE_DX, base = fy + 2;
      const spot: HallSpot = { kind: 'showcase' };
      const hv = hov(spot);
      // colonne
      g.fillStyle = '#1c1820';
      g.fillRect(x - 6, base - 12, 13, 12);
      g.fillStyle = '#5a5460';
      g.fillRect(x - 5, base - 12, 11, 11);
      g.fillStyle = '#6e6874';
      g.fillRect(x - 5, base - 12, 11, 1);
      g.fillRect(x - 5, base - 3, 11, 1);
      g.fillStyle = '#46404c';
      g.fillRect(x + 3, base - 11, 2, 8);
      // socle de velours
      g.fillStyle = '#5a1828';
      g.fillRect(x - 6, base - 14, 13, 2);
      const best = prog.showcase[0];
      const ic = best ? pixelItemIcon(best, 1) : null;
      if (ic) g.drawImage(ic, x - 8, base - 30);
      // cloche de verre
      g.fillStyle = `rgba(190,220,255,${hv ? 0.22 : 0.12})`;
      g.fillRect(x - 8, base - 30, 17, 16);
      g.fillRect(x - 6, base - 32, 13, 2);
      g.fillRect(x - 2, base - 34, 5, 2);
      g.fillStyle = `rgba(220,240,255,${0.35 + 0.15 * Math.sin(time * 0.9)})`;
      g.fillRect(x - 7, base - 28, 1, 10);
      g.fillRect(x - 5, base - 31, 2, 1);
      g.fillStyle = hv ? '#ffe6a0' : '#a89878';
      g.fillRect(x, base - 35, 1, 1);
      this.rects.push({ x: x - 9, y: base - 36, w: 19, h: 36, spot });
    }
    // --- Bartholomé sous la lanterne de gauche
    const b = this.bartSheet();
    const bx = cx + BART_DX, by = fy + 3;
    // il regarde le coffre de temps en temps (fenêtres régulières, pas de hasard)
    const look = time % 9 > 6.2 ? 1 : 0;
    const bob = time % 2.4 < 1.2 ? 0 : 1;
    const x = Math.round(bx - b.sh.ax), y = Math.round(by - b.sh.ay) + bob;
    // ombre portée au sol
    g.fillStyle = 'rgba(8,4,10,0.45)';
    g.fillRect(bx - 6, by - 1, 13, 2);
    g.fillRect(bx - 4, by + 1, 9, 1);
    g.drawImage(b.dark[look], x, y);
    g.globalAlpha = Math.max(0, Math.min(0.8, lit * 0.8));
    g.drawImage(b.lit[look], x, y);
    g.globalAlpha = 1;
    const spot: HallSpot = { kind: 'npc', id: 'bartholome' };
    if (hov(spot)) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.18;
      g.drawImage(b.lit[look], x, y);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    this.bartTop = { x: bx, y: y + 3 };
    this.rects.push({ x: bx - 8, y: y + 2, w: 16, h: by - y, spot });
  }
}
