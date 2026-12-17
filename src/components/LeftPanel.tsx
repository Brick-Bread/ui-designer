import { useEffect, useState, type DragEvent } from 'react';
import { useStore, type LeftTab } from '../store';
import type { NodeType, UINode } from '../types';
import { BLOCKS, THEMES, TEMPLATES, cloneTokens, designFromTemplate, makeNode } from '../defaults';
import { ensureFont, insertNode, moveNode, type DropPos } from '../actions';
import { findNode, isContainer } from '../tree';
import { DND_MIME } from './Canvas';
import { Icon } from './controls';

const PRIMS: { type: NodeType; label: string; icon: string }[] = [
  { type: 'frame', label: 'Frame', icon: 'M4 4h16v16H4z' },
  { type: 'stack', label: 'Stack', icon: 'M4 6h16M4 12h16M4 18h16' },
  { type: 'heading', label: 'Heading', icon: 'M6 4v16M18 4v16M6 12h12' },
  { type: 'text', label: 'Text', icon: 'M5 6h14M12 6v13M9 19h6' },
  { type: 'button', label: 'Button', icon: 'M3 8h18v8H3zM8 12h8' },
  { type: 'input', label: 'Input', icon: 'M3 7h18v10H3zM7 10v4' },
  { type: 'image', label: 'Image', icon: 'M4 5h16v14H4zM4 15l5-5 5 5 2-2 4 4' },
  { type: 'icon', label: 'Icon', icon: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5L12 16.3 7 19l1.1-5.5L4 9.7 9.6 9z' },
  { type: 'badge', label: 'Badge', icon: 'M4 9h16v6H4z' },
  { type: 'avatar', label: 'Avatar', icon: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5' },
  { type: 'divider', label: 'Divider', icon: 'M3 12h18' },
  { type: 'toggle', label: 'Toggle', icon: 'M4 8h16v8H4zM14 12h2' },
];

const TYPE_GLYPH: Record<NodeType, string> = Object.fromEntries(PRIMS.map((p) => [p.type, p.icon])) as Record<NodeType, string>;

export function LeftPanel() {
  const tab = useStore((s) => s.leftTab);
  const set = useStore((s) => s.set);
  return (
    <aside className="panel left">
      <div className="tabs">
        {(['insert', 'layers', 'presets'] as LeftTab[]).map((t) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => set({ leftTab: t })}>{t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </div>
      <div className="panel-body">
        {tab === 'insert' && <InsertTab />}
        {tab === 'layers' && <LayersTab />}
        {tab === 'presets' && <PresetsTab />}
      </div>
    </aside>
  );
}

const dragData = (e: DragEvent, data: object) => {
  e.dataTransfer.setData(DND_MIME, JSON.stringify(data));
  e.dataTransfer.effectAllowed = 'copy';
};

function InsertTab() {
  return (
    <>
      <div className="label">Primitives <span className="dim">drag onto canvas or click</span></div>
      <div className="prim-grid">
        {PRIMS.map((p) => (
          <button key={p.type} className="prim" draggable onDragStart={(e) => dragData(e, { kind: 'node', type: p.type })} onClick={() => insertNode(makeNode(p.type))}>
            <Icon d={p.icon} size={18} />
            <span>{p.label}</span>
          </button>
        ))}
      </div>
      <div className="label">Blocks</div>
      <div className="block-list">
        {BLOCKS.map((b) => (
          <button key={b.id} className="block" draggable onDragStart={(e) => dragData(e, { kind: 'block', id: b.id })} onClick={() => insertNode(b.make())}>
            <span className="grip">⋮⋮</span>{b.name}
          </button>
        ))}
      </div>
      <p className="tip">Drop onto a Frame or Stack to nest. Double-click text to edit it. Drag anywhere on a block to move it. Hold <kbd>Alt</kbd> to skip grid snapping.</p>
    </>
  );
}

function LayersTab() {
  const nodes = useStore((s) => s.design.nodes);
  const [drop, setDrop] = useState<{ id: string; pos: DropPos } | null>(null);
  // Top of list = front-most, like most design tools
  return (
    <div className="layers" onDragLeave={(e) => { if (e.currentTarget === e.target) setDrop(null); }}>
      {[...nodes].reverse().map((n) => <LayerRow key={n.id} node={n} depth={0} drop={drop} setDrop={setDrop} />)}
      <div className={'layer-root-drop' + (drop?.id === '__root' ? ' on' : '')}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-layer')) { e.preventDefault(); setDrop({ id: '__root', pos: 'inside' }); } }}
        onDrop={(e) => { const id = e.dataTransfer.getData('application/x-layer'); setDrop(null); if (id) moveNode(id, null, 'inside'); }}>
        Drop here to move to top level
      </div>
      {!nodes.length && <p className="tip">Nothing here yet. Insert something.</p>}
    </div>
  );
}

function LayerRow({ node, depth, drop, setDrop }: { node: UINode; depth: number; drop: { id: string; pos: DropPos } | null; setDrop: (d: { id: string; pos: DropPos } | null) => void }) {
  const selected = useStore((s) => s.selectedId === node.id);
  const hovered = useStore((s) => s.hoverId === node.id);
  const set = useStore((s) => s.set);
  const update = useStore((s) => s.update);
  const [open, setOpen] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const cont = isContainer(node);
  const toggle = (k: 'hidden' | 'locked') => update((d) => { const n = findNode(d.nodes, node.id); if (n) n[k] = !n[k]; }, { record: true });

  return (
    <>
      <div
        className={'layer' + (selected ? ' sel' : '') + (hovered ? ' hov' : '') + (node.hidden ? ' hidden' : '') + (drop?.id === node.id ? ' drop-' + drop.pos : '')}
        style={{ paddingLeft: 8 + depth * 14 }}
        draggable={!renaming}
        onDragStart={(e) => { e.dataTransfer.setData('application/x-layer', node.id); e.dataTransfer.effectAllowed = 'move'; e.stopPropagation(); }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('application/x-layer')) return;
          e.preventDefault();
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const f = (e.clientY - r.top) / r.height;
          // Layers list is visually reversed at the top level: "before" visually = later in array
          let pos: DropPos = cont && f > 0.25 && f < 0.75 ? 'inside' : f < 0.5 ? 'before' : 'after';
          if (depth === 0 && pos !== 'inside') pos = pos === 'before' ? 'after' : 'before';
          if (drop?.id !== node.id || drop.pos !== pos) setDrop({ id: node.id, pos });
        }}
        onDrop={(e) => {
          e.preventDefault(); e.stopPropagation();
          const id = e.dataTransfer.getData('application/x-layer');
          const p = drop?.id === node.id ? drop.pos : 'before';
          setDrop(null);
          if (id && id !== node.id) moveNode(id, node.id, p);
        }}
        onClick={() => set({ selectedId: node.id })}
        onMouseEnter={() => set({ hoverId: node.id })}
        onMouseLeave={() => set({ hoverId: null })}
      >
        <span className={'caret' + (open ? ' open' : '') + (node.children.length ? '' : ' none')} onClick={(e) => { e.stopPropagation(); setOpen(!open); }} />
        <span className="glyph"><Icon d={TYPE_GLYPH[node.type]} size={12} /></span>
        {renaming ? (
          <input autoFocus className="rename" defaultValue={node.name}
            onBlur={(e) => { const v = e.target.value.trim(); if (v) update((d) => { const n = findNode(d.nodes, node.id); if (n) n.name = v; }, { record: true }); setRenaming(false); }}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur(); }} />
        ) : (
          <span className="lname" onDoubleClick={() => setRenaming(true)}>{node.name}</span>
        )}
        {node.animations.length > 0 && <span className="anim-dot" title={`${node.animations.length} animation(s)`} />}
        <button className={'lbtn' + (node.locked ? ' on' : '')} title="Lock" onClick={(e) => { e.stopPropagation(); toggle('locked'); }}>
          <Icon d={node.locked ? 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3' : 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 016.8-1.2'} size={12} />
        </button>
        <button className={'lbtn' + (node.hidden ? ' on' : '')} title="Hide" onClick={(e) => { e.stopPropagation(); toggle('hidden'); }}>
          <Icon d={node.hidden ? 'M3 3l18 18M10.6 6.1A9.8 9.8 0 0112 6c5 0 9 6 9 6a16 16 0 01-2.4 3M6.6 6.6C4.3 8.2 3 12 3 12s4 6 9 6c1.7 0 3.2-.5 4.5-1.3' : 'M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6zM12 14.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z'} size={12} />
        </button>
      </div>
      {open && node.children.map((c) => <LayerRow key={c.id} node={c} depth={depth + 1} drop={drop} setDrop={setDrop} />)}
    </>
  );
}

