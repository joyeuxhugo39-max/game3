/**
 * FloorTexture — dalles usées de la crypte (ART_DIRECTION §5, défaut A8), peintes au démarrage plutôt que chargées.
 *
 * Une tuile répétable de 1024 px (≈ 2,38 m de côté au facteur 0,42 du shader `FS_ROOM`) : quatre rangées de hauteurs
 * inégales, dalles en quinconce irrégulier, légèrement de travers, bords ondulés et ébréchés, fissures, piqûres, taches
 * de suie et efflorescences de salpêtre. Anthracite chaud — aucune mousse verte (hors palette).
 *
 * Méthode : on peint d'abord une carte de hauteur (dalles légèrement inégales et inclinées, arêtes arrondies par
 * l'usure, joints creux, fissures, piqûres, grain de la pierre) ; la carte de normales en est dérivée, et l'albédo en
 * reçoit une occlusion ambiante (joints et creux plus sombres). La lumière des torches lit donc un relief cohérent.
 * Déterministe (graine fixe) : la régression visuelle reste exacte au pixel. Coût : une fois au démarrage.
 *
 * Carte de normales lue par le shader comme `N = (n.x, n.z, -n.y)` : rouge → x du monde, vert → profondeur inversée
 * (l'axe v de la texture suit la profondeur z), bleu → haut.
 */

const SIZE = 1024;
const ROWS = 4;
/** Largeur moyenne d'un joint (px ; 1 px ≈ 2,3 mm). */
const JOINT = 8;
/** Largeur de l'arête arrondie par l'usure (px). */
const BEVEL = 10;
/** Hauteur du fond des joints et du dessus moyen des dalles (niveaux de gris de la carte de hauteur). */
const H_JOINT = 24;
const H_TOP = 200;
/** Pente de la carte de normales par niveau de hauteur et par pixel. */
const NORMAL_GAIN = 0.028;

interface P {
  x: number;
  y: number;
}

interface Slab {
  /** Contour ébréché et ondulé, en px de la tuile. */
  pts: P[];
  minX: number;
  maxX: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** Clarté 0..1, nuance chaude −1..1, inclinaison (direction et amplitude), dessus relatif. */
  tone: number;
  warm: number;
  tiltA: number;
  tilt: number;
  top: number;
  cracks: P[][];
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Contour d'une dalle à partir de ses 4 coins (sens horaire à l'écran) : coins abattus de tailles inégales,
 * bords ondulés à basse fréquence, parfois une écornure le long d'un bord.
 */
function outline(c: P[], rand: () => number): P[] {
  const pts: P[] = [];
  const chip = c.map(() => (rand() < 0.22 ? 12 + rand() * 12 : 2.5 + rand() * 5));
  for (let i = 0; i < 4; i++) {
    const a = c[i];
    const b = c[(i + 1) % 4];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const dx = (b.x - a.x) / L;
    const dy = (b.y - a.y) / L;
    // normale intérieure (sens horaire, y vers le bas)
    const nx = -dy;
    const ny = dx;
    const at = (s: number, off: number): P => ({ x: a.x + dx * s + nx * off, y: a.y + dy * s + ny * off });
    const ph1 = rand() * 6.28;
    const ph2 = rand() * 6.28;
    const f1 = 2 + rand() * 2;
    const f2 = 5 + rand() * 4;
    const wob = (s: number) => {
      const u = s / L;
      return 1.1 * Math.sin(u * f1 * Math.PI + ph1) + 0.6 * Math.sin(u * f2 * Math.PI + ph2) + (rand() - 0.5) * 0.7;
    };
    const s0 = chip[i];
    const s1 = L - chip[(i + 1) % 4];
    // coin abattu : le milieu de la cassure est rentré vers l'intérieur (éclat concave plutôt qu'un chanfrein net)
    const pv = c[(i + 3) % 4];
    const pl = Math.hypot(pv.x - a.x, pv.y - a.y);
    const k = chip[i] * (0.5 + rand() * 0.25);
    pts.push({ x: a.x + (dx + (pv.x - a.x) / pl) * k, y: a.y + (dy + (pv.y - a.y) / pl) * k });
    pts.push(at(s0, wob(s0)));
    const bite = rand() < 0.28 ? s0 + 30 + rand() * Math.max(1, s1 - s0 - 60) : -1;
    const n = Math.max(2, Math.round((s1 - s0) / 22));
    for (let k = 1; k < n; k++) {
      const s = s0 + ((s1 - s0) * k) / n;
      if (bite > 0 && Math.abs(s - bite) < (s1 - s0) / n / 2) {
        const bw = 7 + rand() * 9;
        const bd = 3 + rand() * 5;
        pts.push(at(s - bw, wob(s - bw)), at(s - bw * 0.3, bd), at(s + bw * 0.4, bd * 0.7), at(s + bw, wob(s + bw)));
      } else {
        pts.push(at(s, wob(s)));
      }
    }
    pts.push(at(s1, wob(s1)));
  }
  return pts;
}

