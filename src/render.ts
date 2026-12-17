import type { CSSProperties } from 'react';
import type { Design, NodeStyle, Tokens, UINode } from './types';
import { fontStack } from './fonts';
import { walk } from './tree';

export const SCALE_STEPS = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl'] as const;

export function scaleSize(t: Tokens, step: string) {
  const i = SCALE_STEPS.indexOf(step as (typeof SCALE_STEPS)[number]);
  if (i < 0) return t.typeBase;
  return Math.round(t.typeBase * Math.pow(t.typeRatio, i - 2) * 100) / 100;
}

/** Replace $token references inside a color/gradient/shadow string. */
export const resolveColor = (v: string) => v.replace(/\$([a-zA-Z0-9-]+)/g, 'var(--color-$1)');

export function resolveShadow(v: string) {
  if (/^\$(sm|md|lg|xl|none)$/.test(v)) return `var(--shadow-${v.slice(1)})`;
  return resolveColor(v);
}
export function resolveRadius(v: string) {
  if (v.startsWith('$')) return `var(--radius-${v.slice(1)})`;
  return /^-?\d+(\.\d+)?$/.test(v) ? v + 'px' : v;
}
export function resolveFont(v: string) {
  if (v.startsWith('$')) return `var(--font-${v.slice(1)})`;
  return fontStack(v);
}
export function resolveSize(v: string) {
  if (v.startsWith('$')) return `var(--size-${v.slice(1)})`;
  return /^-?\d+(\.\d+)?$/.test(v) ? v + 'px' : v;
}
const px = (v: string) => (/^-?\d+(\.\d+)?$/.test(v) ? v + 'px' : v);

export function tokenVars(t: Tokens): Record<string, string> {
  const m: Record<string, string> = {};
  for (const c of t.colors) m[`--color-${c.name}`] = c.value;
  m['--font-heading'] = fontStack(t.fonts.heading);
  m['--font-body'] = fontStack(t.fonts.body);
  m['--font-mono'] = fontStack(t.fonts.mono);
  for (const s of SCALE_STEPS) m[`--size-${s}`] = scaleSize(t, s) + 'px';
  for (const [k, v] of Object.entries(t.radii)) m[`--radius-${k}`] = v + 'px';
  for (const [k, v] of Object.entries(t.shadows)) m[`--shadow-${k}`] = resolveColor(v);
  m['--space'] = t.spaceUnit + 'px';
  m['--motion-fast'] = t.motion.fast + 'ms';
  m['--motion-base'] = t.motion.base + 'ms';
  m['--motion-slow'] = t.motion.slow + 'ms';
  m['--ease'] = t.motion.easing;
  return m;
}

export function tokensCss(t: Tokens, selector = ':root') {
  const lines = Object.entries(tokenVars(t)).map(([k, v]) => `  ${k}: ${v};`);
  return `${selector} {\n${lines.join('\n')}\n}`;
}

export interface Ctx { isRoot: boolean; parentDir?: 'row' | 'column'; parentAbsolute?: boolean }

function dim(v: string | undefined, axis: 'width' | 'height', ctx: Ctx, m: Record<string, string>) {
  if (!v || v === 'auto') return;
  if (v === 'fill') {
    if (ctx.isRoot) { m[axis] = '100%'; return; }
    const main = (ctx.parentDir === 'row') === (axis === 'width');
    if (main) { m['flex'] = '1 1 0'; m[axis === 'width' ? 'min-width' : 'min-height'] = '0'; }
    else m['align-self'] = 'stretch';
    return;
  }
  m[axis] = px(v);
}

