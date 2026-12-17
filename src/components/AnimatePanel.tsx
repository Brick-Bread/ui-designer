import { useRef, useState } from 'react';
import { useStore } from '../store';
import type { Anim, Keyframe, Trigger } from '../types';
import { findNode, walk } from '../tree';
import { ANIM_PRESETS, EASINGS, KF_PROPS, TRIGGER_LABEL, mkAnim, parseBezier, parseLinear, springEasing } from '../animation';
import { Icon, Num, Row, Section, Sel, Txt } from './controls';

export function AnimatePanel() {
  const node = useStore((s) => (s.selectedId ? findNode(s.design.nodes, s.selectedId) : null));
  const selectedAnimId = useStore((s) => s.selectedAnimId);
  const set = useStore((s) => s.set);
  const update = useStore((s) => s.update);

  if (!node) return <AllAnimations />;

  const anim = node.animations.find((a) => a.id === selectedAnimId) ?? node.animations[0] ?? null;
  const add = (v: string) => {
    if (!v) return;
    const a = v === '__blank' ? mkAnim('Custom', 'enter', [{ offset: 0, opacity: 0 }, { offset: 100, opacity: 1 }], 500, 'cubic-bezier(0.2, 0, 0, 1)') : ANIM_PRESETS[+v].make();
    update((d) => { findNode(d.nodes, node.id)?.animations.push(a); }, { record: true });
    set({ selectedAnimId: a.id });
  };

  return (
    <>
      <div className="insp-head">
        <span className="insp-name static">{node.name}</span>
        <span className="insp-type">motion</span>
      </div>
      <Section title="Animations" right={
        <select className="sel add" value="" onChange={(e) => add(e.target.value)}>
          <option value="">+ Add…</option>
          {ANIM_PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
          <option value="__blank">Blank animation</option>
        </select>
      }>
        {!node.animations.length && <p className="tip">No animations yet. Add a preset, then tune it. Good motion is quick (150–700ms), eases out, and has a reason to exist.</p>}
        <div className="anim-list">
          {node.animations.map((a) => (
            <div key={a.id} className={'anim-item' + (a.id === anim?.id ? ' on' : '')} onClick={() => set({ selectedAnimId: a.id })}>
              <span className={'trig t-' + a.trigger}>{a.trigger}</span>
              <span className="grow">{a.name}</span>
              <span className="dim mono">{a.delay ? a.delay + '+' : ''}{a.duration}ms</span>
              <button className="lbtn" title="Delete" onClick={(e) => {
                e.stopPropagation();
                update((d) => { const n = findNode(d.nodes, node.id); if (n) n.animations = n.animations.filter((x) => x.id !== a.id); }, { record: true });
              }}><Icon d="M6 6l12 12M18 6L6 18" size={12} /></button>
            </div>
          ))}
        </div>
      </Section>
      {anim && <AnimEditor key={anim.id} nodeId={node.id} anim={anim} />}
    </>
  );
}

function AllAnimations() {
  const nodes = useStore((s) => s.design.nodes);
  const set = useStore((s) => s.set);
  const rows: { nodeId: string; nodeName: string; a: Anim }[] = [];
  walk(nodes, (n) => n.animations.forEach((a) => rows.push({ nodeId: n.id, nodeName: n.name, a })));
  return (
    <div className="empty-hint">
      <p>Select an element to add or edit its animations.</p>
      {rows.length > 0 && (
        <div className="anim-list">
          {rows.map((r) => (
            <div key={r.a.id} className="anim-item" onClick={() => set({ selectedId: r.nodeId, selectedAnimId: r.a.id })}>
              <span className={'trig t-' + r.a.trigger}>{r.a.trigger}</span>
              <span className="grow">{r.nodeName} <span className="dim">· {r.a.name}</span></span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AnimEditor({ nodeId, anim }: { nodeId: string; anim: Anim }) {
  const update = useStore((s) => s.update);
  const set = useStore((s) => s.set);
  const patch = (p: Partial<Anim>) => update((d) => {
    const a = findNode(d.nodes, nodeId)?.animations.find((x) => x.id === anim.id);
    if (a) Object.assign(a, p);
  });
  const setKf = (i: number, p: Partial<Keyframe>) => update((d) => {
    const a = findNode(d.nodes, nodeId)?.animations.find((x) => x.id === anim.id);
    if (!a) return;
    const k = a.keyframes[i];
    for (const [key, v] of Object.entries(p)) {
      if (v === undefined) delete (k as unknown as Record<string, unknown>)[key];
      else (k as unknown as Record<string, unknown>)[key] = v;
    }
  });
  const play = () => set({ selectedAnimId: anim.id, playToken: Date.now(), timelineOpen: true });

  return (
    <>
      <Section title="Timing" right={<button className="btn xs primary" onClick={play}>▶ Preview</button>}>
        <Row label="Name"><Txt value={anim.name} onChange={(v) => patch({ name: v })} /></Row>
        <Row label="Trigger">
          <Sel value={anim.trigger} onChange={(v) => patch({ trigger: v as Trigger })} options={(Object.keys(TRIGGER_LABEL) as Trigger[]).map((t) => ({ value: t, label: TRIGGER_LABEL[t] }))} />
        </Row>
        <Row label="Duration / delay">
          <Num value={anim.duration} min={1} step={10} suffix="ms" onChange={(v) => patch({ duration: v ?? 300 })} />
          <Num value={anim.delay} min={0} step={10} suffix="ms" onChange={(v) => patch({ delay: v ?? 0 })} />
        </Row>
        <Row label="Repeat" hint="0 = forever">
          <Num value={anim.iterations} min={0} suffix={anim.iterations === 0 ? '∞' : '×'} onChange={(v) => patch({ iterations: v ?? 1 })} />
          <Sel value={anim.direction} onChange={(v) => patch({ direction: v })} options={['normal', 'reverse', 'alternate', 'alternate-reverse']} />
        </Row>
      </Section>
      <Section title="Easing">
        <div className="ease-chips">
          {EASINGS.map((e) => (
            <button key={e.name} className={'chip' + (anim.easing === e.value ? ' on' : '')} onClick={() => patch({ easing: e.value })}>{e.name}</button>
          ))}
        </div>
        <CurveEditor value={anim.easing} onChange={(v) => patch({ easing: v })} />
        <Txt value={anim.easing} mono onChange={(v) => patch({ easing: v })} />
        <SpringMaker onApply={(easing, duration) => patch({ easing, duration })} />
      </Section>
      <Section title="Keyframes" right={
        <button className="btn xs" onClick={() => update((d) => {
          const a = findNode(d.nodes, nodeId)?.animations.find((x) => x.id === anim.id);
          if (!a) return;
          const offs = a.keyframes.map((k) => k.offset).sort((x, y) => x - y);
          let best = 50, gap = -1;
          for (let i = 0; i < offs.length - 1; i++) if (offs[i + 1] - offs[i] > gap) { gap = offs[i + 1] - offs[i]; best = Math.round((offs[i] + offs[i + 1]) / 2); }
          a.keyframes.push({ offset: best });
          a.keyframes.sort((x, y) => x.offset - y.offset);
        }, { record: true })}>+ Keyframe</button>
      }>
        <div className="kf-table">
          <div className="kf-head"><span>%</span><span>opac</span><span>x</span><span>y</span><span>scale</span><span>rot°</span><span>blur</span><span /></div>
          {anim.keyframes.map((k, i) => (
            <div className="kf-row" key={i}>
              <Num value={k.offset} min={0} max={100} onChange={(v) => setKf(i, { offset: v ?? 0 })} />
              {KF_PROPS.map((p) => (
                <Num key={p} value={k[p]} step={p === 'opacity' || p === 'scale' ? 0.05 : 1} placeholder="·" onChange={(v) => setKf(i, { [p]: v })} />
              ))}
              <button className="lbtn" title="Remove keyframe" disabled={anim.keyframes.length <= 2}
                onClick={() => update((d) => { const a = findNode(d.nodes, nodeId)?.animations.find((x) => x.id === anim.id); if (a) a.keyframes.splice(i, 1); }, { record: true })}>
                <Icon d="M6 6l12 12M18 6L6 18" size={11} />
              </button>
            </div>
          ))}
        </div>
        <p className="tip">Leave a cell empty (·) to interpolate it from neighbouring keyframes. For hover/press, 0% is the rest state.</p>
      </Section>
    </>
  );
}

const PX = (u: number) => 14 + u * 192;
const PY = (v: number) => 14 + ((1.35 - v) / 1.7) * 192;

export function CurveEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const bz = parseBezier(value);
  const lin = parseLinear(value);
  const svg = useRef<SVGSVGElement>(null);
  const r = (n: number) => Math.round(n * 100) / 100;

  const drag = (idx: 0 | 1) => (e: React.PointerEvent) => {
    if (!bz) return;
    e.preventDefault();
    const pts = [...bz] as [number, number, number, number];
    const move = (ev: PointerEvent) => {
      const b = svg.current!.getBoundingClientRect();
      const sx = ((ev.clientX - b.left) / b.width) * 220, sy = ((ev.clientY - b.top) / b.height) * 220;
      const u = Math.min(1, Math.max(0, (sx - 14) / 192));
      const v = Math.min(1.6, Math.max(-0.6, 1.35 - ((sy - 14) / 192) * 1.7));
      pts[idx * 2] = r(u); pts[idx * 2 + 1] = r(v);
      onChange(`cubic-bezier(${pts.join(', ')})`);
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="curve">
      <svg ref={svg} viewBox="0 0 220 220" className="curve-svg">
        <rect x={PX(0)} y={PY(1)} width={192} height={PY(0) - PY(1)} className="c-box" />
        <line x1={PX(0)} y1={PY(0)} x2={PX(1)} y2={PY(1)} className="c-diag" />
        {bz && (
          <>
            <line x1={PX(0)} y1={PY(0)} x2={PX(bz[0])} y2={PY(bz[1])} className="c-arm" />
            <line x1={PX(1)} y1={PY(1)} x2={PX(bz[2])} y2={PY(bz[3])} className="c-arm" />
            <path d={`M${PX(0)},${PY(0)} C${PX(bz[0])},${PY(bz[1])} ${PX(bz[2])},${PY(bz[3])} ${PX(1)},${PY(1)}`} className="c-path" />
            <circle cx={PX(bz[0])} cy={PY(bz[1])} r={6} className="c-handle" onPointerDown={drag(0)} />
            <circle cx={PX(bz[2])} cy={PY(bz[3])} r={6} className="c-handle" onPointerDown={drag(1)} />
          </>
        )}
        {lin && <polyline className="c-path" points={lin.map((v, i) => `${PX(i / (lin.length - 1))},${PY(v)}`).join(' ')} />}
        {!bz && !lin && <text x={110} y={110} textAnchor="middle" className="c-note">custom easing</text>}
      </svg>
      <div className="curve-demo"><span key={value} style={{ animationTimingFunction: value }} /></div>
    </div>
  );
}

function SpringMaker({ onApply }: { onApply: (easing: string, duration: number) => void }) {
  const [k, setK] = useState(170);
  const [c, setC] = useState(18);
  const [m, setM] = useState(1);
  return (
    <div className="spring">
      <div className="label sm">Spring physics → CSS <code>linear()</code></div>
      <Row label="Stiffness"><input type="range" min={20} max={600} value={k} onChange={(e) => setK(+e.target.value)} /><span className="val">{k}</span></Row>
      <Row label="Damping"><input type="range" min={2} max={80} value={c} onChange={(e) => setC(+e.target.value)} /><span className="val">{c}</span></Row>
      <Row label="Mass"><input type="range" min={0.2} max={5} step={0.1} value={m} onChange={(e) => setM(+e.target.value)} /><span className="val">{m}</span></Row>
      <button className="btn sm" onClick={() => { const s = springEasing(k, c, m); onApply(s.easing, s.duration); }}>Apply spring (sets duration)</button>
    </div>
  );
}
