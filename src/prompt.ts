import type { AnimLib, Design, Framework, UINode } from './types';
import { cssMap, declsToText, fontFaceCss, hoverDecls, scaleSize, tokensCss, TRANSITION } from './render';
import { cssKeyframes, describeKeyframes, TRIGGER_LABEL } from './animation';
import { className, slug, walk } from './tree';
import { googleFontUrl } from './fonts';
import type { Finding } from './humanity';

export const FRAMEWORKS: { id: Framework; label: string; instructions: string }[] = [
  {
    id: 'react-tailwind', label: 'React + TypeScript + Tailwind',
    instructions: 'Build with React 19 + TypeScript + Vite + Tailwind CSS v4. Declare the design tokens as CSS variables in the global stylesheet and expose them through `@theme` so utilities like `bg-surface`, `text-ink`, `rounded-md`, `shadow-md`, `font-heading` map 1:1 to the tokens below. One component per top-level block. Never hard-code a hex value in a component — use the token utilities.',
  },
  {
    id: 'nextjs-tailwind', label: 'Next.js (App Router) + Tailwind',
    instructions: 'Build with Next.js (App Router) + TypeScript + Tailwind CSS v4. Load fonts with `next/font/google`, wire them to the `--font-*` variables. Put tokens in `app/globals.css` under `@theme`. Server components by default; mark only interactive/animated pieces with "use client".',
  },
  {
    id: 'react-css', label: 'React + CSS Modules',
    instructions: 'Build with React 19 + TypeScript + Vite using CSS Modules. Put the tokens in `src/styles/tokens.css` as CSS variables on :root and reference them via `var(--…)` in each module. One component per top-level block.',
  },
  {
    id: 'html', label: 'Plain HTML / CSS / JS',
    instructions: 'Build a static site: `index.html`, `styles.css`, `main.js`. No framework, no build step. Tokens as CSS variables on :root. Semantic HTML5 elements.',
  },
  {
    id: 'vue', label: 'Vue 3 (SFC)',
    instructions: 'Build with Vue 3 + Vite + TypeScript using single-file components with `<script setup>` and scoped styles. Tokens as CSS variables in a global `tokens.css`.',
  },
  {
    id: 'svelte', label: 'Svelte 5 / SvelteKit',
    instructions: 'Build with SvelteKit + Svelte 5 (runes) + TypeScript. Tokens as CSS variables in `app.css`; component styles scoped in each `.svelte` file.',
  },
];

export const ANIM_LIBS: { id: AnimLib; label: string; instructions: string }[] = [
  { id: 'css', label: 'CSS only', instructions: 'Implement motion with CSS @keyframes and transitions only. Use an IntersectionObserver that adds an `.in-view` class for scroll-triggered animations. No animation library.' },
  { id: 'motion', label: 'Motion (motion.dev)', instructions: 'Implement motion with Motion (`motion` package; `motion/react` in React). Map triggers: enter → `initial`/`animate`, scroll → `whileInView` with `viewport={{ once: true, amount: 0.2 }}`, hover → `whileHover`, press → `whileTap`, loop → `animate` with `repeat: Infinity`. Pass cubic-bezier easings as 4-number arrays and linear() strings as CSS easing strings.' },
  { id: 'gsap', label: 'GSAP', instructions: 'Implement motion with GSAP (+ ScrollTrigger for scroll-triggered entries). Convert cubic-bezier easings with CustomEase.' },
];

export const ANTI_AI_RULES = [
  'Do not add anything that is not in this spec: no extra sections, decorative blobs, "✨ New" badges, testimonials, stats, logos or footers unless listed.',
  'No purple/indigo/blue-violet gradients, no gradient text, no glassmorphism, no neon glows unless the spec explicitly contains them.',
  'No emoji used as icons or decoration. Use thin line icons (Lucide, 1.5px stroke) only where the spec has an icon.',
  'Use the exact fonts given. Never substitute Inter, Roboto, Poppins or the system font.',
  'Keep the copy word-for-word. If you must write new copy, make it specific and concrete — no "unlock", "seamless", "elevate", "supercharge", "revolutionize", "next-level".',
  'Respect alignment: do not centre things that are left-aligned, and do not make an asymmetric layout symmetric.',
  'Use the exact spacing, radius and shadow values. Different elements have different radii on purpose; do not round everything the same.',
  'Only add shadows where the spec has them. Use borders and tonal surfaces elsewhere.',
  'Animate exactly what is specified, with the given durations, delays and easings. Nothing else should move, bounce, pulse or glow.',
  'Wrap all motion in `@media (prefers-reduced-motion: no-preference)` (or the library equivalent) so reduced-motion users get the final state instantly.',
  'Every interactive element needs real states: hover, focus-visible (a visible 2px outline in the accent token, offset 2px), active and disabled.',
  'Use semantic HTML (nav, main, section, h1–h3 in order, button vs a, label + input pairs). Meet WCAG AA contrast.',
];

