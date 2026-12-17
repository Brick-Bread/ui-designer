import type { Anim, Keyframe, Trigger } from './types';
import { uid } from './tree';

type Prop = 'opacity' | 'x' | 'y' | 'scale' | 'rotate' | 'blur';
export const KF_PROPS: Prop[] = ['opacity', 'x', 'y', 'scale', 'rotate', 'blur'];
const DEFAULTS: Record<Prop, number> = { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0, blur: 0 };

/** Fill in missing props by interpolating between keyframes that define them. */
export function normalizeKeyframes(kfs: Keyframe[]): Required<Keyframe>[] {
  const sorted = [...kfs].sort((a, b) => a.offset - b.offset);
  return sorted.map((kf) => {
    const out = { offset: kf.offset } as Required<Keyframe>;
    for (const p of KF_PROPS) {
      if (kf[p] != null) { out[p] = kf[p]!; continue; }
      const prev = [...sorted].reverse().find((k) => k.offset < kf.offset && k[p] != null);
      const next = sorted.find((k) => k.offset > kf.offset && k[p] != null);
      if (prev && next) {
        const t = (kf.offset - prev.offset) / (next.offset - prev.offset || 1);
        out[p] = prev[p]! + (next[p]! - prev[p]!) * t;
      } else out[p] = (prev ?? next)?.[p] ?? DEFAULTS[p];
    }
    return out;
  });
}

const used = (kfs: Keyframe[]) => KF_PROPS.filter((p) => kfs.some((k) => k[p] != null));

function frameDecls(k: Required<Keyframe>, props: Prop[]) {
  const d: Record<string, string> = {};
  if (props.includes('opacity')) d.opacity = String(+k.opacity.toFixed(3));
  const t: string[] = [];
  if (props.includes('x') || props.includes('y')) t.push(`translate(${+k.x.toFixed(2)}px, ${+k.y.toFixed(2)}px)`);
  if (props.includes('scale')) t.push(`scale(${+k.scale.toFixed(3)})`);
  if (props.includes('rotate')) t.push(`rotate(${+k.rotate.toFixed(2)}deg)`);
  if (t.length) d.transform = t.join(' ');
  if (props.includes('blur')) d.filter = `blur(${+k.blur.toFixed(2)}px)`;
  return d;
}

export function webKeyframes(kfs: Keyframe[]): globalThis.Keyframe[] {
  const props = used(kfs);
  return normalizeKeyframes(kfs).map((k) => ({ offset: k.offset / 100, ...frameDecls(k, props) }));
}

export function timing(a: Anim): KeyframeAnimationOptions {
  return {
    duration: Math.max(1, a.duration),
    delay: a.delay,
    easing: a.easing || 'ease',
    iterations: a.iterations === 0 ? Infinity : a.iterations,
    direction: a.direction,
    fill: 'both',
  };
}

/** Safe wrapper — invalid easing strings throw in WAAPI. */
export function runAnim(el: Element, a: Anim, overrides: Partial<KeyframeAnimationOptions> = {}): Animation | null {
  try {
    return el.animate(webKeyframes(a.keyframes), { ...timing(a), ...overrides });
  } catch {
    try { return el.animate(webKeyframes(a.keyframes), { ...timing(a), easing: 'ease', ...overrides }); } catch { return null; }
  }
}

export function cssKeyframes(a: Anim, name: string) {
  const props = used(a.keyframes);
  const body = normalizeKeyframes(a.keyframes)
    .map((k) => `  ${+k.offset.toFixed(2)}% { ${Object.entries(frameDecls(k, props)).map(([p, v]) => `${p}: ${v};`).join(' ')} }`)
    .join('\n');
  return `@keyframes ${name} {\n${body}\n}`;
}

export function describeKeyframes(kfs: Keyframe[]) {
  return [...kfs].sort((a, b) => a.offset - b.offset).map((k) => {
    const parts: string[] = [];
    if (k.opacity != null) parts.push(`opacity ${k.opacity}`);
    if (k.x != null) parts.push(`translateX ${k.x}px`);
    if (k.y != null) parts.push(`translateY ${k.y}px`);
    if (k.scale != null) parts.push(`scale ${k.scale}`);
    if (k.rotate != null) parts.push(`rotate ${k.rotate}deg`);
    if (k.blur != null) parts.push(`blur ${k.blur}px`);
    return `${k.offset}%: ${parts.join(', ') || '(rest state)'}`;
  }).join(' → ');
}

export const animTotal = (a: Anim) => a.delay + a.duration * (a.iterations === 0 ? 1 : a.iterations);

export const TRIGGER_LABEL: Record<Trigger, string> = {
  enter: 'On enter (page load)',
  scroll: 'On scroll into view',
  hover: 'While hovered',
  press: 'While pressed',
  loop: 'Looping (ambient)',
};

export const EASINGS: { name: string; value: string }[] = [
  { name: 'Ease out expo', value: 'cubic-bezier(0.16, 1, 0.3, 1)' },
  { name: 'Ease out quart', value: 'cubic-bezier(0.25, 1, 0.5, 1)' },
  { name: 'Standard', value: 'cubic-bezier(0.2, 0, 0, 1)' },
  { name: 'Ease in-out', value: 'cubic-bezier(0.65, 0, 0.35, 1)' },
  { name: 'Ease in', value: 'cubic-bezier(0.5, 0, 0.75, 0)' },
  { name: 'Overshoot', value: 'cubic-bezier(0.34, 1.56, 0.64, 1)' },
  { name: 'Anticipate', value: 'cubic-bezier(0.68, -0.6, 0.32, 1.6)' },
  { name: 'Linear', value: 'linear' },
];

