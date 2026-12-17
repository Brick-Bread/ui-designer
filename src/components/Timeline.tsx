import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import type { Anim } from '../types';
import { findNode, walk } from '../tree';
import { animTotal } from '../animation';

interface TRow { nodeId: string; nodeName: string; a: Anim }

export function Timeline() {
  const design = useStore((s) => s.design);
  const selectedId = useStore((s) => s.selectedId);
  const selectedAnimId = useStore((s) => s.selectedAnimId);
  const scrub = useStore((s) => s.scrubTime);
  const playToken = useStore((s) => s.playToken);
  const open = useStore((s) => s.timelineOpen);
  const mode = useStore((s) => s.mode);
  const set = useStore((s) => s.set);
  const track = useRef<HTMLDivElement>(null);
  const raf = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const rows: TRow[] = [];
  walk(design.nodes, (n) => n.animations.forEach((a) => {
    if (a.trigger === 'enter' || a.trigger === 'loop' || a.trigger === 'scroll' || n.id === selectedId) rows.push({ nodeId: n.id, nodeName: n.name, a });
  }));
  const total = Math.max(1000, Math.ceil(Math.max(0, ...rows.map((r) => animTotal(r.a))) / 500) * 500);

  const stop = () => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = null; setPlaying(false); };
  const play = (from = 0) => {
    stop();
    const t0 = performance.now() - from;
    const tick = () => {
      const t = performance.now() - t0;
      if (t > total) { stop(); set({ scrubTime: null }); return; }
      set({ scrubTime: t });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    setPlaying(true);
  };
  useEffect(() => { if (playToken) play(0); return stop; }, [playToken]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (mode === 'preview') { stop(); set({ scrubTime: null }); } }, [mode, set]);

  const scrubAt = (clientX: number) => {
    const b = track.current!.getBoundingClientRect();
    set({ scrubTime: Math.max(0, Math.min(total, ((clientX - b.left) / b.width) * total)) });
  };
  const onRulerDown = (e: React.PointerEvent) => {
    stop();
    scrubAt(e.clientX);
    const move = (ev: PointerEvent) => scrubAt(ev.clientX);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const dragBar = (r: TRow) => (e: React.PointerEvent) => {
    e.stopPropagation();
    set({ selectedId: r.nodeId, selectedAnimId: r.a.id, rightTab: 'animate' });
    const st = useStore.getState();
    st.checkpoint();
    const b = track.current!.getBoundingClientRect();
    const x0 = e.clientX, d0 = r.a.delay;
    const move = (ev: PointerEvent) => {
      const dms = ((ev.clientX - x0) / b.width) * total;
      const delay = Math.max(0, Math.round((d0 + dms) / 10) * 10);
      useStore.getState().update((d) => { const a = findNode(d.nodes, r.nodeId)?.animations.find((x) => x.id === r.a.id); if (a) a.delay = delay; }, { record: false });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const ticks: number[] = [];
  const step = total <= 2000 ? 100 : total <= 5000 ? 250 : 500;
  for (let t = 0; t <= total; t += step) ticks.push(t);
  const pct = (ms: number) => (ms / total) * 100 + '%';

  return (
    <div className={'timeline' + (open ? '' : ' closed')}>
      <div className="tl-bar">
        <button className="tl-toggle" onClick={() => set({ timelineOpen: !open })}>{open ? '▾' : '▸'} Timeline</button>
        <button className="btn xs" disabled={mode === 'preview'} onClick={() => (playing ? stop() : play(scrub != null && scrub < total ? scrub : 0))}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
        <button className="btn xs" disabled={scrub == null} onClick={() => { stop(); set({ scrubTime: null }); }}>■ Reset</button>
        <span className="mono dim">{scrub != null ? Math.round(scrub) : 0} / {total}ms</span>
        <span className="grow" />
        <span className="dim">Drag bars to change delay · drag the ruler to scrub</span>
      </div>
      {open && (
        <div className="tl-body">
          <div className="tl-names">
            <div className="tl-ruler-pad" />
            {rows.map((r) => (
              <div key={r.a.id} className={'tl-name' + (r.a.id === selectedAnimId ? ' on' : '')} onClick={() => set({ selectedId: r.nodeId, selectedAnimId: r.a.id, rightTab: 'animate' })}>
                {r.nodeName} <span className="dim">· {r.a.name}</span>
              </div>
            ))}
            {!rows.length && <div className="tl-empty dim">No animations yet. Select an element and open the Animate tab.</div>}
          </div>
          <div className="tl-tracks" ref={track}>
            <div className="tl-ruler" onPointerDown={onRulerDown}>
              {ticks.map((t) => <span key={t} style={{ left: pct(t) }} className={t % (step * 2) === 0 ? 'major' : ''}>{t % (step * 2) === 0 ? t : ''}</span>)}
            </div>
            {rows.map((r) => {
              const inf = r.a.iterations === 0;
              const len = r.a.duration * (inf ? Math.max(1, (total - r.a.delay) / r.a.duration) : r.a.iterations);
              return (
                <div key={r.a.id} className="tl-row">
                  <div className={'tl-seg t-' + r.a.trigger + (r.a.id === selectedAnimId ? ' on' : '') + (inf ? ' inf' : '')}
                    style={{ left: pct(r.a.delay), width: pct(Math.min(len, total - r.a.delay)) }} onPointerDown={dragBar(r)}
                    title={`${r.a.trigger} · ${r.a.delay}ms delay · ${r.a.duration}ms`}>
                    {r.a.trigger === 'hover' || r.a.trigger === 'press' ? r.a.trigger : ''}
                  </div>
                </div>
              );
            })}
            {scrub != null && <div className="tl-head" style={{ left: pct(scrub) }} />}
          </div>
        </div>
      )}
    </div>
  );
}