/** Fissure : ligne brisée depuis un bord vers l'intérieur, parfois avec une branche. */
function crackFrom(s: Slab, rand: () => number): P[][] {
  const fromLeft = rand() < 0.5;
  const start = { x: fromLeft ? s.cx - s.w / 2 + 3 : s.cx + s.w / 2 - 3, y: s.cy + s.h * (rand() - 0.5) * 0.6 };
  const walk = (p0: P, a0: number, n: number): P[] => {
    const pts = [p0];
    let a = a0;
    for (let i = 0; i < n; i++) {
      a += (rand() - 0.5) * 1.1;
      const L = 7 + rand() * 15;
      const q = pts[pts.length - 1];
      const y = Math.min(s.cy + s.h / 2 - 6, Math.max(s.cy - s.h / 2 + 6, q.y + Math.sin(a) * L));
      pts.push({ x: q.x + Math.cos(a) * L, y });
    }
    return pts;
  };
  const main = walk(start, (fromLeft ? 0 : Math.PI) + (rand() - 0.5) * 0.8, 6 + Math.floor(rand() * 8));
  const out = [main];
  if (rand() < 0.5) {
    const k = 2 + Math.floor(rand() * (main.length - 3));
    out.push(walk(main[k], (fromLeft ? 0 : Math.PI) + (rand() < 0.5 ? 0.9 : -0.9), 3 + Math.floor(rand() * 4)));
  }
  return out;
}

function layout(rand: () => number): Slab[] {
  const slabs: Slab[] = [];
  const rawH = Array.from({ length: ROWS }, () => 0.8 + rand() * 0.4);
  const sumH = rawH.reduce((a, b) => a + b, 0);
  let y = 0;
  rawH.forEach((rh, r) => {
    const hRow = r === ROWS - 1 ? SIZE - y : Math.round((rh / sumH) * SIZE);
    const count = 3;
    const raw = Array.from({ length: count }, () => 0.65 + rand() * 0.7);
    const sum = raw.reduce((a, b) => a + b, 0);
    let x = Math.round(rand() * SIZE);
    let used = 0;
    raw.forEach((w0, i) => {
      const w = i === count - 1 ? SIZE - used : Math.round((w0 / sum) * SIZE);
      const j = JOINT / 2;
      const jit = () => (rand() - 0.5) * 5;
      const jy = () => (rand() - 0.5) * 3;
      const corners = [
        { x: x + j + jit(), y: y + j + jy() },
        { x: x + w - j + jit(), y: y + j + jy() },
        { x: x + w - j + jit(), y: y + hRow - j + jy() },
        { x: x + j + jit(), y: y + hRow - j + jy() },
      ];
      const pts = outline(corners, rand);
      const xs = pts.map((p) => p.x);
      const s: Slab = {
        pts,
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        cx: x + w / 2,
        cy: y + hRow / 2,
        w: w - JOINT,
        h: hRow - JOINT,
        tone: rand(),
        warm: rand() * 2 - 1,
        tiltA: rand() * Math.PI * 2,
        tilt: 0.04 + rand() * 0.08,
        top: H_TOP + (rand() - 0.5) * 22,
        cracks: [],
      };
      if (rand() < 0.42) s.cracks = crackFrom(s, rand);
      slabs.push(s);
      x += w;
      used += w;
    });
    y += hRow;
  });
  return slabs;
}

function trace(ctx: CanvasRenderingContext2D, pts: readonly P[], dx: number): void {
  ctx.beginPath();
  pts.forEach((q, i) => (i ? ctx.lineTo(q.x + dx, q.y) : ctx.moveTo(q.x + dx, q.y)));
  ctx.closePath();
}

function polyline(ctx: CanvasRenderingContext2D, pts: readonly P[], dx: number, dy = 0): void {
  ctx.beginPath();
  pts.forEach((q, i) => (i ? ctx.lineTo(q.x + dx, q.y + dy) : ctx.moveTo(q.x + dx, q.y + dy)));
}

