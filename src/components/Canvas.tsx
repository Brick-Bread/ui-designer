import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type PointerEvent as RPE } from 'react';
import { useStore } from '../store';
import { NodeView } from './NodeView';
import { hoverCss, resolveColor, toReact, tokenVars } from '../render';
import { findNode, isContainer, isFree, movableFor } from '../tree';
import { TEXT_TYPES, type NodeType } from '../types';
import { BLOCKS, makeNode } from '../defaults';
import { insertNode } from '../actions';

export const DND_MIME = 'application/x-ui-designer';

type Rect = { x: number; y: number; w: number; h: number };

export function Canvas() {
  const design = useStore((s) => s.design);
  const zoom = useStore((s) => s.zoom);
  const mode = useStore((s) => s.mode);
  const fitRequest = useStore((s) => s.fitRequest);
  const previewKey = useStore((s) => s.previewKey);
  const set = useStore((s) => s.set);
  const scrollRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const { width: W, height: H, background } = design.artboard;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const byW = (el.clientWidth - 96) / W;
    const z = Math.min(1, H / W > 2 ? byW : Math.min(byW, (el.clientHeight - 96) / H));
    set({ zoom: Math.max(0.1, Math.round(z * 100) / 100) });
  }, [fitRequest, W, H, set]);

  // ── Pointer: select + move root ancestor
  const onPointerDown = (e: RPE<HTMLDivElement>) => {
    if (mode === 'preview' || e.button !== 0) return;
    const st = useStore.getState();
    const target = (e.target as HTMLElement).closest('[data-node]') as HTMLElement | null;
    if (!target) { set({ selectedId: null, editingTextId: null }); return; }
    const id = target.dataset.node!;
    if (st.editingTextId === id) return;
    if (st.editingTextId) (document.activeElement as HTMLElement)?.blur();
    e.preventDefault();
    set({ selectedId: id, selectedAnimId: st.selectedId === id ? st.selectedAnimId : null });
    const root = movableFor(st.design.nodes, id);
    if (!root) return;
    const sx = e.clientX, sy = e.clientY, ox = root.x, oy = root.y;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / zoom, dy = (ev.clientY - sy) / zoom;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved) { useStore.getState().checkpoint(); moved = true; document.body.classList.add('dragging'); }
      let nx = ox + dx, ny = oy + dy;
      const g = useStore.getState().snap && !ev.altKey ? useStore.getState().design.tokens.spaceUnit : 1;
      nx = Math.round(nx / g) * g; ny = Math.round(ny / g) * g;
      useStore.getState().update((d) => { const n = findNode(d.nodes, root.id); if (n) { n.x = nx; n.y = ny; } }, { record: false });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('dragging');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (mode === 'preview') return;
    const target = (e.target as HTMLElement).closest('[data-node]') as HTMLElement | null;
    if (!target) return;
    const n = findNode(useStore.getState().design.nodes, target.dataset.node!);
    if (n && TEXT_TYPES.includes(n.type) && !(n.type === 'avatar' && n.src)) set({ editingTextId: n.id, selectedId: n.id });
  };

  const onPointerMove = (e: RPE) => {
    if (mode === 'preview') return;
    const t = (e.target as HTMLElement).closest('[data-node]') as HTMLElement | null;
    const id = t?.dataset.node ?? null;
    if (useStore.getState().hoverId !== id) set({ hoverId: id });
  };

  // ── Drag & drop from the Insert panel
  const containerAt = (el: EventTarget | null): string | null => {
    let cur = (el as HTMLElement | null)?.closest?.('[data-node]') as HTMLElement | null;
    const nodes = useStore.getState().design.nodes;
    while (cur) {
      const n = findNode(nodes, cur.dataset.node!);
      if (isContainer(n)) return n!.id;
      cur = cur.parentElement?.closest('[data-node]') as HTMLElement | null;
    }
    return null;
  };
  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(DND_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const c = containerAt(e.target);
    if (c !== dropTarget) setDropTarget(c);
  };
  const onDrop = (e: DragEvent) => {
    const raw = e.dataTransfer.getData(DND_MIME);
    setDropTarget(null);
    if (!raw) return;
    e.preventDefault();
    const data = JSON.parse(raw) as { kind: 'node'; type: NodeType } | { kind: 'block'; id: string };
    const node = data.kind === 'node' ? makeNode(data.type) : BLOCKS.find((b) => b.id === data.id)!.make();
    const parentId = containerAt(e.target);
    const a = artRef.current!.getBoundingClientRect();
    const parent = parentId ? findNode(useStore.getState().design.nodes, parentId) : null;
    if (parent?.style.layout === 'absolute') {
      const pe = artRef.current!.querySelector(`[data-node="${parentId}"]`) as HTMLElement;
      const pr = pe.getBoundingClientRect();
      const bl = parseFloat(getComputedStyle(pe).borderLeftWidth) || 0, bt = parseFloat(getComputedStyle(pe).borderTopWidth) || 0;
      insertNode(node, { parentId, x: (e.clientX - pr.left) / zoom - bl - 20, y: (e.clientY - pr.top) / zoom - bt - 12 });
    } else {
      insertNode(node, parentId ? { parentId } : { parentId: null, x: (e.clientX - a.left) / zoom - 20, y: (e.clientY - a.top) / zoom - 12 });
    }
  };

  const vars = toReact(tokenVars(design.tokens));

  return (
    <div className={'canvas-scroll' + (mode === 'preview' ? ' preview' : '')} ref={scrollRef}
      onPointerDown={(e) => { if (e.target === e.currentTarget && mode === 'edit') set({ selectedId: null, editingTextId: null }); }}>
      <div className="canvas-stage" style={{ width: W * zoom + 96, height: H * zoom + 96 }}
        onPointerDown={(e) => { if (e.target === e.currentTarget && mode === 'edit') set({ selectedId: null, editingTextId: null }); }}>
        <div className="artboard-label" style={{ left: 48, top: 22 }}>
          {design.name} · {W} × {H}
          {mode === 'preview' && <button className="btn xs" onClick={() => set({ previewKey: previewKey + 1 })}>Replay</button>}
        </div>
        <div className="artboard-wrap" style={{ width: W, height: H, transform: `scale(${zoom})`, left: 48, top: 48 }}>
          <style>{hoverCss(design, '.artboard.is-preview')}</style>
          <div
            ref={artRef}
            key={mode === 'preview' ? 'p' + previewKey : 'e'}
            className={'artboard' + (mode === 'preview' ? ' is-preview' : ' is-edit')}
            style={{ ...vars, width: W, minHeight: H, background: resolveColor(background), color: 'var(--color-ink)', fontFamily: 'var(--font-body)' }}
            onPointerDown={onPointerDown}
            onDoubleClick={onDoubleClick}
            onPointerMove={onPointerMove}
            onPointerLeave={() => set({ hoverId: null })}
            onDragOver={onDragOver}
            onDragLeave={(e) => { if (e.currentTarget === e.target) setDropTarget(null); }}
            onDrop={onDrop}
          >
            {design.nodes.map((n) => <NodeView key={n.id} node={n} isRoot />)}
          </div>
          {mode === 'edit' && <Overlay artRef={artRef} dropTarget={dropTarget} />}
        </div>
      </div>
    </div>
  );
}

