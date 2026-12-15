/** Petits utilitaires DOM sans dépendance. */
import { CURRENCIES, CurrencyId } from '../config/gameConfig';
import { formatNumber } from '../core/math';
import { glyphDataUrl } from '../render/ItemIcons';

type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | EventListener | undefined | null>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'class') el.className = String(v);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (k === 'html') el.innerHTML = String(v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: HTMLElement, children: (Child | Child[])[]): void {
  for (const c of children) {
    if (Array.isArray(c)) append(el, c);
    else if (c === null || c === undefined || c === false) continue;
    else el.append(c instanceof Node ? c : String(c));
  }
}

export function clear(el: HTMLElement): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Icône monochrome (game-icons) teintée, en <i> avec image de fond. */
export function glyph(name: string, color = '#d6a44c', cls = 'ico'): HTMLElement {
  const i = h('i', { class: cls, 'aria-hidden': 'true' });
  i.style.backgroundImage = `url(${glyphDataUrl(name, color, 64)})`;
  return i;
}

export function currencyChip(id: CurrencyId, amount: number, opts: { have?: number; plus?: boolean } = {}): HTMLElement {
  const def = CURRENCIES[id];
  const lacking = opts.have !== undefined && opts.have < amount;
  return h(
    'span',
    { class: `cost${lacking ? ' lacking' : ''}`, title: def.name, style: `--cc:${def.color}` },
    glyph(def.icon, def.color),
    `${opts.plus ? '+' : ''}${formatNumber(amount)}`,
  );
}

export function costRow(cost: Partial<Record<CurrencyId, number>>, have?: Record<CurrencyId, number>, plus = false): HTMLElement {
  const row = h('span', { class: 'cost-row' });
  for (const [k, v] of Object.entries(cost) as [CurrencyId, number][]) {
    if (!v) continue;
    row.append(currencyChip(k, v, { have: have?.[k], plus }));
  }
  return row;
}

/** Joue une animation WAAPI et renvoie sa promesse de fin. */
export function animate(el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions): Promise<void> {
  if (!el.animate) return Promise.resolve();
  const a = el.animate(frames, opts);
  return a.finished.then(
    () => undefined,
    () => undefined,
  );
}

export const EASE = {
  outBack: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  outExpo: 'cubic-bezier(0.16, 1, 0.3, 1)',
  inBack: 'cubic-bezier(0.36, 0, 0.66, -0.56)',
  outQuart: 'cubic-bezier(0.25, 1, 0.5, 1)',
};

/** Compteur numérique animé (or, puissance…). */
export function tweenNumber(el: HTMLElement, from: number, to: number, ms = 600, fmt: (n: number) => string = (n) => formatNumber(Math.round(n))): void {
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
