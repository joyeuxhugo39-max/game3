/**
 * Curseur au thème (lot 1.0) : un sabre d'abordage de 32 × 32 pixels, pointe en haut à gauche (point actif),
 * et une variante « main » pour ce qui se clique (lame cerclée d'or, éclat à la pointe).
 * Publiés en variables CSS `--cur` et `--cur-hand` ; sans elles (ou si le navigateur refuse l'image), le
 * curseur du système s'applique (`auto`, `pointer`).
 */
import { PB, type Px } from '../render/mm/client/render/pixel.js';

const STEEL = [0x4a5560, 0x8996a3, 0xc4ced6, 0xf2f6f8];
const GOLD = [0x6e4210, 0xb57a1e, 0xf0c04a, 0xfff0b0];
const GRIP = [0x3a1e10, 0x6b3a1e];
const INK = 0x120a06;

function sabre(hover: boolean): PB {
  const pb = new PB(32, 32);
  // lame : de la pointe (1,1) vers la garde (19,19), légère courbe vers le bas-gauche (dos du sabre)
  for (let i = 0; i <= 18; i++) {
    const bow = Math.round(Math.sin((i / 18) * Math.PI) * 1.6);
    const x = 1 + i, y = 1 + i + bow;
    const wide = i > 2;
    pb.set(x, y, STEEL[2]);
    if (wide) pb.set(x - 1, y, STEEL[1]); // dos
    if (i > 5) pb.set(x - 1, y + 1, STEEL[0]);
    pb.set(x, y - 1, hover ? GOLD[3] : STEEL[3]); // fil
  }
  // garde en coquille, perpendiculaire à la lame
  for (let k = -4; k <= 4; k++) pb.set(20 + k, 20 - k, Math.abs(k) > 2 ? GOLD[1] : GOLD[2]);
  pb.set(21, 21, GOLD[2]);
  // poignée et pommeau
  for (let k = 0; k < 6; k++) {
    pb.set(22 + k, 22 + k, GRIP[k & 1]);
    pb.set(21 + k, 22 + k, GRIP[0]);
  }
  pb.rect(27, 27, 3, 3, GOLD[2]);
  pb.set(28, 28, GOLD[3]);
  pb.outline(hover ? (GOLD[1] as Px) : INK);
  if (hover) {
    pb.outline(INK);
    // éclat à la pointe (sans couvrir le point actif)
    for (const [x, y] of [[4, 0], [5, 0], [0, 4], [0, 5], [6, 1], [1, 6]] as const) pb.set(x, y, GOLD[3]);
  }
  return pb;
}

function url(pb: PB): string {
  return `url(${pb.toCanvas().toDataURL('image/png')}) 1 1`;
}

/** Installe les curseurs ; sans effet si le canevas n'est pas disponible. */
export function installCursors(root: HTMLElement = document.documentElement): void {
  try {
    root.style.setProperty('--cur', `${url(sabre(false))}, auto`);
    root.style.setProperty('--cur-hand', `${url(sabre(true))}, pointer`);
  } catch {
    /* curseurs du système */
  }
}
