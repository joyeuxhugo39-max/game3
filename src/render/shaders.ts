/** Shaders GLSL ES 3.00 du compositeur. */

export const VS_FULLSCREEN = /* glsl */ `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const MAX_LIGHTS = 10;

/**
 * Rendu de la salle : lancer de rayon analytique sur un mur (z = D) et un sol
 * (y = -Hc), éclairés par des lumières ponctuelles avec normal mapping.
 */
export const FS_ROOM = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 frag;
uniform vec2 uRes;
uniform vec4 uView;      // pxPerUnit, rotation, camX, camY
uniform vec4 uRoom;      // F, Hc, vy0, D
uniform sampler2D uWallA;
uniform sampler2D uWallN;
uniform sampler2D uFloorA;
uniform sampler2D uFloorN;
uniform vec3 uAmbient;
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec4 uLightCol[${MAX_LIGHTS}];
uniform float uTime;
uniform vec4 uEnv;       // x: assombrissement, y: néant (mythique), z: caustiques, w: brume
uniform vec3 uVoidColor;
uniform vec3 uFogColor;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 c = (px - 0.5 * uRes) / uView.x;
  float cr = cos(-uView.y), sr = sin(-uView.y);
  c = vec2(c.x * cr - c.y * sr, c.x * sr + c.y * cr);
  vec2 v = c + uView.zw;
  float F = uRoom.x, Hc = uRoom.y, vy0 = uRoom.z, D = uRoom.w;
  vec3 dir = vec3(v.x / F, -(v.y - vy0) / F, 1.0);
  float tFloor = dir.y < -1e-4 ? -Hc / dir.y : 1e9;
  vec3 P; vec3 N; vec3 albedo; float rough;
  bool isFloor = tFloor < D;
  if (isFloor) {
    P = dir * tFloor;
    vec2 uv = vec2(P.x, P.z) * 0.42;
    albedo = texture(uFloorA, uv).rgb;
    vec3 nm = texture(uFloorN, uv).xyz * 2.0 - 1.0;
    N = normalize(vec3(nm.x, nm.z * 1.0, -nm.y));
    rough = 0.65;
  } else {
    P = dir * D;
    vec2 uv = vec2(P.x, -P.y) * 0.36;
    albedo = texture(uWallA, uv).rgb;
    vec3 nm = texture(uWallN, uv).xyz * 2.0 - 1.0;
    N = normalize(vec3(nm.x, nm.y, -nm.z));
    rough = 0.8;
    // Plinthe sombre à la jonction mur/sol
    float h = P.y + Hc;
    albedo *= mix(0.55, 1.0, smoothstep(0.0, 0.35, h));
  }
  albedo = pow(albedo, vec3(2.2)) * 1.25;

  // Néant mythique : désature et fait apparaître des veines incandescentes.
  float voidAmt = uEnv.y;
  vec3 emissive = vec3(0.0);
  if (voidAmt > 0.001) {
    vec2 q = (isFloor ? P.xz * 0.8 : P.xy * 0.7) + vec2(uTime * 0.05, -uTime * 0.03);
    float n = fbm(q * 2.0 + fbm(q * 1.5 + uTime * 0.15) * 1.6);
    float vein = pow(clamp(1.0 - abs(n * 2.0 - 1.0) * 3.2, 0.0, 1.0), 6.0);
    float pulse = 0.65 + 0.35 * sin(uTime * 3.1 + n * 9.0);
    emissive = uVoidColor * vein * pulse * 2.4 * voidAmt;
    float lum = dot(albedo, vec3(0.299, 0.587, 0.114));
    albedo = mix(albedo, vec3(lum) * vec3(0.55, 0.45, 0.7), voidAmt * 0.85);
  }

  vec3 V = normalize(-P);
  vec3 col = albedo * uAmbient;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uLightCount) break;
    vec3 L = uLightPos[i].xyz - P;
    float d = length(L);
    vec3 Ln = L / max(d, 1e-3);
    float r = uLightPos[i].w;
    // atténuation physique fenêtrée : des flaques de lumière nettes, du noir entre elles
    float x = d / (r * 4.0);
    float win = clamp(1.0 - x * x * x * x, 0.0, 1.0);
    float att = win * win / (1.0 + (d * d) / (r * r));
    float spotCos = uLightCol[i].w;
    if (spotCos > 0.0) att *= smoothstep(spotCos, mix(spotCos, 1.0, 0.45), dot(-Ln, vec3(0.0, -1.0, 0.0)));
    float diff = max(dot(N, Ln), 0.0);
    // éclairage enveloppant pour adoucir les ombres des reliefs
    diff = diff * 0.8 + 0.2 * max(dot(N, Ln) * 0.5 + 0.5, 0.0);
    vec3 H = normalize(Ln + V);
    float spec = pow(max(dot(N, H), 0.0), 28.0) * (1.0 - rough) * 1.4;
    col += uLightCol[i].rgb * att * (albedo * diff + spec);
  }

  // Caustiques (Citadelle engloutie)
  if (uEnv.z > 0.001) {
    vec2 q = (isFloor ? P.xz : P.xy) * 1.6;
    float ca = pow(abs(sin(q.x * 3.0 + fbm(q + uTime * 0.4) * 6.0) * sin(q.y * 3.0 + fbm(q * 1.3 - uTime * 0.3) * 6.0)), 6.0);
    col += vec3(0.2, 0.6, 0.8) * ca * uEnv.z * albedo * 3.0;
  }

  col += emissive;

  // Brume et assombrissement en profondeur / en hauteur
  float dist = length(P);
  float fog = 1.0 - exp(-dist * 0.075 * (1.0 + uEnv.w));
  col = mix(col, uFogColor, fog * 0.85);
  if (!isFloor) col *= mix(1.0, 0.25, smoothstep(0.6, 3.6, P.y + Hc));
  col *= (1.0 - uEnv.x);

  col = col / (1.0 + col * 0.35);
  frag = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}`;