/** Dessine `fn` pour la dalle et pour ses copies décalées d'une tuile (dalles à cheval sur un bord). */
function wrapped(s: Slab, fn: (dx: number) => void): void {
  fn(0);
  if (s.maxX > SIZE) fn(-SIZE);
  if (s.minX < 0) fn(SIZE);
}

/** Bruit de valeur périodique (niveaux de gris centrés sur 128) — se répète exactement sur `n` px. */
function cloudCanvas(n: number, rand: () => number, octaves: { cells: number; amp: number }[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const img = g.createImageData(n, n);
  const lats = octaves.map((o) => Float32Array.from({ length: o.cells * o.cells }, () => rand()));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let v = 0;
      octaves.forEach((o, k) => {
        const lat = lats[k];
        const fx = (x / n) * o.cells;
        const fy = (y / n) * o.cells;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = fx - ix;
        const ty = fy - iy;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const i1 = (ix + 1) % o.cells;
        const j1 = (iy + 1) % o.cells;
        const a = lat[iy * o.cells + ix];
        const b = lat[iy * o.cells + i1];
        const cc = lat[j1 * o.cells + ix];
        const d = lat[j1 * o.cells + i1];
        v += (a + (b - a) * sx + (cc - a + (a - b - cc + d) * sx) * sy) * o.amp;
      });
      const k = (y * n + x) * 4;
      const gv = Math.max(0, Math.min(255, Math.round(128 + (v - 0.5) * 230)));
      img.data[k] = img.data[k + 1] = img.data[k + 2] = gv;
      img.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Grain de la pierre : bruit blanc adouci (flou 3×3 périodique), centré sur 0, amplitude ≈ ±1. */
function grain(rand: () => number): Float32Array {
  const n = SIZE * SIZE;
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = rand() * 2 - 1;
  const b = new Float32Array(n);
  for (let y = 0; y < SIZE; y++) {
    const r = y * SIZE;
    for (let x = 0; x < SIZE; x++) b[r + x] = (a[r + ((x + SIZE - 1) & (SIZE - 1))] + a[r + x] + a[r + ((x + 1) & (SIZE - 1))]) / 3;
  }
  for (let y = 0; y < SIZE; y++) {
    const u = ((y + SIZE - 1) & (SIZE - 1)) * SIZE;
    const d = ((y + 1) & (SIZE - 1)) * SIZE;
    const r = y * SIZE;
    for (let x = 0; x < SIZE; x++) a[r + x] = ((b[u + x] + b[r + x] + b[d + x]) / 3) * 2.2;
  }
  return a;
}

/** Peint l'albédo et la carte de normales de la tuile de dalles. */
export function paintFloor(seed = 0x5eed1): { albedo: HTMLCanvasElement; normal: HTMLCanvasElement } {
  const rand = rng(seed);
  const slabs = layout(rand);
  const clouds = cloudCanvas(256, rand, [
    { cells: 4, amp: 0.5 },
    { cells: 11, amp: 0.3 },
    { cells: 29, amp: 0.2 },
  ]);
  const pits: { x: number; y: number; r: number }[] = [];
  for (const s of slabs) {
    const n = 6 + Math.floor(rand() * 14);
    for (let i = 0; i < n; i++)
      pits.push({ x: s.cx + (rand() - 0.5) * (s.w - 30), y: s.cy + (rand() - 0.5) * (s.h - 30), r: 0.7 + rand() * rand() * 2.4 });
  }
  const fine = grain(rand);

  // ---------- carte de hauteur ----------
  const hc = document.createElement('canvas');
  hc.width = hc.height = SIZE;
  const H = hc.getContext('2d', { willReadFrequently: true })!;
  H.fillStyle = `rgb(${H_JOINT},${H_JOINT},${H_JOINT})`;
  H.fillRect(0, 0, SIZE, SIZE);
  H.lineJoin = 'round';
  for (const s of slabs) {
    wrapped(s, (dx) => {
      H.save();
      trace(H, s.pts, dx);
      H.clip();
      const t = Math.round(s.top);
      H.fillStyle = `rgb(${t},${t},${t})`;
      H.fill();
      // arête arrondie par l'usure : profil h(d) = joint + (dessus − joint)·(1 − (1 − d/B)²)
      for (let i = BEVEL; i >= 1; i--) {
        const u = (i - 0.5) / BEVEL;
        const v = Math.round(H_JOINT + (t - H_JOINT) * (1 - (1 - u) * (1 - u)));
        H.strokeStyle = `rgb(${v},${v},${v})`;
        H.lineWidth = i * 2;
        trace(H, s.pts, dx);
        H.stroke();
      }
      // dalle tassée de travers : légère pente sur toute sa surface
      const ca = Math.cos(s.tiltA);
      const sa = Math.sin(s.tiltA);
      const R = Math.max(s.w, s.h) / 2;
      const gr = H.createLinearGradient(s.cx + dx - ca * R, s.cy - sa * R, s.cx + dx + ca * R, s.cy + sa * R);
      gr.addColorStop(0, `rgb(255,255,255)`);
      const lo = Math.round(255 * (1 - s.tilt));
      gr.addColorStop(1, `rgb(${lo},${lo},${lo})`);
      H.globalCompositeOperation = 'multiply';
      H.fillStyle = gr;
      H.fillRect(s.cx + dx - R - 4, s.cy - R - 4, R * 2 + 8, R * 2 + 8);
      H.globalCompositeOperation = 'source-over';
      // fissures : sillons étroits
      H.lineCap = 'round';
      for (const c of s.cracks) {
        polyline(H, c, dx);
        H.strokeStyle = `rgba(${H_JOINT + 40},${H_JOINT + 40},${H_JOINT + 40},0.9)`;
        H.lineWidth = 2.6;
        H.stroke();
      }
      H.restore();
    });
  }
  // ondulation douce de la surface (usure inégale)
  H.save();
  H.globalCompositeOperation = 'overlay';
  H.globalAlpha = 0.16;
  H.fillStyle = H.createPattern(clouds, 'repeat')!;
  H.fillRect(0, 0, SIZE, SIZE);
  H.restore();
  // piqûres
  for (const p of pits) {
    for (const dx of p.x < 4 ? [0, SIZE] : p.x > SIZE - 4 ? [0, -SIZE] : [0]) {
      H.beginPath();
      H.arc(p.x + dx, p.y, p.r, 0, Math.PI * 2);
      H.fillStyle = 'rgba(60,60,60,0.55)';
      H.fill();
    }
  }
  const hd = H.getImageData(0, 0, SIZE, SIZE).data;
  const height = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < height.length; i++) {
    const h = hd[i * 4];
    // grain seulement sur la pierre (le fond des joints est de la poussière lisse)
    height[i] = h + fine[i] * 7 * Math.min(1, Math.max(0, (h - H_JOINT) / 60));
  }

  // ---------- normales ----------
  const normal = document.createElement('canvas');
  normal.width = normal.height = SIZE;
  const nctx = normal.getContext('2d')!;
  const nimg = nctx.createImageData(SIZE, SIZE);
  const nd = nimg.data;
  const M = SIZE - 1;
  for (let y = 0; y < SIZE; y++) {
    const up = ((y + M) & M) * SIZE;
    const dn = ((y + 1) & M) * SIZE;
    const row = y * SIZE;
    for (let x = 0; x < SIZE; x++) {
      const dhx = (height[row + ((x + 1) & M)] - height[row + ((x + M) & M)]) * 0.5 * NORMAL_GAIN;
      const dhy = (height[dn + x] - height[up + x]) * 0.5 * NORMAL_GAIN;
      // une pente montant vers +x regarde vers −x ; montant vers +v (le fond) regarde vers la caméra : vert > 128
      const nx = -dhx;
      const ny = dhy;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const k = (row + x) * 4;
      nd[k] = Math.round(128 + 127 * nx * inv);
      nd[k + 1] = Math.round(128 + 127 * ny * inv);
      nd[k + 2] = Math.round(128 + 127 * inv);
      nd[k + 3] = 255;
    }
  }
  nctx.putImageData(nimg, 0, 0);

  // ---------- albédo ----------
  const albedo = document.createElement('canvas');
  albedo.width = albedo.height = SIZE;
  const g = albedo.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#3a3027';
  g.fillRect(0, 0, SIZE, SIZE);
  for (const s of slabs) {
    // clarté moyenne alignée sur l'ancienne texture (≈ 118 en sRGB) : le shader décode l'albédo en gamma 2,2
    const L = 131 + s.tone * 52;
    const rgb = (k: number) =>
      `rgb(${Math.round((L + 5 + s.warm * 5) * k)},${Math.round((L + 1) * k)},${Math.round((L - 6 - s.warm * 4) * k)})`;
    wrapped(s, (dx) => {
      trace(g, s.pts, dx);
      const a = rand() * Math.PI * 2;
      const R = Math.max(s.w, s.h) / 2;
      const gr = g.createLinearGradient(s.cx + dx - Math.cos(a) * R, s.cy - Math.sin(a) * R, s.cx + dx + Math.cos(a) * R, s.cy + Math.sin(a) * R);
      gr.addColorStop(0, rgb(1));
      gr.addColorStop(1, rgb(0.84));
      g.fillStyle = gr;
      g.fill();
    });
  }
  // marbrure : nuées moyennes en incrustation, grandes nuées plus sombres
  g.save();
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = 0.46;
  g.fillStyle = g.createPattern(clouds, 'repeat')!;
  g.fillRect(0, 0, SIZE, SIZE);
  const big = g.createPattern(clouds, 'repeat')!;
  big.setTransform(new DOMMatrix().scaleSelf(4, 4));
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = 0.3;
  g.fillStyle = big;
  g.fillRect(0, 0, SIZE, SIZE);
  g.restore();
  for (const s of slabs) {
    wrapped(s, (dx) => {
      g.save();
      trace(g, s.pts, dx);
      g.clip();
      // crasse tassée le long des joints
      // (dégradé continu : douze traits de plus en plus étroits, sans bord net qui dessinerait un cadre)
      g.strokeStyle = 'rgba(34,26,18,0.028)';
      for (let i = 12; i >= 1; i--) {
        g.lineWidth = i * 4;
        g.stroke();
      }
      // salpêtre : voile pâle sur un bord, parfois
      if (s.tone > 0.62) {
        g.strokeStyle = 'rgba(214,206,188,0.10)';
        g.lineWidth = 22;
        g.setLineDash([60 + s.tone * 80, 90]);
        g.stroke();
        g.setLineDash([]);
      }
      // fissures : fond sombre, lèvre claire du côté éclairé
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (const c of s.cracks) {
        polyline(g, c, dx, 1.3);
        g.strokeStyle = 'rgba(226,212,190,0.16)';
        g.lineWidth = 1.4;
        g.stroke();
        polyline(g, c, dx);
        g.strokeStyle = 'rgba(24,18,13,0.62)';
        g.lineWidth = 1.8;
        g.stroke();
      }
      g.restore();
    });
  }
  for (const p of pits) {
    for (const dx of p.x < 4 ? [0, SIZE] : p.x > SIZE - 4 ? [0, -SIZE] : [0]) {
      g.beginPath();
      g.arc(p.x + dx, p.y, p.r, 0, Math.PI * 2);
      g.fillStyle = 'rgba(20,16,12,0.6)';
      g.fill();
    }
  }
  // taches : suie, vieilles coulures — étirées, jamais saturées
  for (let i = 0; i < 20; i++) {
    const x = rand() * SIZE;
    const y = rand() * SIZE;
    const r = 30 + rand() * 120;
    const sx = 0.6 + rand() * 0.9;
    const al = 0.12 + rand() * 0.26;
    for (const ox of [-SIZE, 0, SIZE])
      for (const oy of [-SIZE, 0, SIZE]) {
        g.save();
        g.translate(x + ox, y + oy);
        g.scale(sx, 1);
        const rg = g.createRadialGradient(0, 0, 0, 0, 0, r);
        rg.addColorStop(0, `rgba(16,12,9,${al})`);
        rg.addColorStop(0.6, `rgba(16,12,9,${al * 0.5})`);
        rg.addColorStop(1, 'rgba(16,12,9,0)');
        g.fillStyle = rg;
        g.fillRect(-r, -r, r * 2, r * 2);
        g.restore();
      }
  }
  // grain et occlusion ambiante tirés de la carte de hauteur
  const aimg = g.getImageData(0, 0, SIZE, SIZE);
  const ad = aimg.data;
  for (let i = 0; i < height.length; i++) {
    const h = height[i];
    const t = Math.min(1, Math.max(0, (h - H_JOINT) / 110));
    const ao = 0.42 + 0.58 * t * t * (3 - 2 * t);
    const f = ao * (1 + fine[i] * 0.09);
    const k = i * 4;
    ad[k] = Math.min(255, ad[k] * f);
    ad[k + 1] = Math.min(255, ad[k + 1] * f);
    ad[k + 2] = Math.min(255, ad[k + 2] * f);
  }
  g.putImageData(aimg, 0, 0);
  return { albedo, normal };
}
