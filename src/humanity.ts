import type { Design, UINode } from './types';
import { TEXT_TYPES } from './types';
import { walk } from './tree';
import { colorsIn, contrast, hsl, parseColor, tokenColor } from './color';
import { fontDef } from './fonts';
import { scaleSize } from './render';

export type Level = 'error' | 'warn' | 'info';
export interface Finding { level: Level; title: string; detail: string; nodeId?: string }

const CLICHES = [
  'unlock', 'seamless', 'seamlessly', 'revolutionize', 'revolutionise', 'supercharge', 'elevate', 'leverage', 'empower',
  'next-level', 'cutting-edge', 'game-changer', 'game changer', 'harness', 'effortless', 'effortlessly', 'all-in-one',
  'transform your', 'ai-powered', 'unleash', 'reimagine', 'skyrocket', 'world-class', 'state-of-the-art', 'in today\'s',
  'take your', 'to the next level', 'streamline', 'robust', 'delve', 'tapestry', 'journey', 'magic', 'magical',
];
const EMOJI = /\p{Extended_Pictographic}/u;

export function sizePx(v: string | undefined, d: Design) {
  if (!v) return d.tokens.typeBase;
  if (v.startsWith('$')) return scaleSize(d.tokens, v.slice(1));
  const n = parseFloat(v);
  return isNaN(n) ? d.tokens.typeBase : n;
}

export function radiusPx(v: string | undefined, d: Design): number | null {
  if (!v) return 0;
  if (v.startsWith('$')) return d.tokens.radii[v.slice(1)] ?? null;
  const n = parseFloat(v);
  return isNaN(n) || /\s/.test(v.trim()) ? null : n;
}