const TYPE_LABEL: Record<UINode['type'], string> = {
  frame: 'Container', stack: 'Layout group', text: 'Text', heading: 'Heading', button: 'Button', input: 'Text input',
  image: 'Image', divider: 'Divider', badge: 'Badge', avatar: 'Avatar', icon: 'Icon', toggle: 'Toggle switch',
};

export type Rects = Record<string, { x: number; y: number; w: number; h: number }>;

function tok(v: string | undefined, d: Design): string {
  if (v == null || v === '') return '';
  return v.replace(/\$([a-zA-Z0-9-]+)/g, (m, name) => {
    const c = d.tokens.colors.find((x) => x.name === name);
    return c ? `${m} (${c.value})` : m;
  });
}
const dimText = (v: string | undefined) =>
  !v || v === 'auto' ? 'hug content' : v === 'fill' ? 'fill available space' : /^\d+(\.\d+)?$/.test(v) ? v + 'px' : v;

function describe(n: UINode, d: Design, depth: number, rects: Rects, isRoot: boolean, parentAbsolute = false): string[] {
  if (n.hidden || n.reference) return [];
  const s = n.style;
  const pad = '  '.repeat(depth);
  const out: string[] = [];
  let head = `${pad}- **${n.name}** — ${TYPE_LABEL[n.type]}`;
  if (n.type === 'icon') head += ` (\`${n.icon}\`)`;
  if (n.text && n.type !== 'icon') head += `: "${n.text}"`;
  if (n.html && /<span|<b|<strong|<em|<i|<code/.test(n.html)) head += ` (rich text: \`${n.html.length > 400 ? n.html.slice(0, 400) + '…' : n.html}\`)`;
  if (n.type === 'input' && n.placeholder) head += ` (placeholder "${n.placeholder}")`;
  if (n.type === 'toggle') head += n.checked ? ' (on)' : ' (off)';
  if (n.type === 'image') head += n.src ? ` (src: ${n.src})` : ' (placeholder image — use a real, relevant photo or illustration)';
  out.push(head);
  const p: string[] = [];
  if (isRoot) {
    const r = rects[n.id];
    p.push(`placed at x ${n.x}, y ${n.y}${r ? `, ~${Math.round(r.w)}×${Math.round(r.h)}px` : ''} on the artboard`);
  }
  if (!isRoot && parentAbsolute) p.push(`placed at x ${n.x}, y ${n.y} inside its parent`);
  if ((n.type === 'frame' || n.type === 'stack') && s.layout === 'absolute') {
    p.push('free layout: children are absolutely positioned at the given x/y (reproduce the composition with proper layout where possible)');
  } else if (n.type === 'frame' || n.type === 'stack') {
    p.push(`flex ${s.direction ?? 'column'}${s.wrap ? ' wrap' : ''}, gap ${s.gap ?? 0}px, align-items ${s.align ?? 'stretch'}, justify ${s.justify ?? 'flex-start'}`);
  }
  if ((s.width && s.width !== 'auto') || (s.height && s.height !== 'auto')) p.push(`width: ${dimText(s.width)}, height: ${dimText(s.height)}`);
  if (s.maxWidth) p.push(`max-width ${dimText(s.maxWidth)}`);
  if (s.minHeight) p.push(`min-height ${dimText(s.minHeight)}`);
  if (s.alignSelf && s.alignSelf !== 'auto') p.push(`align-self ${s.alignSelf}`);
  if (s.padding) p.push(`padding ${s.padding.split(/\s+/).map((x) => (/^\d+$/.test(x) ? x + 'px' : x)).join(' ')}`);
  if (s.background) p.push(`background ${tok(s.background, d)}`);
  if (s.borderWidth && s.borderStyle !== 'none') p.push(`border ${s.borderWidth}px ${s.borderStyle ?? 'solid'} ${tok(s.borderColor, d)}`);
  if (s.radius) p.push(`radius ${s.radius.startsWith('$') ? `${s.radius} (${d.tokens.radii[s.radius.slice(1)]}px)` : s.radius}`);
  if (s.shadow) p.push(`shadow ${s.shadow}`);
  if (s.opacity != null && s.opacity !== 1) p.push(`opacity ${s.opacity}`);
  if (s.backdropBlur) p.push(`backdrop blur ${s.backdropBlur}px`);
  if (s.rotate) p.push(`rotated ${s.rotate}°`);
  if (s.fontFamily || s.fontSize || s.color) {
    const fam = s.fontFamily?.startsWith('$') ? `${s.fontFamily} (${(d.tokens.fonts as Record<string, string>)[s.fontFamily.slice(1)]})` : s.fontFamily;
    const size = s.fontSize?.startsWith('$') ? `${s.fontSize} (${scaleSize(d.tokens, s.fontSize.slice(1))}px)` : s.fontSize ? s.fontSize + 'px' : '';
    const bits = [fam && `font ${fam}`, s.fontWeight && `weight ${s.fontWeight}`, size && `size ${size}`, s.lineHeight && `line-height ${s.lineHeight}`,
      s.letterSpacing && `tracking ${s.letterSpacing}em`, s.color && `color ${tok(s.color, d)}`, s.textAlign && `align ${s.textAlign}`,
      s.textTransform && s.textTransform !== 'none' && s.textTransform, s.fontStyle === 'italic' && 'italic'].filter(Boolean);
    if (bits.length) p.push(bits.join(', '));
  }
  if (s.customCss) p.push(`extra CSS: \`${s.customCss.replace(/\n/g, ' ')}\``);
  if (n.hover) {
    const h = n.hover;
    const hb = [h.background && `background → ${tok(h.background, d)}`, h.color && `color → ${tok(h.color, d)}`, h.borderColor && `border → ${tok(h.borderColor, d)}`,
      h.shadow && `shadow → ${h.shadow}`, h.translateY && `lift ${h.translateY}px`, h.scale && h.scale !== 1 && `scale ${h.scale}`].filter(Boolean);
    if (hb.length) p.push(`on hover: ${hb.join(', ')} (transition ${d.tokens.motion.base}ms ${d.tokens.motion.easing})`);
  }
  for (const a of n.animations) {
    const it = a.iterations === 0 ? 'infinite' : a.iterations === 1 ? 'once' : `${a.iterations}×`;
    p.push(`animation "${a.name}" — ${TRIGGER_LABEL[a.trigger].toLowerCase()}, ${a.duration}ms, delay ${a.delay}ms, ${it}${a.direction !== 'normal' ? ', ' + a.direction : ''}, easing \`${a.easing}\`; keyframes ${describeKeyframes(a.keyframes)}`);
  }
  p.forEach((x) => out.push(`${pad}  - ${x}`));
  n.children.forEach((c) => out.push(...describe(c, d, depth + 1, rects, false, n.style.layout === 'absolute')));
  return out;
}

