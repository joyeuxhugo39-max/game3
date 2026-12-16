/**
 * Outil (pas un test) : audit automatique d'interface — skill `perfect-ui`.
 *   npm run ui:audit -- [--only hall,panel-forge] [--mobile] [--label nom] [--strict]
 *
 * Pour chaque scène, sur les éléments visibles :
 *  - cibles interactives trop petites (< 24 px = erreur ; < 44 px sur mobile = avertissement) ;
 *  - éléments sortant de l'écran (erreur) ; texte < 12 px (avertissement ; < 10 px = erreur) ;
 *  - contraste texte / fond < 4,5:1 (< 3:1 pour le grand texte) = erreur (ART_DIRECTION §6) — fond déduit
 *    des couleurs CSS opaques des ancêtres ; sans fond opaque (scène dessinée derrière), estimé sur #07060a,
 *    marqué « estimé » et rétrogradé en avertissement (à vérifier à l'œil sur la capture) ;
 *  - éléments interactifs qui se chevauchent.
 * Précisions de mesure (P3.9) :
 *  - un sous-arbre `inert` (interface derrière une fenêtre modale) n'est ni interactif ni lu : il est audité dans
 *    sa propre scène (ex. `hall`) ;
 *  - un texte hors de l'écran mais dans un conteneur qui défile (overflow auto/scroll), lui-même à l'écran, est
 *    atteignable : pas « hors-écran » ;
 *  - texte en dégradé (`background-clip: text`, couleur transparente) : contraste du pire arrêt du dégradé ;
 *  - visibilité : opacité effective (produit des opacités des ancêtres), comme à l'écran ;
 *  - élément dont l'opacité est animée (apparition/disparition) : contraste mesuré à l'opacité de pointe (1),
 *    marqué « animé » — une image prise au milieu d'un fondu ne dit rien de la lisibilité.
 * Sortie : artifacts/ui-audit/<label>/<scène>.json + résumé. `--strict` : échec s'il reste une erreur.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { bootGame, SCENES } from '../harness';

const DEFAULT = ['hall', 'panel-inventory', 'panel-character', 'panel-forge', 'panel-codex', 'panel-rates', 'panel-dungeon', 'dungeon-map', 'dungeon-combat'];
const only = (process.env.LR_ONLY ?? '').split(',').filter(Boolean);
const mobile = process.env.LR_MOBILE === '1';
const strict = process.env.LR_STRICT === '1';
const label = (process.env.LR_LABEL || 'latest') + (mobile ? '-mobile' : '');
const outDir = join('artifacts', 'ui-audit', label);
test.use(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1600, height: 900 } });
test.setTimeout(180_000);

interface Finding { level: 'erreur' | 'avertissement'; rule: string; el: string; detail: string }

for (const name of only.length ? only : DEFAULT) {
  test(`audit UI ${name}${mobile ? ' (mobile)' : ''}`, async ({ page }) => {
    const scene = SCENES[name];
    if (!scene) throw new Error(`scène inconnue : ${name}`);
    const { errors } = await bootGame(page);
    await scene(page);
    const findings: Finding[] = await page.evaluate((isMobile) => {
      const out: Finding[] = [];
      const vw = innerWidth;
      const vh = innerHeight;
      const desc = (e: Element) => {
        const id = e.id ? `#${e.id}` : '';
        const cls = typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
        const txt = (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
        return `${e.tagName.toLowerCase()}${id}${cls}${txt ? ` « ${txt} »` : ''}`;
      };
      const visible = (e: Element) => {
        const s = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        // opacité effective : un texte dans un bandeau effacé (opacité 0 du parent) n'est pas visible
        let op = 1;
        for (let a: Element | null = e; a; a = a.parentElement) op *= Number(getComputedStyle(a).opacity);
        return !e.closest('[inert]') && s.visibility !== 'hidden' && s.display !== 'none' && op > 0.05 && r.width > 0 && r.height > 0;
      };
      const parse = (c: string): [number, number, number, number] | null => {
        const m = c.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
        return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
      };
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const over = (top: number[], a: number, under: number[]) => top.map((v, i) => v * a + under[i] * (1 - a));
      const background = (e: Element): { rgb: number[]; estimated: boolean } => {
        const layers: [number, number, number, number][] = [];
        for (let n: Element | null = e; n; n = n.parentElement) {
          const s = getComputedStyle(n);
          const c = parse(s.backgroundColor);
          if (c && c[3] > 0) layers.push(c);
          if (c && c[3] >= 1) break;
        }
        let rgb = [7, 6, 10];
        const estimated = !layers.length || layers[layers.length - 1][3] < 1;
        for (let i = layers.length - 1; i >= 0; i--) rgb = over(layers[i].slice(0, 3), layers[i][3], rgb);
        return { rgb, estimated };
      };
      // conteneur défilant (lui-même à l'écran) qui contient l'élément : on l'atteint en faisant défiler
      const inScroller = (e: Element) => {
        for (let n = e.parentElement; n; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (/(auto|scroll)/.test(s.overflowY + s.overflowX)) {
            const r = n.getBoundingClientRect();
            return r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1;
          }
        }
        return false;
      };
      const interactive = [...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [onclick], .nav-btn, .dg-node.can')].filter(visible);
      const boxes: { e: Element; r: DOMRect }[] = [];
      for (const e of interactive) {
        if ((e as HTMLButtonElement).disabled) continue;
        const r = e.getBoundingClientRect();
        boxes.push({ e, r });
        const minSide = Math.min(r.width, r.height);
        if (minSide < 24) out.push({ level: 'erreur', rule: 'cible-trop-petite', el: desc(e), detail: `${Math.round(r.width)}×${Math.round(r.height)} px (< 24)` });
        else if (isMobile && minSide < 44) out.push({ level: 'avertissement', rule: 'cible-tactile', el: desc(e), detail: `${Math.round(r.width)}×${Math.round(r.height)} px (< 44 sur mobile)` });
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
          const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
          const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
          if (ix > 4 && iy > 4) out.push({ level: 'erreur', rule: 'chevauchement', el: desc(a.e), detail: `recouvre ${desc(b.e)} (${Math.round(ix)}×${Math.round(iy)} px)` });
        }
      }
      const texts = [...document.querySelectorAll('body *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 1) && visible(e));
      for (const e of texts) {
        const s = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        if ((r.right > vw + 1 || r.bottom > vh + 1 || r.left < -1 || r.top < -1) && !inScroller(e)) out.push({ level: 'erreur', rule: 'hors-ecran', el: desc(e), detail: `boîte ${Math.round(r.left)},${Math.round(r.top)} → ${Math.round(r.right)},${Math.round(r.bottom)} (écran ${vw}×${vh})` });
        const size = parseFloat(s.fontSize);
        if (size < 12) out.push({ level: size < 10 ? 'erreur' : 'avertissement', rule: 'texte-petit', el: desc(e), detail: `${size.toFixed(1)} px` });
        const fg = parse(s.color);
        if (!fg) continue;
        const bg = background(e);
        const animated = e.getAnimations().length > 0;
        const opacity = animated ? 1 : Number(s.opacity);
        // texte en dégradé : couleurs des arrêts (la couleur du texte est transparente)
        const clipText = s.backgroundClip === 'text' || (s as unknown as { webkitBackgroundClip?: string }).webkitBackgroundClip === 'text';
        const stops = clipText ? [...s.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map((m) => parse(m[0])).filter((c): c is [number, number, number, number] => !!c) : [];
        const fills = stops.length ? stops : [fg];
        let ratio = Infinity;
        for (const c of fills) {
          const fgRgb = over(c.slice(0, 3), c[3] * opacity, bg.rgb);
          const [l1, l2] = [lum(fgRgb), lum(bg.rgb)].sort((x, y) => y - x);
          ratio = Math.min(ratio, (l1 + 0.05) / (l2 + 0.05));
        }
        const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
        const min = large ? 3 : 4.5;
        const note = (bg.estimated ? ' — fond estimé' : '') + (stops.length ? ' — dégradé (pire arrêt)' : '') + (animated ? ' — animé (opacité de pointe)' : '');
        if (ratio < min) out.push({ level: bg.estimated ? 'avertissement' : 'erreur', rule: 'contraste', el: desc(e), detail: `${ratio.toFixed(2)}:1 (min ${min}:1)${note}` });
      }
      return out;
    }, mobile);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, `${name}.json`), JSON.stringify(findings, null, 2));
    const errs = findings.filter((f) => f.level === 'erreur');
    console.log(`\n[${name}${mobile ? ' mobile' : ''}] ${errs.length} erreur(s), ${findings.length - errs.length} avertissement(s)`);
    for (const f of findings.slice(0, 12)) console.log(`  ${f.level === 'erreur' ? '✗' : '·'} ${f.rule} — ${f.el} — ${f.detail}`);
    if (findings.length > 12) console.log(`  … ${findings.length - 12} autres (voir ${outDir}/${name}.json)`);
    expect(errors, 'erreurs JavaScript').toEqual([]);
    if (strict) expect(errs.map((f) => `${f.rule} ${f.el} ${f.detail}`)).toEqual([]);
  });
}
