import type { Design, FontFace, NodeStyle, NodeType, Tokens, UINode } from '../types';
import { sanitizeHtml } from '../render';
import { uid } from '../tree';
import { THEMES, cloneTokens, defaultMeta } from '../defaults';
import { hsl, parseColor, type RGBA } from '../color';

export interface RawNode {
  kind: NodeType;
  tag: string;
  name: string;
  x: number; y: number; w: number; h: number;
  text?: string;
  html?: string;
  src?: string;
  placeholder?: string;
  abs?: boolean;
  /** doc-space rect to cut out of the screenshot (video, canvas, iframe…) */
  crop?: [number, number, number, number, number?];
  style: NodeStyle;
  children: RawNode[];
}

export interface Payload {
  v: 1;
  url: string;
  title: string;
  width: number;
  height: number;
  page: RawNode;
  floating: RawNode[];
  count: number;
  truncated: boolean;
  screenshot?: string | null;
  mode?: 'exact' | 'flow';
  vw?: number;
  fontFaces?: { family: string; src: string; weight: string; style: string; unicodeRange: string }[];
  sheets?: string[];
  usedFamilies?: string[];
  usedFaces?: Record<string, string[]>;
  /** fonts already embedded by the extension (fetched from inside the page) */
  fonts?: FontFace[];
  cropCount?: number;
  crops?: Record<string, string>;
}

export function isPayload(p: unknown): p is Payload {
  const x = p as Payload;
  return !!x && x.v === 1 && typeof x.width === 'number' && !!x.page && Array.isArray(x.page.children) && Array.isArray(x.floating);
}

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
export function toHex(c: string): string {
  const p = parseColor(c);
  if (!p) return c;
  return '#' + hex2(p[0]) + hex2(p[1]) + hex2(p[2]) + (p[3] < 1 ? hex2(p[3] * 255) : '');
}
const hexAll = (v: string) => v.replace(/rgba?\([^)]*\)/g, (m) => toHex(m).toUpperCase());

const COLOR_KEYS: (keyof NodeStyle)[] = ['background', 'color', 'borderColor', 'shadow', 'customCss'];

function walkRaw(nodes: RawNode[], fn: (n: RawNode) => void) {
  for (const n of nodes) { fn(n); walkRaw(n.children, fn); }
}

class Tally<K> {
  m = new Map<K, number>();
  add(k: K | undefined | null, w = 1) { if (k != null && k !== '') this.m.set(k, (this.m.get(k) ?? 0) + w); }
  sorted() { return [...this.m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k); }
  top() { return this.sorted()[0]; }
}

const solid = (c?: string) => !!c && /^#[0-9A-F]{6}$/i.test(c);
const lum = (c: string) => { const p = parseColor(c) as RGBA; return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255; };
const sat = (c: string) => hsl(parseColor(c) as RGBA)[1];
const dist = (a: string, b: string) => { const x = parseColor(a)!, y = parseColor(b)!; return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]); };

