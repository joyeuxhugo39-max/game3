/**
 * ParticleSystem — pool de particules en tableaux typés (aucune allocation
 * par image), plusieurs types de rendu, couches « derrière » et « devant ».
 */
import { hexToRgb, RGB } from '../core/math';
import { glowSprite, smokeSprite, starSprite, streakSprite } from './sprites';

export enum PKind {
  Glow = 0,
  Spark = 1,
  Ember = 2,
  Smoke = 3,
  Debris = 4,
  Star = 5,
  Mote = 6,
  Shard = 7,
}

export enum PLayer {
  Back = 0,
  Front = 1,
}

export interface SpawnOpts {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  life?: number;
  size?: number;
  sizeEnd?: number;
  color?: string | RGB;
  alpha?: number;
  gravity?: number;
  drag?: number;
  kind?: PKind;
  layer?: PLayer;
  rot?: number;
  vrot?: number;
  /** Rebondit sur ce y (sol), -1 = aucun. */
  floor?: number;
  stretch?: number;
  /** Vitesse tangentielle autour d'un point (orbite). */
  orbitX?: number;
  orbitY?: number;
  orbit?: number;
  /** Attraction vers un point (implosion). */
  attract?: number;
  delay?: number;
}

const MAX = 6000;

export class ParticleSystem {
  count = 0;
  private x = new Float32Array(MAX);
  private y = new Float32Array(MAX);
  private vx = new Float32Array(MAX);
  private vy = new Float32Array(MAX);
  private life = new Float32Array(MAX);
  private maxLife = new Float32Array(MAX);
  private size0 = new Float32Array(MAX);
  private size1 = new Float32Array(MAX);
  private alpha = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private rot = new Float32Array(MAX);
  private vrot = new Float32Array(MAX);
  private floor = new Float32Array(MAX);
  private stretch = new Float32Array(MAX);
  private ox = new Float32Array(MAX);
  private oy = new Float32Array(MAX);
  private orbit = new Float32Array(MAX);
  private attract = new Float32Array(MAX);
  private delay = new Float32Array(MAX);
  private kind = new Uint8Array(MAX);
  private layer = new Uint8Array(MAX);
  private colorIdx = new Uint16Array(MAX);
  private colors: RGB[] = [];
  private colorMap = new Map<string, number>();
  private seedArr = new Float32Array(MAX);
  /** Multiplicateur global du nombre de particules (qualité). */
  density = 1;

  private colorIndex(c: string | RGB): number {
    const rgb = typeof c === 'string' ? hexToRgb(c) : c;
    const k = `${rgb.r | 0},${rgb.g | 0},${rgb.b | 0}`;
    let i = this.colorMap.get(k);
    if (i === undefined) {
      i = this.colors.length;
      this.colors.push({ r: rgb.r | 0, g: rgb.g | 0, b: rgb.b | 0 });
      this.colorMap.set(k, i);
    }
    return i;
  }

  spawn(o: SpawnOpts): void {
    if (this.count >= MAX) return;
    const i = this.count++;
    this.x[i] = o.x;
    this.y[i] = o.y;
    this.vx[i] = o.vx ?? 0;
    this.vy[i] = o.vy ?? 0;
    const life = o.life ?? 1;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size0[i] = o.size ?? 8;
    this.size1[i] = o.sizeEnd ?? (o.size ?? 8) * 0.2;
    this.alpha[i] = o.alpha ?? 1;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.rot[i] = o.rot ?? Math.random() * Math.PI * 2;
    this.vrot[i] = o.vrot ?? 0;
    this.floor[i] = o.floor ?? -1e9;
    this.stretch[i] = o.stretch ?? 1;
    this.ox[i] = o.orbitX ?? 0;
    this.oy[i] = o.orbitY ?? 0;
    this.orbit[i] = o.orbit ?? 0;
    this.attract[i] = o.attract ?? 0;
    this.delay[i] = o.delay ?? 0;
    this.kind[i] = o.kind ?? PKind.Glow;
    this.layer[i] = o.layer ?? PLayer.Front;
    this.colorIdx[i] = this.colorIndex(o.color ?? '#ffffff');
    this.seedArr[i] = Math.random() * 100;
  }