function Overlay({ artRef, dropTarget }: { artRef: React.RefObject<HTMLDivElement | null>; dropTarget: string | null }) {
  const design = useStore((s) => s.design);
  const selectedId = useStore((s) => s.selectedId);
  const hoverId = useStore((s) => s.hoverId);
  const editing = useStore((s) => s.editingTextId);
  const zoom = useStore((s) => s.zoom);
  const scrub = useStore((s) => s.scrubTime);
  const [rects, setRects] = useState<{ sel: Rect | null; hov: Rect | null; drop: Rect | null }>({ sel: null, hov: null, drop: null });

  const measure = useCallback(() => {
    const a = artRef.current;
    if (!a) return;
    const ab = a.getBoundingClientRect();
    const r = (id: string | null): Rect | null => {
      if (!id) return null;
      const el = a.querySelector(`[data-node="${id}"]`);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: (b.left - ab.left) / zoom, y: (b.top - ab.top) / zoom, w: b.width / zoom, h: b.height / zoom };
    };
    setRects({ sel: r(selectedId), hov: hoverId !== selectedId ? r(hoverId) : null, drop: r(dropTarget) });
  }, [artRef, selectedId, hoverId, dropTarget, zoom]);

  useLayoutEffect(measure, [measure, design, scrub]);
  useEffect(() => {
    document.fonts?.ready.then(measure);
    const ro = new ResizeObserver(() => measure());
    if (artRef.current) ro.observe(artRef.current);
    const el = selectedId ? artRef.current?.querySelector(`[data-node="${selectedId}"]`) : null;
    if (el) ro.observe(el);
    return () => ro.disconnect();
  }, [measure, artRef, selectedId]);

  const node = selectedId ? findNode(design.nodes, selectedId) : null;
  const isRoot = !!selectedId && isFree(design.nodes, selectedId); // free nodes get all 8 handles

  const startResize = (e: RPE, dir: string) => {
    if (!node || !rects.sel) return;
    e.stopPropagation();
    e.preventDefault();
    const st = useStore.getState();
    st.checkpoint();
    const { w: sw, h: sh } = rects.sel;
    const sx0 = node.x, sy0 = node.y, cx = e.clientX, cy = e.clientY;
    const id = node.id;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - cx) / zoom, dy = (ev.clientY - cy) / zoom;
      const g = useStore.getState().snap && !ev.altKey ? useStore.getState().design.tokens.spaceUnit : 1;
      const sn = (v: number) => Math.round(v / g) * g;
      useStore.getState().update((d) => {
        const n = findNode(d.nodes, id);
        if (!n) return;
        if (dir.includes('e')) n.style.width = String(Math.max(8, sn(sw + dx)));
        if (dir.includes('s')) n.style.height = String(Math.max(4, sn(sh + dy)));
        if (dir.includes('w')) { const w = Math.max(8, sn(sw - dx)); n.style.width = String(w); n.x = sx0 + (sw - w); }
        if (dir.includes('n')) { const h = Math.max(4, sn(sh - dy)); n.style.height = String(h); n.y = sy0 + (sh - h); }
      }, { record: false });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const box = (r: Rect, cls: string) => ({ className: cls, style: { left: r.x, top: r.y, width: r.w, height: r.h } });
  const handles = isRoot ? ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] : ['e', 's', 'se'];
  const inv = 1 / zoom;

  return (
    <div className="overlay" style={{ ['--inv' as string]: inv }}>
      {rects.hov && <div {...box(rects.hov, 'ov-hover')} />}
      {rects.drop && <div {...box(rects.drop, 'ov-drop')} />}
      {rects.sel && node && (
        <div {...box(rects.sel, 'ov-sel' + (editing ? ' editing' : ''))}>
          <div className="ov-tag" style={{ transform: `scale(${inv})` }}>
            {node.name} <b>{Math.round(rects.sel.w)} × {Math.round(rects.sel.h)}</b>
          </div>
          {!editing && !node.locked && handles.map((h) => (
            <div key={h} className={'ov-h h-' + h} style={{ transform: `translate(-50%, -50%) scale(${inv})` }} onPointerDown={(e) => startResize(e, h)} />
          ))}
        </div>
      )}
    </div>
  );
}