export function payloadToDesign(p: Payload, screenshot: { src: string; height: number } | null, fonts: FontFace[] = []): Design {
  const all = [p.page, ...p.floating];

  // 1. Normalise colours to hex
  walkRaw(all, (n) => {
    for (const k of COLOR_KEYS) {
      const v = n.style[k];
      if (typeof v === 'string') (n.style as Record<string, unknown>)[k] = hexAll(v);
    }
  });

  // 2. Gather stats
  const text = new Tally<string>(), bgs = new Tally<string>(), borders = new Tally<string>(), accents = new Tally<string>(),
    onAccent = new Map<string, Tally<string>>(), headFont = new Tally<string>(), bodyFont = new Tally<string>(), monoFont = new Tally<string>(),
    sizes = new Tally<number>(), radii = new Tally<number>(), shadows = new Tally<string>();
  walkRaw(all, (n) => {
    const s = n.style;
    const len = (n.text ?? '').length;
    if (len && solid(s.color)) text.add(s.color!.toUpperCase(), len);
    if (solid(s.background)) bgs.add(s.background!.toUpperCase(), n.w * n.h);
    if (solid(s.borderColor)) borders.add(s.borderColor!.toUpperCase());
    if ((n.kind === 'button' || n.kind === 'badge') && solid(s.background)) {
      const b = s.background!.toUpperCase();
      accents.add(b, 4 + sat(b) * 10);
      if (solid(s.color)) { const t = onAccent.get(b) ?? new Tally<string>(); t.add(s.color!.toUpperCase()); onAccent.set(b, t); }
    }
    if (n.tag === 'a' && solid(s.color) && sat(s.color!) > 0.25) accents.add(s.color!.toUpperCase(), 1 + sat(s.color!) * 4);
    if (s.fontFamily) {
      if (n.kind === 'heading') headFont.add(s.fontFamily, len + 10);
      else if (/^(code|pre|kbd|samp)$/.test(n.tag)) monoFont.add(s.fontFamily, len + 1);
      else if (len) bodyFont.add(s.fontFamily, len);
    }
    if (len && n.kind === 'text' && s.fontSize) sizes.add(Math.round(parseFloat(s.fontSize)), len);
    if (s.radius && /^[\d.]+px$/.test(s.radius)) { const r = parseFloat(s.radius); if (r > 0 && r < 100) radii.add(r); }
    if (s.shadow) shadows.add(s.shadow);
  });

  // 3. Colour tokens
  const bg = toHex(p.page.style.background && solid(hexAll(p.page.style.background)) ? p.page.style.background : '#FFFFFF').toUpperCase();
  const ink = text.top() ?? (lum(bg) > 0.5 ? '#1A1A1A' : '#F2F2F2');
  const muted = text.sorted().find((c) => c !== ink && dist(c, ink) > 40 && dist(c, bg) > 60) ?? ink;
  const surface = bgs.sorted().find((c) => c !== bg && sat(c) < 0.25) ?? bg;
  const accent = accents.top() ?? bgs.sorted().find((c) => sat(c) > 0.35) ?? ink;
  const accentInk = onAccent.get(accent)?.top() ?? (lum(accent) > 0.55 ? '#111111' : '#FFFFFF');
  const line = borders.top() ?? (lum(bg) > 0.5 ? '#E5E5E5' : '#2A2A2A');
  const colors = [
    { name: 'bg', value: bg }, { name: 'surface', value: surface }, { name: 'ink', value: ink }, { name: 'muted', value: muted },
    { name: 'line', value: line }, { name: 'accent', value: accent }, { name: 'accent-ink', value: accentInk },
  ];
  const taken = new Set(colors.map((c) => c.value));
  let extra = 1;
  for (const c of [...bgs.sorted(), ...text.sorted()]) {
    if (extra > 5) break;
    if (taken.has(c)) continue;
    const uses = (bgs.m.has(c) ? 1 : 0) + (text.m.get(c) ?? 0);
    if (uses < 1) continue;
    colors.push({ name: 'color-' + extra++, value: c });
    taken.add(c);
  }

  // 4. Fonts, type, radii, shadows
  const body = bodyFont.top() ?? 'system-ui, sans-serif';
  const heading = headFont.top() ?? body;
  const mono = monoFont.top() ?? 'JetBrains Mono';
  const base = sizes.top() ?? 16;
  const rs = [...new Set(radii.sorted().slice(0, 3))].sort((a, b) => a - b);
  const theme = cloneTokens(THEMES[0].tokens);
  const tokens: Tokens = {
    ...theme,
    colors,
    fonts: { heading, body, mono },
    typeBase: base,
    typeRatio: 1.25,
    spaceUnit: 4,
    radii: { sm: rs[0] ?? 4, md: rs[1] ?? rs[0] ?? 8, lg: rs[2] ?? rs[1] ?? rs[0] ?? 12, full: 999 },
    shadows: { sm: 'none', md: 'none', lg: 'none' },
  };
  const sh = shadows.sorted().slice(0, 3).sort((a, b) => a.length - b.length);
  (['sm', 'md', 'lg'] as const).forEach((k, i) => { if (sh[i]) tokens.shadows[k] = sh[i]; });

  // 5. Tokenise style values
  const colorToken = new Map(colors.map((c) => [c.value.toUpperCase(), '$' + c.name]));
  const radiusToken = new Map<string, string>();
  (['lg', 'md', 'sm'] as const).forEach((k) => radiusToken.set(tokens.radii[k] + 'px', '$' + k));
  radiusToken.set('50%', '$full');
  const shadowToken = new Map<string, string>();
  (['lg', 'md', 'sm'] as const).forEach((k) => { if (tokens.shadows[k] !== 'none') shadowToken.set(tokens.shadows[k], '$' + k); });

  const conv = (r: RawNode, root: boolean): UINode => {
    const s: NodeStyle = { ...r.style };
    for (const k of ['background', 'color', 'borderColor'] as const) {
      const v = s[k];
      if (v && colorToken.has(v.toUpperCase())) s[k] = colorToken.get(v.toUpperCase());
    }
    if (s.radius && radiusToken.has(s.radius)) s.radius = radiusToken.get(s.radius);
    if (s.shadow && shadowToken.has(s.shadow)) s.shadow = shadowToken.get(s.shadow);
    if (s.fontFamily) {
      if (s.fontFamily === heading) s.fontFamily = '$heading';
      else if (s.fontFamily === body) s.fontFamily = '$body';
      else if (s.fontFamily === mono) s.fontFamily = '$mono';
    }
    return {
      id: uid(r.kind),
      type: r.kind,
      name: r.name || r.kind,
      x: root ? Math.round(r.x) : Math.round((r.x ?? 0) * 10) / 10,
      y: root ? Math.round(r.y) : Math.round((r.y ?? 0) * 10) / 10,
      text: r.text,
      html: r.html ? sanitizeHtml(r.html) : undefined,
      src: r.src,
      placeholder: r.placeholder,
      style: s,
      animations: [],
      children: r.children.map((c) => conv(c, false)),
    };
  };

  const page = conv(p.page, true);
  page.locked = true;
  const nodes: UINode[] = [page, ...p.floating.map((f) => conv(f, true))];
  if (screenshot) {
    nodes.push({
      id: uid('image'), type: 'image', name: 'Reference screenshot', x: 0, y: 0, src: screenshot.src,
      style: { width: String(p.width), height: String(Math.round(screenshot.height)), opacity: 0.5, customCss: 'object-fit: fill; object-position: top' },
      animations: [], children: [], hidden: true, locked: true, reference: true,
    });
  }

  let host = p.url;
  try { host = new URL(p.url).hostname.replace(/^www\./, ''); } catch { /* keep raw */ }
  return {
    version: 1,
    fonts: fonts.length ? fonts : undefined,
    name: (p.title || host).slice(0, 60),
    tokens,
    artboard: { width: Math.round(p.width), height: Math.round(Math.max(p.height, 400)), background: '$bg' },
    nodes,
    meta: {
      ...defaultMeta(),
      intent: `A recreation of ${p.url}`,
      notes: `Imported from ${p.url}. Layout values were measured from the live page at ${Math.round(p.width)}px wide, so keep the proportions but build it with real responsive layout.`,
    },
  };
}