  /** Gerbe radiale. */
  burst(n: number, base: SpawnOpts, speed: [number, number], angle: [number, number] = [0, Math.PI * 2], lifeRange?: [number, number], sizeRange?: [number, number]): void {
    const count = Math.round(n * this.density);
    for (let k = 0; k < count; k++) {
      const a = angle[0] + Math.random() * (angle[1] - angle[0]);
      const s = speed[0] + Math.random() * (speed[1] - speed[0]);
      const life = lifeRange ? lifeRange[0] + Math.random() * (lifeRange[1] - lifeRange[0]) : base.life;
      const size = sizeRange ? sizeRange[0] + Math.random() * (sizeRange[1] - sizeRange[0]) : base.size;
      this.spawn({ ...base, vx: Math.cos(a) * s + (base.vx ?? 0), vy: Math.sin(a) * s + (base.vy ?? 0), life, size, sizeEnd: base.sizeEnd !== undefined && size !== undefined && base.size ? (base.sizeEnd * size) / base.size : base.sizeEnd });
    }
  }

  clear(): void {
    this.count = 0;
  }

  private kill(i: number): void {
    const j = --this.count;
    if (i === j) return;
    this.x[i] = this.x[j];
    this.y[i] = this.y[j];
    this.vx[i] = this.vx[j];
    this.vy[i] = this.vy[j];
    this.life[i] = this.life[j];
    this.maxLife[i] = this.maxLife[j];
    this.size0[i] = this.size0[j];
    this.size1[i] = this.size1[j];
    this.alpha[i] = this.alpha[j];
    this.grav[i] = this.grav[j];
    this.drag[i] = this.drag[j];
    this.rot[i] = this.rot[j];
    this.vrot[i] = this.vrot[j];
    this.floor[i] = this.floor[j];
    this.stretch[i] = this.stretch[j];
    this.ox[i] = this.ox[j];
    this.oy[i] = this.oy[j];
    this.orbit[i] = this.orbit[j];
    this.attract[i] = this.attract[j];
    this.delay[i] = this.delay[j];
    this.kind[i] = this.kind[j];
    this.layer[i] = this.layer[j];
    this.colorIdx[i] = this.colorIdx[j];
    this.seedArr[i] = this.seedArr[j];
  }