function PresetsTab() {
  const tokens = useStore((s) => s.design.tokens);
  const nodes = useStore((s) => s.design.nodes);
  const update = useStore((s) => s.update);
  const replace = useStore((s) => s.replaceDesign);
  useEffect(() => { THEMES.forEach((t) => { ensureFont(t.tokens.fonts.heading); ensureFont(t.tokens.fonts.body); }); }, []);
  const active = THEMES.find((t) => JSON.stringify(t.tokens.colors) === JSON.stringify(tokens.colors))?.name;
  return (
    <>
      <div className="label">Style presets <span className="dim">replaces tokens, keeps layout</span></div>
      <div className="themes">
        {THEMES.map((t) => {
          const c = Object.fromEntries(t.tokens.colors.map((x) => [x.name, x.value]));
          return (
            <button key={t.name} className={'theme' + (active === t.name ? ' on' : '')}
              onClick={() => update((d) => { d.tokens = cloneTokens(t.tokens); }, { record: true })}
              style={{ background: c.bg, color: c.ink, borderRadius: Math.min(t.tokens.radii.md, 12) }}>
              <span className="theme-name" style={{ fontFamily: `"${t.tokens.fonts.heading}"` }}>{t.name}</span>
              <span className="theme-blurb" style={{ fontFamily: `"${t.tokens.fonts.body}"`, color: c.muted }}>{t.blurb}</span>
              <span className="theme-sw">
                {['surface', 'ink', 'muted', 'line', 'accent'].map((k) => <i key={k} style={{ background: c[k], boxShadow: t.tokens.shadows.sm }} />)}
              </span>
            </button>
          );
        })}
      </div>
      <div className="label">Templates <span className="dim">replaces the whole design</span></div>
      <div className="block-list">
        {TEMPLATES.map((t) => (
          <button key={t.id} className="block tpl" onClick={() => {
            if (nodes.length && !confirm(`Replace the current design with "${t.name}"? You can undo this.`)) return;
            replace(designFromTemplate(t.id));
            useStore.getState().set({ fitRequest: Date.now() });
          }}>
            <b>{t.name}</b>
            <span className="dim">{t.blurb} · {t.theme}</span>
          </button>
        ))}
      </div>
    </>
  );
}