export function runCheck(d: Design): { score: number; findings: Finding[] } {
  const f: Finding[] = [];
  const t = d.tokens;
  const add = (level: Level, title: string, detail: string, nodeId?: string) => f.push({ level, title, detail, nodeId });

  // ── Typography
  const hf = fontDef(t.fonts.heading), bf = fontDef(t.fonts.body);
  if (hf?.overused && bf?.overused) add('warn', `Default-feeling fonts (${t.fonts.heading} / ${t.fonts.body})`, 'This pairing is what nearly every generated UI ships with. Pick a heading face with character (a serif, a grotesk with quirks) or a less common body face.');
  else if (hf?.overused) add('info', `${t.fonts.heading} for headings`, 'Overused as a heading face. A display serif or a characterful grotesk reads as more deliberate.');
  if (t.typeRatio < 1.15) add('info', 'Flat type hierarchy', `Scale ratio ${t.typeRatio} makes headings barely bigger than body. Try 1.2–1.333 for product UI, 1.333–1.5 for marketing.`);

  // ── Per node
  const texts: UINode[] = [];
  let shadowed = 0, framed = 0, glass = 0, gradients = 0, loops = 0;
  const radii: number[] = [];
  const offScale: string[] = [];
  const half = t.spaceUnit >= 4 ? t.spaceUnit / 2 : t.spaceUnit; // half-steps are fine
  const quietButtons: UINode[] = [];
  const enterDelays: number[] = [];

  walk(d.nodes, (n, parents) => {
    const s = n.style;
    if (n.hidden || n.reference || parents.some((p) => p.hidden)) return;
    const txt = n.text ?? '';
    if (TEXT_TYPES.includes(n.type)) texts.push(n);

    if (txt && EMOJI.test(txt)) add('warn', `Emoji in "${n.name}"`, 'Emoji used as decoration or icons is a strong AI tell. Use a proper line icon or remove it.', n.id);
    const low = txt.toLowerCase();
    const hits = CLICHES.filter((w) => new RegExp(`(^|[^a-z])${w.replace(/[-']/g, '.')}([^a-z]|$)`).test(low));
    if (hits.length) add('warn', `Generic copy in "${n.name}"`, `Contains: ${hits.map((h) => `“${h}”`).join(', ')}. Say what the product literally does, with a number or a noun.`, n.id);
    if (/lorem ipsum/i.test(txt)) add('warn', `Placeholder text in "${n.name}"`, 'Real copy changes layout decisions. Write the actual sentence.', n.id);
    if (s.textTransform === 'uppercase' && txt.length > 48) add('info', `Long uppercase text in "${n.name}"`, 'Uppercase works for short labels; long uppercase runs read as shouting.', n.id);

    const bg = s.background ?? '';
    if (/gradient/.test(bg)) {
      gradients++;
      const purple = colorsIn(bg, t).some((c) => { const [h, sat] = hsl(c); return h >= 230 && h <= 295 && sat > 0.35; });
      if (purple) add('warn', `Purple/indigo gradient on "${n.name}"`, 'Blue-violet gradients are the single most recognisable AI-generated look. Use a flat brand colour or a subtle tonal gradient.', n.id);
    }
    if (/background-clip\s*:\s*text/.test(s.customCss ?? '')) add('warn', `Gradient text on "${n.name}"`, 'Gradient-filled headline text is a cliché. Let type weight and size do the work.', n.id);
    if (n.type === 'frame') {
      framed++;
      if (s.shadow && s.shadow !== 'none' && s.shadow !== '$none') shadowed++;
    }
    if (s.backdropBlur) glass++;
    if (['frame', 'button', 'input'].includes(n.type)) { const r = radiusPx(s.radius, d); if (r != null) radii.push(r); }
    if (s.gap && t.spaceUnit > 1 && s.gap % half !== 0) offScale.push(`${n.name} gap ${s.gap}`);
    if (s.padding) s.padding.split(/\s+/).forEach((p) => { const v = parseFloat(p); if (!isNaN(v) && v % half !== 0) offScale.push(`${n.name} padding ${p}`); });

    if (n.type === 'button' && !n.hover && !n.animations.some((a) => a.trigger === 'hover' || a.trigger === 'press')) quietButtons.push(n);

    for (const a of n.animations) {
      if (a.trigger === 'hover' && a.duration > 400) add('warn', `Slow hover on "${n.name}"`, `${a.duration}ms feels laggy. Hover feedback should land in 120–250ms.`, n.id);
      if (a.trigger === 'enter' && a.duration > 1200) add('info', `Long entrance on "${n.name}"`, `${a.duration}ms makes people wait. 400–800ms is usually enough.`, n.id);
      if (a.trigger === 'loop') loops++;
      if (a.trigger === 'enter') enterDelays.push(a.delay);
      if (a.easing.trim() === 'linear' && a.keyframes.some((k) => k.x || k.y || (k.scale != null && k.scale !== 1))) add('info', `Linear motion on "${n.name}"`, 'Linear easing on movement looks mechanical. Use an ease-out for entrances.', n.id);
    }

    // Large headings with default tracking
    if (n.type === 'heading' && sizePx(s.fontSize, d) >= 40 && !(s.letterSpacing && s.letterSpacing < 0)) add('info', `Loose tracking on "${n.name}"`, 'Large display type usually wants -0.01 to -0.035em letter-spacing.', n.id);

    // Contrast
    if (TEXT_TYPES.includes(n.type) || n.type === 'input') {
      const chain = [...parents, n];
      const fgRaw = [...chain].reverse().find((p) => p.style.color)?.style.color ?? '$ink';
      const fg = parseColor(tokenColor(fgRaw, t));
      let bgc = null as ReturnType<typeof parseColor>;
      for (const p of [...chain].reverse()) {
        const raw = p.style.background;
        if (!raw || raw === 'transparent') continue;
        const c = parseColor(tokenColor(raw, t));
        if (c && c[3] >= 0.95) { bgc = c; break; }
        if (/gradient/.test(raw)) { bgc = colorsIn(raw, t)[0] ?? null; break; }
      }
      if (!bgc && ![...chain].some((p) => /gradient|url\(/.test(p.style.background ?? ''))) bgc = parseColor(tokenColor(d.artboard.background, t));
      if (fg && bgc && fg[3] >= 0.95 && txt) {
        const ratio = contrast(fg, bgc);
        const large = sizePx(s.fontSize, d) >= 24 || (sizePx(s.fontSize, d) >= 18.66 && (s.fontWeight ?? 400) >= 700);
        const need = large ? 3 : 4.5;
        if (ratio < need) add(ratio < need - 1.2 ? 'error' : 'warn', `Low contrast on "${n.name}"`, `Contrast ${ratio.toFixed(2)}:1 (needs ${need}:1 for WCAG AA).`, n.id);
      }
    }
  });

  if (framed >= 4 && shadowed / framed > 0.7) add('warn', 'Shadows on almost every card', `${shadowed} of ${framed} frames have shadows. Use borders or tonal surfaces for most, and save elevation for what actually floats.`);
  if (glass >= 2) add('info', 'Glassmorphism', `${glass} elements use backdrop blur. Frosted glass everywhere is a dated AI-template look.`);
  if (gradients > 2) add('info', 'Many gradients', `${gradients} gradient backgrounds. Flat colour usually looks more intentional.`);
  if (radii.length >= 4 && new Set(radii).size === 1 && radii[0] >= 12) add('info', 'Same large radius everywhere', `Everything is ${radii[0]}px round. Vary radius by element size (small controls tighter, containers looser) or go sharper.`);
  const centered = texts.filter((n) => n.style.textAlign === 'center').length;
  if (texts.length >= 4 && centered / texts.length > 0.6) add('info', 'Everything is centred', 'Centre-aligned everything is the template default. Left-aligned text with an asymmetric layout reads as designed.');
  if (offScale.length) add('info', `${offScale.length} spacing value${offScale.length > 1 ? 's' : ''} off the ${t.spaceUnit}px grid`, `Not a multiple of ${half}px: ` + offScale.slice(0, 6).join(', ') + (offScale.length > 6 ? '…' : ''));
  if (quietButtons.length) add('info', `${quietButtons.length} button${quietButtons.length > 1 ? 's' : ''} without hover or press feedback`, quietButtons.slice(0, 5).map((b) => `"${b.name}"`).join(', ') + '. Real UIs respond to the pointer.');
  if (loops > 3) add('warn', 'Too many looping animations', `${loops} ambient loops compete for attention. Keep at most one or two.`);
  if (enterDelays.length >= 3 && new Set(enterDelays).size === 1) add('info', 'Entrances fire all at once', 'Stagger entrance delays by 60–120ms so the eye gets an order to read in.');
  const ink = parseColor(tokenColor('$ink', t)); const bgc = parseColor(tokenColor('$bg', t));
  if (ink && bgc && ink[0] + ink[1] + ink[2] === 0 && bgc[0] + bgc[1] + bgc[2] === 765) add('info', 'Pure black on pure white', 'Tint both slightly (e.g. #1B1A17 on #FAF9F6). It is softer and looks considered.');
  if (t.colors.length > 10) add('info', 'Large palette', `${t.colors.length} colour tokens. Most good UIs run on 5–8.`);

  const pen = { error: 12, warn: 7, info: 2 };
  const score = Math.max(0, Math.min(100, 100 - f.reduce((s, x) => s + pen[x.level], 0)));
  const order = { error: 0, warn: 1, info: 2 };
  f.sort((a, b) => order[a.level] - order[b.level]);
  return { score, findings: f };
}