/** Split declarations on ';' but not inside quotes or parentheses (data: URLs contain ';'). */
export function splitDecls(css: string): string[] {
  const out: string[] = [];
  let depth = 0, quote = '', cur = '';
  for (const ch of css) {
    if (quote) { if (ch === quote) quote = ''; cur += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ';' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

export function parseCustomCss(css: string): Record<string, string> {
  const m: Record<string, string> = {};
  for (const decl of splitDecls(css)) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const k = decl.slice(0, i).trim();
    const v = decl.slice(i + 1).trim();
    if (k && v) m[k] = resolveColor(v);
  }
  return m;
}

/** Node style → CSS declarations (kebab-case). Single source for canvas + export. */
export function cssMap(node: UINode, ctx: Ctx): Record<string, string> {
  const s: NodeStyle = node.style;
  const m: Record<string, string> = {};
  if (ctx.isRoot || ctx.parentAbsolute) { m['position'] = 'absolute'; m['left'] = node.x + 'px'; m['top'] = node.y + 'px'; }
  else m['position'] = 'relative';
  m['box-sizing'] = 'border-box';

  switch (node.type) {
    case 'frame': case 'stack':
      if (s.layout === 'absolute') { m['display'] = 'block'; break; }
      m['display'] = 'flex';
      m['flex-direction'] = s.direction ?? 'column';
      if (s.wrap) m['flex-wrap'] = 'wrap';
      break;
    case 'button': case 'badge':
      m['display'] = 'inline-flex'; m['align-items'] = 'center'; m['justify-content'] = 'center';
      m['white-space'] = 'nowrap'; m['border'] = 'none';
      if (node.type === 'button') m['cursor'] = 'pointer';
      break;
    case 'avatar':
      m['display'] = 'inline-flex'; m['align-items'] = 'center'; m['justify-content'] = 'center'; m['flex-shrink'] = '0'; m['overflow'] = 'hidden';
      break;
    case 'icon':
      m['display'] = 'inline-flex'; m['flex-shrink'] = '0';
      break;
    case 'text': case 'heading':
      m['margin'] = '0'; m['white-space'] = 'pre-wrap';
      break;
    case 'image':
      m['display'] = 'block'; m['object-fit'] = 'cover';
      break;
    case 'input':
      m['outline'] = 'none'; m['border'] = 'none';
      break;
    case 'toggle':
      m['display'] = 'inline-flex'; m['flex-shrink'] = '0';
      break;
  }
  if (s.layout !== 'absolute') {
    if (s.gap != null) m['gap'] = s.gap + 'px';
    if (s.align) m['align-items'] = s.align;
    if (s.justify) m['justify-content'] = s.justify;
  }
  dim(s.width, 'width', ctx, m);
  dim(s.height, 'height', ctx, m);
  if (s.minHeight) m['min-height'] = px(s.minHeight);
  if (s.maxWidth) m['max-width'] = px(s.maxWidth);
  if (s.alignSelf && s.alignSelf !== 'auto') m['align-self'] = s.alignSelf;
  if (s.padding) m['padding'] = s.padding.split(/\s+/).map(px).join(' ');
  if (s.overflow) m['overflow'] = s.overflow;
  if (s.background) m['background'] = resolveColor(s.background);
  if (s.color) m['color'] = resolveColor(s.color);
  if (s.borderWidth && s.borderStyle !== 'none') {
    m['border'] = `${s.borderWidth}px ${s.borderStyle ?? 'solid'} ${resolveColor(s.borderColor ?? 'currentColor')}`;
  }
  if (s.radius) m['border-radius'] = resolveRadius(s.radius);
  if (s.shadow) m['box-shadow'] = resolveShadow(s.shadow);
  if (s.opacity != null && s.opacity !== 1) m['opacity'] = String(s.opacity);
  if (s.backdropBlur) m['backdrop-filter'] = `blur(${s.backdropBlur}px)`;
  if (s.fontFamily) m['font-family'] = resolveFont(s.fontFamily);
  if (s.fontSize) m['font-size'] = resolveSize(s.fontSize);
  if (s.fontWeight) m['font-weight'] = String(s.fontWeight);
  if (s.lineHeight) m['line-height'] = String(s.lineHeight);
  if (s.letterSpacing) m['letter-spacing'] = s.letterSpacing + 'em';
  if (s.textAlign) m['text-align'] = s.textAlign;
  if (s.textTransform && s.textTransform !== 'none') m['text-transform'] = s.textTransform;
  if (s.fontStyle === 'italic') m['font-style'] = 'italic';
  if (s.rotate) m['rotate'] = s.rotate + 'deg';
  if (s.zIndex != null) m['z-index'] = String(s.zIndex);
  if (s.customCss) Object.assign(m, parseCustomCss(s.customCss));
  return m;
}

export function toReact(m: Record<string, string>): CSSProperties {
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(m)) {
    o[k.startsWith('--') ? k : k.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
  }
  return o as CSSProperties;
}

export function hoverDecls(node: UINode): Record<string, string> | null {
  const h = node.hover;
  if (!h) return null;
  const m: Record<string, string> = {};
  if (h.background) m['background'] = resolveColor(h.background);
  if (h.color) m['color'] = resolveColor(h.color);
  if (h.borderColor) m['border-color'] = resolveColor(h.borderColor);
  if (h.shadow) m['box-shadow'] = resolveShadow(h.shadow);
  if (h.translateY) m['translate'] = `0 ${h.translateY}px`;
  if (h.scale && h.scale !== 1) m['scale'] = String(h.scale);
  return Object.keys(m).length ? m : null;
}

export const TRANSITION =
  'background var(--motion-base) var(--ease), color var(--motion-base) var(--ease), border-color var(--motion-base) var(--ease), box-shadow var(--motion-base) var(--ease), translate var(--motion-base) var(--ease), scale var(--motion-base) var(--ease)';

/** Hover rules for the canvas; scoped so they only apply in preview mode. */
export function hoverCss(design: Design, scope: string) {
  const out: string[] = [];
  walk(design.nodes, (n) => {
    const h = hoverDecls(n);
    if (!h) return;
    const sel = `${scope} [data-node="${n.id}"]`;
    out.push(`${sel}{transition:${TRANSITION}}`);
    // !important: canvas nodes carry inline styles, which would otherwise win over :hover
    out.push(`${sel}:hover{${Object.entries(h).map(([k, v]) => `${k}:${v} !important`).join(';')}}`);
  });
  return out.join('\n');
}

export function declsToText(m: Record<string, string>, indent = '  ') {
  return Object.entries(m).map(([k, v]) => `${indent}${k}: ${v};`).join('\n');
}

// ───────── Rich text ─────────
const ALLOWED_TAGS = new Set(['SPAN', 'B', 'STRONG', 'I', 'EM', 'BR', 'CODE', 'SUB', 'SUP', 'S', 'U', 'MARK', 'SMALL', 'A', 'IMG']);

/** Keep only inline formatting tags with safe inline styles. Links become spans (no navigation inside the editor). */
export function sanitizeHtml(html: string): string {
  if (typeof DOMParser === 'undefined') return html.replace(/<[^>]*>/g, '');
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const out = (n: Node): string => {
    if (n.nodeType === 3) return (n.textContent ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
    if (n.nodeType !== 1) return '';
    const el = n as Element;
    const inner = Array.from(el.childNodes).map(out).join('');
    if (!ALLOWED_TAGS.has(el.tagName)) return inner;
    if (el.tagName === 'BR') return '<br>';
    if (el.tagName === 'IMG') {
      const src = el.getAttribute('src') ?? '';
      if (!/^(https?:|data:image\/)/i.test(src)) return '';
      const st = (el.getAttribute('style') ?? '').replace(/url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:/gi, '').replace(/"/g, "'");
      return `<img src="${src.replace(/"/g, '%22')}" alt=""${st ? ` style="${st}"` : ''}>`;
    }
    const tag = el.tagName === 'A' ? 'span' : el.tagName.toLowerCase();
    const style = (el.getAttribute('style') ?? '').replace(/url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:/gi, '').replace(/"/g, "'");
    return `<${tag}${style ? ` style="${style}"` : ''}>${inner}</${tag}>`;
  };
  return Array.from(doc.body.firstChild!.childNodes).map(out).join('');
}

/** @font-face rules for a design's embedded fonts. useOriginal = reference the site URLs instead of embedded data. */
export function fontFaceCss(fonts: { family: string; src: string; url: string; weight?: string; style?: string; unicodeRange?: string }[] | undefined, useOriginal = false) {
  return (fonts ?? []).map((f) => `@font-face { font-family: "${f.family.replace(/"/g, '')}"; src: url("${useOriginal ? f.url : f.src}"); font-weight: ${f.weight ?? 'normal'}; font-style: ${f.style ?? 'normal'}; font-display: swap;${f.unicodeRange ? ` unicode-range: ${f.unicodeRange};` : ''} }`).join('\n');
}
