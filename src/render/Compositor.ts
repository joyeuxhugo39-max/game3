/**
 * Compositeur WebGL2 : rend la salle (éclairage dynamique normal-mappé),
 * superpose la scène Canvas2D, puis applique le post-traitement :
 * bloom, ondes de choc (distorsion réelle), aberration chromatique, flash,
 * vignette et étalonnage.
 */
import {
  FS_BLUR,
  FS_BRIGHT,
  FS_COPY,
  FS_FINAL,
  FS_ROOM,
  MAX_LIGHTS,
  MAX_WAVES,
  VS_FULLSCREEN,
} from './shaders';

export interface Light {
  x: number;
  y: number;
  z: number;
  radius: number;
  r: number;
  g: number;
  b: number;
  intensity: number;
  /** Projecteur dirigé vers le bas : cosinus du demi-angle du cône (0 = lumière ponctuelle). */
  spot?: number;
}

export interface Shockwave {
  /** Centre en pixels écran (CSS). */
  x: number;
  y: number;
  radius: number;
  width: number;
  strength: number;
}

export interface PostParams {
  bloom: number;
  bloomThreshold: number;
  chroma: number;
  flash: [number, number, number, number];
  /** Coup reçu : liseré rouge aux bords de l'écran, 0..1. */
  hurt: number;
  vignette: number;
  saturation: number;
  contrast: number;
  exposure: number;
  tint: [number, number, number];
  grain: number;
}

export interface RoomParams {
  F: number;
  Hc: number;
  vy0: number;
  D: number;
  ambient: [number, number, number];
  fog: [number, number, number];
  darkness: number;
  voidAmount: number;
  voidColor: [number, number, number];
  caustics: number;
  mist: number;
}

export interface ViewParams {
  pxPerUnit: number;
  rotation: number;
  camX: number;
  camY: number;
}

interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

type Uniforms = Record<string, WebGLUniformLocation | null>;

interface Program {
  prog: WebGLProgram;
  u: Uniforms;
}

