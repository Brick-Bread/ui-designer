import type { Tokens } from './types';

export type RGBA = [number, number, number, number];

export function parseColor(s: string | undefined): RGBA | null {
  if (!s) return null;
  s = s.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255, 1];
  if (s === 'black') return [0, 0, 0, 1];
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    if (p.length >= 3) return [p[0], p[1], p[2], p[3] ?? 1];
  }
  return null;
}

/** "$name" → token value; anything else returned as-is. */
export function tokenColor(v: string | undefined, t: Tokens): string | undefined {
  if (!v) return v;
  const m = v.trim().match(/^\$([a-zA-Z0-9-]+)$/);
  if (m) return t.colors.find((c) => c.name === m[1])?.value;
  return v;
}

function lin(c: number) {
  c /= 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
export const luminance = ([r, g, b]: RGBA) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

export function contrast(a: RGBA, b: RGBA) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

export function hsl([r, g, b]: RGBA): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function colorsIn(str: string, t: Tokens): RGBA[] {
  const out: RGBA[] = [];
  for (const m of str.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]+\)|\$[a-zA-Z0-9-]+/g)) {
    const c = parseColor(tokenColor(m[0], t));
    if (c) out.push(c);
  }
  return out;
}
