import { useRef } from 'react';
import { useStore } from '../store';
import type { Design } from '../types';
import { defaultMeta } from '../defaults';
import { download } from '../actions';
import { createProject } from '../projects';
import { slug } from '../tree';
import { DEVICES } from './Inspector';
import { Icon } from './controls';

export function TopBar() {
  const name = useStore((s) => s.design.name);
  const width = useStore((s) => s.design.artboard.width);
  const mode = useStore((s) => s.mode);
  const zoom = useStore((s) => s.zoom);
  const snap = useStore((s) => s.snap);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const saveError = useStore((s) => s.saveError);
  const { set, update, undo, redo } = useStore.getState();
  const file = useRef<HTMLInputElement>(null);

  const importFile = async (f: File) => {
    try {
      const d = JSON.parse(await f.text()) as Design;
      if (d.version !== 1 || !Array.isArray(d.nodes) || !d.tokens) throw new Error('Not a ui-designer file');
      await createProject({ ...d, meta: { ...defaultMeta(), ...d.meta } });
      set({ newOpen: false, projectsOpen: false });
    } catch (e) {
      alert('Could not import: ' + (e as Error).message);
    }
  };

  return (
    <header className="topbar">
      <div className="tb-left">
        <span className="logo" aria-hidden><svg viewBox="0 0 32 32" width="22" height="22"><rect x="3" y="3" width="26" height="26" rx="5" fill="#e8e4dc" /><path d="M10 22V10h6a5 5 0 010 10h-3" stroke="#141413" strokeWidth="3" fill="none" /></svg></span>
        <span className="brand">ui designer</span>
        <span className="sep" />
        <button className="btn" onClick={() => set({ projectsOpen: true })} title="All projects"><Icon d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" /> Projects</button>
        <button className="btn" onClick={() => set({ newOpen: true })} title="New project (Alt+N)"><Icon d="M12 5v14M5 12h14" /> New</button>
      </div>
      <div className="tb-mid">
        <button className="ibtn" disabled={!canUndo} onClick={undo} title="Undo (⌘Z)"><Icon d="M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3" /></button>
        <button className="ibtn" disabled={!canRedo} onClick={redo} title="Redo (⌘⇧Z)"><Icon d="M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3" /></button>
        <span className="sep" />
        <div className="seg">
          <button className={mode === 'edit' ? 'on' : ''} onClick={() => set({ mode: 'edit' })}>Edit</button>
          <button className={mode === 'preview' ? 'on' : ''} onClick={() => set({ mode: 'preview', selectedId: null, editingTextId: null, scrubTime: null })} title="Preview interactions (P)">Preview</button>
        </div>
        <span className="sep" />
        <select className="sel" value={DEVICES.find((d) => d.w === width)?.label ?? 'Custom'} onChange={(e) => {
          const dv = DEVICES.find((d) => d.label === e.target.value);
          if (dv) { update((d) => { d.artboard.width = dv.w; d.artboard.height = dv.h; }, { record: true }); }
        }}>
          {DEVICES.map((d) => <option key={d.label} value={d.label}>{d.label} · {d.w}</option>)}
          {!DEVICES.some((d) => d.w === width) && <option value="Custom">Custom · {width}</option>}
        </select>
        <button className="ibtn" onClick={() => set({ zoom: Math.max(0.1, +(zoom - 0.1).toFixed(2)) })} title="Zoom out">−</button>
        <button className="zoom" onClick={() => set({ fitRequest: Date.now() })} title="Fit to screen">{Math.round(zoom * 100)}%</button>
        <button className="ibtn" onClick={() => set({ zoom: Math.min(3, +(zoom + 0.1).toFixed(2)) })} title="Zoom in">+</button>
        <button className={'ibtn' + (snap ? ' on' : '')} onClick={() => set({ snap: !snap })} title="Snap to spacing grid"><Icon d="M4 4h4v4H4zM16 4h4v4h-4zM4 16h4v4H4zM16 16h4v4h-4zM8 6h8M6 8v8M18 8v8M8 18h8" /></button>
      </div>
      <div className="tb-right">
        <input ref={file} id="open-file-input" type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
        {saveError && <span className="save-err" title="The design is too big for browser storage (usually a large screenshot). Use Export to keep it.">Not autosaved</span>}
        <button className="btn" onClick={() => set({ importOpen: true })} title="Import a website from a link or the browser extension">Import site</button>
        <button className="btn" onClick={() => file.current?.click()} title="Open a .uidesign.json file">Open</button>
        <button className="btn" onClick={() => download(`${slug(name)}.uidesign.json`, JSON.stringify(useStore.getState().design, null, 2), 'application/json')}>Export</button>
        <button className="btn primary" onClick={() => set({ promptOpen: true, mode: 'edit' })}>Generate Claude prompt</button>
      </div>
    </header>
  );
}