  update(dt: number): void {
    for (let i = this.count - 1; i >= 0; i--) {
      if (this.delay[i] > 0) {
        this.delay[i] -= dt;
        continue;
      }
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.kill(i);
        continue;
      }
      if (this.orbit[i] !== 0 || this.attract[i] !== 0) {
        const dx = this.x[i] - this.ox[i];
        const dy = this.y[i] - this.oy[i];
        const d = Math.hypot(dx, dy) + 1e-3;
        // tangente
        this.vx[i] += (-dy / d) * this.orbit[i] * dt;
        this.vy[i] += (dx / d) * this.orbit[i] * dt;
        // attraction
        this.vx[i] -= (dx / d) * this.attract[i] * dt;
        this.vy[i] -= (dy / d) * this.attract[i] * dt;
        if (this.attract[i] > 0 && d < 10) {
          this.kill(i);
          continue;
        }
      }
      const dr = this.drag[i];
      if (dr > 0) {
        const f = Math.exp(-dr * dt);
        this.vx[i] *= f;
        this.vy[i] *= f;
      }
      this.vy[i] += this.grav[i] * dt;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.rot[i] += this.vrot[i] * dt;
      if (this.y[i] > this.floor[i] && this.vy[i] > 0) {
        this.y[i] = this.floor[i];
        this.vy[i] *= -0.35;
        this.vx[i] *= 0.6;
        this.vrot[i] *= 0.5;
      }
    }
  }

  /**
   * Rendu d'une couche. `m` = matrice de base [a,b,c,d,e,f] (caméra) ;
   * chaque particule compose sa propre transformation.
   */
  render(ctx: CanvasRenderingContext2D, m: DOMMatrix, layer: PLayer, time: number): void {
    const a = m.a, b = m.b, c = m.c, d = m.d, e = m.e, f = m.f;
    // Passe 1 : blend normal (fumée, débris)
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < this.count; i++) {
      if (this.layer[i] !== layer || this.delay[i] > 0) continue;
      const k = this.kind[i];
      if (k !== PKind.Smoke && k !== PKind.Debris && k !== PKind.Shard) continue;
      const t = 1 - this.life[i] / this.maxLife[i];
      const size = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
      const col = this.colors[this.colorIdx[i]];
      const x = this.x[i], y = this.y[i];
      if (k === PKind.Smoke) {
        const al = this.alpha[i] * Math.sin(Math.PI * Math.min(1, t * 1.2 + 0.05));
        if (al <= 0.003) continue;
        ctx.globalAlpha = Math.min(1, al);
        const cos = Math.cos(this.rot[i]) * size / 32, sin = Math.sin(this.rot[i]) * size / 32;
        ctx.setTransform(a * cos + c * sin, b * cos + d * sin, -a * sin + c * cos, -b * sin + d * cos, a * x + c * y + e, b * x + d * y + f);
        ctx.drawImage(smokeSprite(col), -32, -32);
      } else {
        const al = this.alpha[i] * Math.min(1, (1 - t) * 4);
        ctx.globalAlpha = al;
        const cos = Math.cos(this.rot[i]), sin = Math.sin(this.rot[i]);
        ctx.setTransform(a * cos + c * sin, b * cos + d * sin, -a * sin + c * cos, -b * sin + d * cos, a * x + c * y + e, b * x + d * y + f);
        ctx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
        const s = size;
        ctx.beginPath();
        if (k === PKind.Shard) {
          ctx.moveTo(-s, -s * 0.3);
          ctx.lineTo(s * 0.2, -s * 0.6);
          ctx.lineTo(s, s * 0.25);
          ctx.lineTo(-s * 0.3, s * 0.5);
        } else {
          ctx.moveTo(-s, -s * 0.5);
          ctx.lineTo(s * 0.8, -s * 0.7);
          ctx.lineTo(s, s * 0.4);
          ctx.lineTo(-s * 0.6, s * 0.6);
        }
        ctx.closePath();
        ctx.fill();
        // arête éclairée
        ctx.fillStyle = `rgba(255,240,220,0.25)`;
        ctx.fillRect(-s * 0.8, -s * 0.6, s * 1.4, s * 0.18);
      }
    }
    // Passe 2 : additif
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.count; i++) {
      if (this.layer[i] !== layer || this.delay[i] > 0) continue;
      const k = this.kind[i];
      if (k === PKind.Smoke || k === PKind.Debris || k === PKind.Shard) continue;
      const t = 1 - this.life[i] / this.maxLife[i];
      const size = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
      if (size <= 0.05) continue;
      const col = this.colors[this.colorIdx[i]];
      const x = this.x[i], y = this.y[i];
      let al = this.alpha[i];
      if (k === PKind.Spark) {
        al *= 1 - t * t;
        const vx = this.vx[i], vy = this.vy[i];
        const sp = Math.hypot(vx, vy);
        const len = Math.max(size * 2, sp * 0.045 * this.stretch[i]);
        const cos = vx / (sp || 1), sin = vy / (sp || 1);
        const sx = len / 64, sy = size / 12;
        ctx.globalAlpha = Math.min(1, al);
        ctx.setTransform((a * cos + c * sin) * sx, (b * cos + d * sin) * sx, (-a * sin + c * cos) * sy, (-b * sin + d * cos) * sy, a * x + c * y + e, b * x + d * y + f);
        ctx.drawImage(streakSprite(col), -60, -6);
        continue;
      }
      if (k === PKind.Ember) {
        al *= (0.6 + 0.4 * Math.sin(time * 18 + this.seedArr[i])) * (1 - t);
      } else if (k === PKind.Star) {
        al *= Math.sin(Math.PI * t) * (0.7 + 0.3 * Math.sin(time * 14 + this.seedArr[i]));
      } else if (k === PKind.Mote) {
        al *= Math.sin(Math.PI * t);
      } else {
        al *= 1 - t;
      }
      if (al <= 0.004) continue;
      ctx.globalAlpha = Math.min(1, al);
      const s = size / 32;
      if (k === PKind.Star) {
        const cos = Math.cos(this.rot[i]) * s, sin = Math.sin(this.rot[i]) * s;
        ctx.setTransform(a * cos + c * sin, b * cos + d * sin, -a * sin + c * cos, -b * sin + d * cos, a * x + c * y + e, b * x + d * y + f);
        ctx.drawImage(starSprite(col), -32, -32);
      } else {
        ctx.setTransform(a * s, b * s, c * s, d * s, a * x + c * y + e, b * x + d * y + f);
        ctx.drawImage(glowSprite(col), -32, -32);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