export class Compositor {
  readonly gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject;
  private pRoom: Program;
  private pCopy: Program;
  private pBright: Program;
  private pBlur: Program;
  private pFinal: Program;
  private sceneTex: WebGLTexture;
  private textures: Record<string, WebGLTexture> = {};
  private tScene!: Target;
  private tHalf!: Target;
  private tQ1!: Target;
  private tQ2!: Target;
  private tE1!: Target;
  private tE2!: Target;
  private w = 0;
  private h = 0;
  private aniso: number = 0;
  private anisoExt: EXT_texture_filter_anisotropic | null = null;
  lost = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 indisponible');
    this.gl = gl;
    this.anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');
    if (this.anisoExt) this.aniso = Math.min(8, gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT));
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });

    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    if (!vao || !buf) throw new Error('VAO');
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vao = vao;

    this.pRoom = this.program(FS_ROOM);
    this.pCopy = this.program(FS_COPY);
    this.pBright = this.program(FS_BRIGHT);
    this.pBlur = this.program(FS_BLUR);
    this.pFinal = this.program(FS_FINAL);

    for (const p of [this.pRoom, this.pCopy, this.pBright, this.pBlur, this.pFinal]) {
      const loc = gl.getAttribLocation(p.prog, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }

    this.sceneTex = this.createTex();
    for (const name of ['wallA', 'wallN', 'floorA', 'floorN']) {
      const t = this.createTex(true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(name.endsWith('N') ? [128, 128, 255, 255] : [40, 40, 44, 255]));
      this.textures[name] = t;
    }
  }

  private compile(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const sh = gl.createShader(type);
    if (!sh) throw new Error('shader');
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      throw new Error('Compilation shader : ' + log);
    }
    return sh;
  }

  private program(fs: string): Program {
    const gl = this.gl;
    const prog = gl.createProgram();
    if (!prog) throw new Error('program');
    gl.attachShader(prog, this.compile(gl.VERTEX_SHADER, VS_FULLSCREEN));
    gl.attachShader(prog, this.compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Link : ' + gl.getProgramInfoLog(prog));
    const u: Uniforms = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (!info) continue;
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u };
  }

  private createTex(repeat = false): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture();
    if (!t) throw new Error('texture');
    gl.bindTexture(gl.TEXTURE_2D, t);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }

  /** Charge une texture de matériau (répétée, mipmappée). */
  loadMaterial(name: 'wallA' | 'wallN' | 'floorA' | 'floorN', img: HTMLImageElement | HTMLCanvasElement | ImageBitmap): void {
    const gl = this.gl;
    const t = this.textures[name];
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (this.anisoExt && this.aniso > 1) gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this.aniso);
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = this.createTex();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    if (!fb) throw new Error('fbo');
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, tex, w, h };
  }

  private freeTarget(t?: Target) {
    if (!t) return;
    this.gl.deleteFramebuffer(t.fb);
    this.gl.deleteTexture(t.tex);
  }

  resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    for (const t of [this.tScene, this.tHalf, this.tQ1, this.tQ2, this.tE1, this.tE2]) this.freeTarget(t);
    this.tScene = this.target(w, h);
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    const qw = Math.max(1, w >> 2), qh = Math.max(1, h >> 2);
    const ew = Math.max(1, w >> 3), eh = Math.max(1, h >> 3);
    this.tHalf = this.target(hw, hh);
    this.tQ1 = this.target(qw, qh);
    this.tQ2 = this.target(qw, qh);
    this.tE1 = this.target(ew, eh);
    this.tE2 = this.target(ew, eh);
  }

  private draw(target: Target | null) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, target ? target.w : this.w, target ? target.h : this.h);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private bindTex(unit: number, tex: WebGLTexture, loc: WebGLUniformLocation | null) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(loc, unit);
  }

  render(
    sceneCanvas: HTMLCanvasElement | OffscreenCanvas,
    view: ViewParams,
    room: RoomParams,
    lights: readonly Light[],
    waves: readonly Shockwave[],
    post: PostParams,
    time: number,
    cssToPx: number,
    bloomEnabled: boolean,
  ): void {
    const gl = this.gl;
    if (this.lost || gl.isContextLost()) return;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // 1. Salle
    const r = this.pRoom;
    gl.useProgram(r.prog);
    gl.uniform2f(r.u.uRes, this.w, this.h);
    gl.uniform4f(r.u.uView, view.pxPerUnit, view.rotation, view.camX, view.camY);
    gl.uniform4f(r.u.uRoom, room.F, room.Hc, room.vy0, room.D);
    gl.uniform3f(r.u.uAmbient, ...room.ambient);
    gl.uniform3f(r.u.uFogColor, ...room.fog);
    gl.uniform3f(r.u.uVoidColor, ...room.voidColor);
    gl.uniform4f(r.u.uEnv, room.darkness, room.voidAmount, room.caustics, room.mist);
    gl.uniform1f(r.u.uTime, time);
    const n = Math.min(MAX_LIGHTS, lights.length);
    const pos = new Float32Array(MAX_LIGHTS * 4);
    const col = new Float32Array(MAX_LIGHTS * 4);
    for (let i = 0; i < n; i++) {
      const l = lights[i];
      pos.set([l.x, l.y, l.z, l.radius], i * 4);
      col.set([l.r * l.intensity, l.g * l.intensity, l.b * l.intensity, l.spot ?? 0], i * 4);
    }
    gl.uniform1i(r.u.uLightCount, n);
    gl.uniform4fv(r.u.uLightPos, pos);
    gl.uniform4fv(r.u.uLightCol, col);
    this.bindTex(0, this.textures.wallA, r.u.uWallA);
    this.bindTex(1, this.textures.wallN, r.u.uWallN);
    this.bindTex(2, this.textures.floorA, r.u.uFloorA);
    this.bindTex(3, this.textures.floorN, r.u.uFloorN);
    this.draw(this.tScene);

    // 2. Scène Canvas2D (alpha prémultiplié)
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sceneCanvas as TexImageSource);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const c = this.pCopy;
    gl.useProgram(c.prog);
    gl.uniform1i(c.u.uFlipY, 1);
    this.bindTex(0, this.sceneTex, c.u.uTex);
    this.draw(this.tScene);
    gl.disable(gl.BLEND);

    // 3. Bloom
    if (bloomEnabled) {
      const b = this.pBright;
      gl.useProgram(b.prog);
      gl.uniform2f(b.u.uTexel, 1 / this.w, 1 / this.h);
      gl.uniform1f(b.u.uThreshold, post.bloomThreshold);
      this.bindTex(0, this.tScene.tex, b.u.uTex);
      this.draw(this.tHalf);

      const bl = this.pBlur;
      gl.useProgram(bl.prog);
      // quart
      this.bindTex(0, this.tHalf.tex, bl.u.uTex);
      gl.uniform2f(bl.u.uDir, 1 / this.tHalf.w, 0);
      this.draw(this.tQ1);
      this.bindTex(0, this.tQ1.tex, bl.u.uTex);
      gl.uniform2f(bl.u.uDir, 0, 1 / this.tQ1.h);
      this.draw(this.tQ2);
      // huitième (halo large)
      this.bindTex(0, this.tQ2.tex, bl.u.uTex);
      gl.uniform2f(bl.u.uDir, 1.5 / this.tQ2.w, 0);
      this.draw(this.tE1);
      this.bindTex(0, this.tE1.tex, bl.u.uTex);
      gl.uniform2f(bl.u.uDir, 0, 1.5 / this.tE1.h);
      this.draw(this.tE2);
    }

    // 4. Finale
    const f = this.pFinal;
    gl.useProgram(f.prog);
    gl.uniform2f(f.u.uRes, this.w, this.h);
    const wv = new Float32Array(MAX_WAVES * 4);
    const ww = new Float32Array(MAX_WAVES);
    for (let i = 0; i < Math.min(MAX_WAVES, waves.length); i++) {
      const w = waves[i];
      // coordonnées pixels écran avec origine en bas (uv WebGL)
      wv.set([w.x * cssToPx, this.h - w.y * cssToPx, w.radius * cssToPx, w.strength], i * 4);
      ww[i] = Math.max(1, w.width * cssToPx);
    }
    gl.uniform4fv(f.u.uWaves, wv);
    gl.uniform1fv(f.u.uWaveWidth, ww);
    gl.uniform1f(f.u.uBloomStrength, bloomEnabled ? post.bloom : 0);
    gl.uniform1f(f.u.uChroma, post.chroma);
    gl.uniform4f(f.u.uFlash, ...post.flash);
    gl.uniform1f(f.u.uHurt, post.hurt);
    gl.uniform1f(f.u.uVignette, post.vignette);
    gl.uniform1f(f.u.uSaturation, post.saturation);
    gl.uniform1f(f.u.uContrast, post.contrast);
    gl.uniform1f(f.u.uExposure, post.exposure);
    gl.uniform3f(f.u.uTint, ...post.tint);
    gl.uniform1f(f.u.uTime, time);
    gl.uniform1f(f.u.uGrain, post.grain);
    this.bindTex(0, this.tScene.tex, f.u.uScene);
    this.bindTex(1, bloomEnabled ? this.tQ2.tex : this.tScene.tex, f.u.uBloom1);
    this.bindTex(2, bloomEnabled ? this.tE2.tex : this.tScene.tex, f.u.uBloom2);
    this.draw(null);
  }
}
