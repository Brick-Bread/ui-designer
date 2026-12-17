import { useStore } from '../store';
import { FONTS } from '../fonts';
import { SCALE_STEPS, scaleSize } from '../render';
import { walk } from '../tree';
import { Icon, Num, Row, Section, Sel, Txt, previewPaint } from './controls';
import { CurveEditor } from './AnimatePanel';
import type { Design } from '../types';
import type { Draft } from 'immer';

const RATIOS = [
  { value: '1.067', label: '1.067 Minor second' }, { value: '1.125', label: '1.125 Major second' },
  { value: '1.2', label: '1.2 Minor third' }, { value: '1.25', label: '1.25 Major third' },
  { value: '1.333', label: '1.333 Perfect fourth' }, { value: '1.414', label: '1.414 Augmented fourth' },
  { value: '1.5', label: '1.5 Perfect fifth' }, { value: '1.618', label: '1.618 Golden ratio' },
];

function renameColorRefs(d: Draft<Design>, from: string, to: string) {
  const re = new RegExp(`\\$${from.replace(/[-]/g, '\\-')}(?![a-zA-Z0-9-])`, 'g');
  const fix = (o: Record<string, unknown> | undefined) => {
    if (!o) return;
    for (const k of Object.keys(o)) if (typeof o[k] === 'string') o[k] = (o[k] as string).replace(re, '$' + to);
  };
  walk(d.nodes as never, (n) => { fix(n.style as never); fix(n.hover as never); });
  fix(d.artboard as never);
  fix(d.tokens.shadows as never);
}

export function TokensPanel() {
  const t = useStore((s) => s.design.tokens);
  const update = useStore((s) => s.update);
  const fontList = FONTS.map((f) => f.name);

  return (
    <>
      <Section title="Colors" right={
        <button className="btn xs" onClick={() => update((d) => {
          let i = 1; while (d.tokens.colors.some((c) => c.name === 'color-' + i)) i++;
          d.tokens.colors.push({ name: 'color-' + i, value: '#8A8172' });
        }, { record: true })}>+ Add</button>
      }>
        {t.colors.map((c, i) => (
          <div className="tok-color" key={i}>
            <label className="swatch" style={{ background: c.value }}>
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(c.value) ? c.value : '#888888'} onChange={(e) => update((d) => { d.tokens.colors[i].value = e.target.value; })} />
            </label>
            <Txt value={c.name} onCommit={(v) => {
              const name = v.trim().replace(/[^a-zA-Z0-9-]/g, '-');
              if (!name || t.colors.some((x, j) => j !== i && x.name === name)) return;
              update((d) => { renameColorRefs(d, c.name, name); d.tokens.colors[i].name = name; }, { record: true });
            }} />
            <Txt value={c.value} mono onChange={(v) => update((d) => { d.tokens.colors[i].value = v; })} />
            <button className="lbtn" title="Delete token" onClick={() => update((d) => { d.tokens.colors.splice(i, 1); }, { record: true })}><Icon d="M6 6l12 12M18 6L6 18" size={11} /></button>
          </div>
        ))}
        <p className="tip">Rename a token and every reference to it updates too. Keep a tinted near-black for <code>ink</code>, never pure #000.</p>
      </Section>

      <Section title="Typography">
        {(['heading', 'body', 'mono'] as const).map((k) => (
          <Row key={k} label={k[0].toUpperCase() + k.slice(1)}>
            <Txt value={t.fonts[k]} list={fontList} onChange={(v) => update((d) => { d.tokens.fonts[k] = v; })} />
          </Row>
        ))}
        <Row label="Base / ratio">
          <Num value={t.typeBase} min={10} max={24} suffix="px" onChange={(v) => v && update((d) => { d.tokens.typeBase = v; })} />
          <Sel value={String(t.typeRatio)} onChange={(v) => update((d) => { d.tokens.typeRatio = +v; })} options={RATIOS.some((r) => r.value === String(t.typeRatio)) ? RATIOS : [...RATIOS, { value: String(t.typeRatio), label: String(t.typeRatio) }]} />
        </Row>
        <div className="scale-preview">
          {[...SCALE_STEPS].reverse().map((s) => (
            <div key={s} className="scale-row">
              <span className="mono dim">{s}</span>
              <span className="mono dim">{scaleSize(t, s)}</span>
              <span className="scale-sample" style={{ fontFamily: `"${['xs', 'sm', 'base'].includes(s) ? t.fonts.body : t.fonts.heading}"`, fontSize: Math.min(scaleSize(t, s), 40) }}>Ag</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Spacing & radius">
        <Row label="Grid unit"><Num value={t.spaceUnit} min={1} max={16} suffix="px" onChange={(v) => v && update((d) => { d.tokens.spaceUnit = v; })} /></Row>
        {Object.keys(t.radii).map((k) => (
          <Row key={k} label={'Radius ' + k}>
            <Num value={t.radii[k]} min={0} suffix="px" onChange={(v) => update((d) => { d.tokens.radii[k] = v ?? 0; })} />
            <span className="radius-demo" style={{ borderRadius: Math.min(t.radii[k], 14) }} />
          </Row>
        ))}
      </Section>

      <Section title="Shadows">
        {Object.keys(t.shadows).map((k) => (
          <div key={k} className="shadow-tok">
            <div className="shadow-demo" style={{ boxShadow: previewPaint(t.shadows[k]) }}>{k}</div>
            <Txt value={t.shadows[k]} mono onChange={(v) => update((d) => { d.tokens.shadows[k] = v; })} />
          </div>
        ))}
      </Section>

      <Section title="Motion">
        <Row label="Fast / base / slow">
          <Num value={t.motion.fast} min={0} step={10} onChange={(v) => update((d) => { d.tokens.motion.fast = v ?? 0; })} />
          <Num value={t.motion.base} min={0} step={10} onChange={(v) => update((d) => { d.tokens.motion.base = v ?? 0; })} />
          <Num value={t.motion.slow} min={0} step={10} onChange={(v) => update((d) => { d.tokens.motion.slow = v ?? 0; })} />
        </Row>
        <Row label="Easing"><Txt value={t.motion.easing} mono onChange={(v) => update((d) => { d.tokens.motion.easing = v; })} /></Row>
        <CurveEditor value={t.motion.easing} onChange={(v) => update((d) => { d.tokens.motion.easing = v; })} />
        <p className="tip">Used for hover transitions. Per-element animations have their own easing.</p>
      </Section>
    </>
  );
}