export function parseBezier(e: string): [number, number, number, number] | null {
  const m = e.match(/cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/);
  if (m) return [+m[1], +m[2], +m[3], +m[4]];
  const named: Record<string, [number, number, number, number]> = {
    linear: [0, 0, 1, 1], ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1],
    'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1],
  };
  return named[e.trim()] ?? null;
}

export function parseLinear(e: string): number[] | null {
  const m = e.match(/^linear\((.+)\)$/s);
  if (!m) return null;
  return m[1].split(',').map((s) => parseFloat(s)).filter((n) => !isNaN(n));
}

/** Damped spring → CSS linear() easing + natural duration. */
export function springEasing(stiffness: number, damping: number, mass: number) {
  const dt = 1 / 240;
  let x = 0, v = 0, t = 0;
  const pts: number[] = [0];
  while (t < 5) {
    const f = -stiffness * (x - 1) - damping * v;
    v += (f / mass) * dt;
    x += v * dt;
    t += dt;
    pts.push(x);
    if (Math.abs(x - 1) < 0.001 && Math.abs(v) < 0.01) break;
  }
  const N = 48;
  const samples: number[] = [];
  for (let i = 0; i <= N; i++) samples.push(pts[Math.round((i / N) * (pts.length - 1))]);
  samples[N] = 1;
  return {
    easing: `linear(${samples.map((n) => +n.toFixed(4)).join(', ')})`,
    duration: Math.round(t * 1000),
  };
}

export const mkAnim = (name: string, trigger: Trigger, keyframes: Keyframe[], duration: number, easing: string, extra: Partial<Anim> = {}): Anim => ({
  id: uid('a'), name, trigger, keyframes, duration, delay: 0, easing, iterations: 1, direction: 'normal', ...extra,
});

const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
export const ANIM_PRESETS: { name: string; make: () => Anim }[] = [
  { name: 'Fade up', make: () => mkAnim('Fade up', 'enter', [{ offset: 0, opacity: 0, y: 16 }, { offset: 100, opacity: 1, y: 0 }], 700, OUT) },
  { name: 'Fade in', make: () => mkAnim('Fade in', 'enter', [{ offset: 0, opacity: 0 }, { offset: 100, opacity: 1 }], 500, 'cubic-bezier(0.2, 0, 0, 1)') },
  { name: 'Blur in', make: () => mkAnim('Blur in', 'enter', [{ offset: 0, opacity: 0, blur: 8, y: 6 }, { offset: 100, opacity: 1, blur: 0, y: 0 }], 800, OUT) },
  { name: 'Scale in', make: () => mkAnim('Scale in', 'enter', [{ offset: 0, opacity: 0, scale: 0.96 }, { offset: 100, opacity: 1, scale: 1 }], 500, OUT) },
  { name: 'Slide from left', make: () => mkAnim('Slide from left', 'enter', [{ offset: 0, opacity: 0, x: -24 }, { offset: 100, opacity: 1, x: 0 }], 700, OUT) },
  { name: 'Pop', make: () => mkAnim('Pop', 'enter', [{ offset: 0, opacity: 0, scale: 0.85 }, { offset: 100, opacity: 1, scale: 1 }], 450, 'cubic-bezier(0.34, 1.56, 0.64, 1)') },
  { name: 'Reveal on scroll', make: () => mkAnim('Reveal on scroll', 'scroll', [{ offset: 0, opacity: 0, y: 24 }, { offset: 100, opacity: 1, y: 0 }], 800, OUT) },
  { name: 'Hover lift', make: () => mkAnim('Hover lift', 'hover', [{ offset: 0, y: 0 }, { offset: 100, y: -3 }], 220, OUT) },
  { name: 'Hover nudge →', make: () => mkAnim('Hover nudge', 'hover', [{ offset: 0, x: 0 }, { offset: 100, x: 4 }], 200, OUT) },
  { name: 'Press squish', make: () => mkAnim('Press squish', 'press', [{ offset: 0, scale: 1 }, { offset: 100, scale: 0.96 }], 120, 'cubic-bezier(0.2, 0, 0, 1)') },
  { name: 'Float (loop)', make: () => mkAnim('Float', 'loop', [{ offset: 0, y: 0 }, { offset: 100, y: -6 }], 2400, 'cubic-bezier(0.65, 0, 0.35, 1)', { iterations: 0, direction: 'alternate' }) },
  { name: 'Breathe (loop)', make: () => mkAnim('Breathe', 'loop', [{ offset: 0, opacity: 0.55, scale: 1 }, { offset: 100, opacity: 1, scale: 1.04 }], 1600, 'cubic-bezier(0.65, 0, 0.35, 1)', { iterations: 0, direction: 'alternate' }) },
  { name: 'Typing dot (loop)', make: () => mkAnim('Typing dot', 'loop', [{ offset: 0, y: 0, opacity: 0.4 }, { offset: 30, y: -4, opacity: 1 }, { offset: 60, y: 0, opacity: 0.4 }, { offset: 100, y: 0, opacity: 0.4 }], 1200, 'ease-in-out', { iterations: 0 }) },
  { name: 'Wiggle', make: () => mkAnim('Wiggle', 'enter', [{ offset: 0, rotate: 0 }, { offset: 25, rotate: -4 }, { offset: 50, rotate: 3 }, { offset: 75, rotate: -1.5 }, { offset: 100, rotate: 0 }], 600, 'ease-in-out') },
];