export function buildCss(d: Design): string {
  const parts: string[] = [];
  parts.push(`/* Fonts */\n${[...new Set([d.tokens.fonts.heading, d.tokens.fonts.body, d.tokens.fonts.mono])].map((f) => `@import url('${googleFontUrl(f)}');`).join('\n')}`);
  if (d.fonts?.length) parts.push('/* Web fonts captured from the original site (check licensing before shipping) */\n' + fontFaceCss(d.fonts, true));
  parts.push('/* Design tokens */\n' + tokensCss(d.tokens));
  parts.push(`/* Artboard ${d.artboard.width}×${d.artboard.height}. Top-level blocks use absolute artboard coordinates — convert to flow/grid layout in production. */\n.artboard {\n  position: relative;\n  width: ${d.artboard.width}px;\n  min-height: ${d.artboard.height}px;\n  background: ${d.artboard.background.replace(/\$([a-zA-Z0-9-]+)/g, 'var(--color-$1)')};\n  color: var(--color-ink);\n  font-family: var(--font-body);\n}`);
  const kf: string[] = [];
  const motion: string[] = [];
  const rec = (n: UINode, isRoot: boolean, parentDir?: 'row' | 'column', parentAbsolute?: boolean) => {
    if (n.hidden || n.reference) return;
    const cls = className(n);
    const m = cssMap(n, { isRoot, parentDir, parentAbsolute });
    const h = hoverDecls(n);
    if (h) m['transition'] = TRANSITION;
    parts.push(`.${cls} {\n${declsToText(m)}\n}`);
    if (h) parts.push(`.${cls}:hover {\n${declsToText(h)}\n}`);
    const base: string[] = [];
    n.animations.forEach((a) => {
      const name = `${slug(a.name)}-${a.id.slice(-4)}`;
      kf.push(cssKeyframes(a, name));
      const decl = `${name} ${a.duration}ms ${a.easing} ${a.delay}ms ${a.iterations === 0 ? 'infinite' : a.iterations} ${a.direction} both`;
      if (a.trigger === 'enter' || a.trigger === 'loop') base.push(decl);
      else if (a.trigger === 'scroll') motion.push(`  .${cls} { opacity: 0; }\n  .${cls}.in-view { animation: ${decl}; }`);
      else if (a.trigger === 'hover') motion.push(`  .${cls}:hover { animation: ${decl.replace(/ (normal|reverse|alternate|alternate-reverse) both$/, ' $1 forwards')}; }`);
      else if (a.trigger === 'press') motion.push(`  .${cls}:active { animation: ${decl.replace(/ both$/, ' forwards')}; }`);
    });
    if (base.length) motion.push(`  .${cls} { animation: ${base.join(',\n    ')}; }`);
    n.children.forEach((c) => rec(c, false, n.style.direction ?? 'column', n.style.layout === 'absolute'));
  };
  d.nodes.forEach((n) => rec(n, true));
  if (kf.length) parts.push('/* Keyframes */\n' + kf.join('\n\n'));
  if (motion.length) parts.push(`/* Motion — only for users who haven't asked for reduced motion */\n@media (prefers-reduced-motion: no-preference) {\n${motion.join('\n')}\n}`);
  return parts.join('\n\n') + '\n';
}