export const FS_COPY = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 frag;
uniform sampler2D uTex;
uniform bool uFlipY;
void main() {
  vec2 uv = uFlipY ? vec2(vUv.x, 1.0 - vUv.y) : vUv;
  frag = texture(uTex, uv);
}`;

/** Extraction des zones lumineuses (genou doux) + sous-échantillonnage. */
export const FS_BRIGHT = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 frag;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThreshold;
void main() {
  vec3 c = texture(uTex, vUv + uTexel * vec2(-0.5, -0.5)).rgb
         + texture(uTex, vUv + uTexel * vec2(0.5, -0.5)).rgb
         + texture(uTex, vUv + uTexel * vec2(-0.5, 0.5)).rgb
         + texture(uTex, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  c *= 0.25;
  float br = max(c.r, max(c.g, c.b));
  float knee = 0.25;
  float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  frag = vec4(c * contrib, 1.0);
}`;

export const FS_BLUR = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 frag;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += texture(uTex, vUv + uDir * 1.3846153846).rgb * 0.3162162162;
  c += texture(uTex, vUv - uDir * 1.3846153846).rgb * 0.3162162162;
  c += texture(uTex, vUv + uDir * 3.2307692308).rgb * 0.0702702703;
  c += texture(uTex, vUv - uDir * 3.2307692308).rgb * 0.0702702703;
  frag = vec4(c, 1.0);
}`;

export const MAX_WAVES = 4;

/** Passe finale : distorsion (ondes de choc), aberration chromatique, bloom, étalonnage. */
export const FS_FINAL = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 frag;
uniform sampler2D uScene;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform vec2 uRes;
uniform vec4 uWaves[${MAX_WAVES}];   // xy: centre (px), z: rayon (px), w: force
uniform float uWaveWidth[${MAX_WAVES}];
uniform float uBloomStrength;
uniform float uChroma;
uniform vec4 uFlash;               // rgb, amount
uniform float uHurt;               // coup reçu : liseré de sang aux bords, 0..1
uniform float uVignette;
uniform float uSaturation;
uniform float uContrast;
uniform float uExposure;
uniform vec3 uTint;
uniform float uTime;
uniform float uGrain;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 px = vUv * uRes;
  vec2 offset = vec2(0.0);
  float ring = 0.0;
  for (int i = 0; i < ${MAX_WAVES}; i++) {
    vec4 w = uWaves[i];
    if (w.w <= 0.0) continue;
    vec2 d = px - w.xy;
    float dist = length(d);
    float width = uWaveWidth[i];
    float x = (dist - w.z) / width;
    float prof = exp(-x * x) * x;
    offset += normalize(d + 1e-4) * prof * w.w * width * 0.6;
    ring += exp(-x * x) * w.w;
  }
  vec2 uv = (px - offset) / uRes;
  vec2 fromC = uv - 0.5;
  float ca = uChroma * (0.6 + dot(fromC, fromC) * 2.0) + ring * 0.004;
  vec3 col;
  col.r = texture(uScene, uv + fromC * ca).r;
  col.g = texture(uScene, uv).g;
  col.b = texture(uScene, uv - fromC * ca).b;

  vec3 bloom = texture(uBloom1, uv).rgb * 0.6 + texture(uBloom2, uv).rgb * 0.9;
  col += bloom * uBloomStrength;
  col += ring * 0.06 * vec3(1.0, 0.95, 0.9);

  col *= uExposure;
  col *= uTint;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, uSaturation);
  col = (col - 0.5) * uContrast + 0.5;

  float vig = smoothstep(0.95, 0.25, length(fromC * vec2(1.0, uRes.y / uRes.x) * 1.35));
  col *= mix(1.0, vig, uVignette);

  // coup reçu : le sang monte des bords ; le centre (héros, télégraphes) garde ses couleurs
  float edge = smoothstep(0.55, 1.3, length(fromC * 2.0));
  col = mix(col, vec3(0.36, 0.0, 0.02), clamp(uHurt, 0.0, 1.0) * edge * 0.85);
  col = mix(col, uFlash.rgb, clamp(uFlash.a, 0.0, 1.0));
  col += (hash(px + fract(uTime) * 100.0) - 0.5) * uGrain;
  frag = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