export function buildPrompt(d: Design, findings: Finding[], rects: Rects = {}): string {
  const m = d.meta;
  const fw = FRAMEWORKS.find((f) => f.id === m.framework) ?? FRAMEWORKS[0];
  const al = ANIM_LIBS.find((a) => a.id === m.animLib) ?? ANIM_LIBS[0];
  const t = d.tokens;
  const L: string[] = [];
  L.push(`# Build "${d.name}" exactly as specified`);
  L.push('');
  L.push(`You are a senior front-end engineer with a designer's eye. Implement the UI below **pixel-faithfully**. It was designed deliberately in a visual editor, so every value matters. It must look hand-crafted by a human designer, not like a generic AI-generated template. If something is ambiguous, pick the option that is most consistent with the tokens and the rest of the design. Do not invent new visual ideas.`);
  L.push('');
  L.push('## Stack');
  L.push(fw.instructions);
  L.push('');
  L.push(`**Motion:** ${al.instructions}`);
  L.push('');
  if (m.intent || m.audience || m.personality) {
    L.push('## Design intent');
    if (m.intent) L.push(`- **What it is:** ${m.intent}`);
    if (m.audience) L.push(`- **Who it's for:** ${m.audience}`);
    if (m.personality) L.push(`- **Personality:** ${m.personality}`);
    L.push('');
  }
  L.push('## Design tokens');
  L.push('Use these as the single source of truth. In the tree below, `$name` means the token of that name (colors → `--color-name`, `$heading`/`$body`/`$mono` → fonts, `$xs`…`$6xl` → type scale, radius `$sm/$md/$lg/$full`, shadow `$sm/$md/$lg`).');
  L.push('');
  L.push('**Colors**');
  t.colors.forEach((c) => L.push(`- \`${c.name}\`: ${c.value}`));
  L.push('');
  L.push(`**Fonts** (Google Fonts): heading **${t.fonts.heading}**, body **${t.fonts.body}**, mono **${t.fonts.mono}**.`);
  if (d.fonts?.length) {
    L.push('These are the site\'s own web fonts (not Google Fonts). Load them with @font-face from these URLs, or self-host them if licensed:');
    [...new Map(d.fonts.map((f) => [f.url, f])).values()].slice(0, 20).forEach((f) => L.push(`- ${f.family} ${f.weight ?? ''} ${f.style ?? ''}: ${f.url}`));
  } else [...new Set([t.fonts.heading, t.fonts.body, t.fonts.mono])].forEach((f) => L.push(`- ${googleFontUrl(f)}`));
  L.push('');
  L.push(`**Type scale:** base ${t.typeBase}px, ratio ${t.typeRatio} → ${['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl'].map((s) => `${s} ${scaleSize(t, s)}px`).join(', ')}.`);
  L.push(`**Spacing:** ${t.spaceUnit}px base grid. All spacing should be multiples of it.`);
  L.push(`**Radii:** ${Object.entries(t.radii).map(([k, v]) => `${k} ${v}px`).join(', ')}.`);
  L.push(`**Shadows:** ${Object.entries(t.shadows).map(([k, v]) => `${k} \`${v}\``).join('; ')}.`);
  L.push(`**Motion:** fast ${t.motion.fast}ms, base ${t.motion.base}ms, slow ${t.motion.slow}ms, default easing \`${t.motion.easing}\`.`);
  L.push('');
  L.push('## Layout & components');
  L.push(`Artboard: **${d.artboard.width}×${d.artboard.height}px**, background ${tok(d.artboard.background, d)}, default text color \`$ink\`, default font \`$body\`.`);
  L.push('Top-level blocks have absolute artboard coordinates. Treat those coordinates as the visual intent and rebuild them with proper flow/grid layout (containers, max-widths, gaps) that reproduces the same composition at this size. Only use absolute positioning where elements genuinely overlap or are rotated/floating on purpose. Nested items are real flexbox layouts, so implement them exactly.');
  L.push('');
  const roots = [...d.nodes].sort((a, b) => a.y - b.y || a.x - b.x);
  roots.forEach((r) => L.push(...describe(r, d, 0, rects, true)));
  L.push('');
  const anims: string[] = [];
  walk(d.nodes, (n) => !n.hidden && n.animations.forEach((a) => anims.push(`- **${n.name}** → "${a.name}" (${a.trigger}) ${a.delay}ms + ${a.duration}ms`)));
  if (anims.length) {
    L.push('## Motion timeline');
    L.push('Entrance order and timing, all relative to page load (scroll ones relative to entering the viewport):');
    L.push(...anims);
    L.push('');
  }
  L.push('## Responsive behaviour');
  L.push(m.responsive || `Designed at ${d.artboard.width}px. Make it adapt sensibly to other widths without changing the visual language.`);
  L.push('');
  if (m.notes) {
    L.push('## Additional notes from the designer');
    L.push(m.notes);
    L.push('');
  }
  if (m.includeRules) {
    L.push('## Hard rules (this must not look AI-generated)');
    ANTI_AI_RULES.forEach((r, i) => L.push(`${i + 1}. ${r}`));
    L.push('');
  }
  if (m.includeCheck && findings.length) {
    L.push('## Known issues to fix while building');
    L.push('An automated design review flagged these. Fix them in the smallest way that keeps the design intent:');
    findings.forEach((f) => L.push(`- [${f.level}] ${f.title}: ${f.detail}`));
    L.push('');
  }
  if (m.includeCss) {
    L.push('## Reference CSS (exact values)');
    L.push('Generated from the editor. Use it as the reference for exact values. Translate it into the target stack instead of pasting it wholesale.');
    L.push('```css');
    L.push(buildCss(d).trim());
    L.push('```');
    L.push('');
  }
  if (m.includeJson) {
    L.push('## Design source (JSON)');
    L.push('Machine-readable source of everything above. If the prose and the JSON disagree, the JSON wins.');
    L.push('```json');
    L.push(JSON.stringify({ name: d.name, artboard: d.artboard, tokens: d.tokens, fonts: d.fonts?.map((f) => ({ ...f, src: f.url })), nodes: d.nodes.filter((n) => !n.reference) }));
    L.push('```');
    L.push('');
  }
  L.push('## Definition of done');
  L.push('- Side-by-side with the spec at the artboard width, spacing, type sizes, colors, radii and shadows match.');
  L.push('- Every listed animation plays with the specified trigger, timing and easing, and nothing else animates.');
  L.push('- Hover, focus-visible, active and disabled states exist for every interactive element.');
  L.push('- No console errors, no layout shift on font load (use `font-display: swap` and matching fallbacks).');
  L.push('- Then show me the file tree and explain any place you had to deviate from the spec and why.');
  return L.join('\n');
}
