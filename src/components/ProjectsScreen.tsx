import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { deleteProject, duplicateProject, listProjects, openProject, renameProject, type ProjectRecord } from '../projects';
import { Mini } from './Mini';
import { Icon } from './controls';

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString();
}

export function ProjectsScreen() {
  const set = useStore((s) => s.set);
  const home = useStore((s) => s.home);
  const tabs = useStore((s) => s.tabs);
  const [list, setList] = useState<ProjectRecord[] | null>(null);
  const [q, setQ] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const refresh = () => listProjects().then(setList).catch(() => setList([]));

  useEffect(() => {
    void refresh();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !useStore.getState().home && set({ projectsOpen: false });
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [set]);

  const open = async (id: string) => { await openProject(id); set({ projectsOpen: false }); };
  const shown = (list ?? []).filter((p) => p.design.name.toLowerCase().includes(q.toLowerCase()));
  const openIds = new Set(tabs.map((t) => t.id));

  return (
    <div className={'modal-bg' + (home ? ' home' : '')} onPointerDown={(e) => !home && e.target === e.currentTarget && set({ projectsOpen: false })}>
      <div className="modal projects-modal">
        <header className="modal-h">
          <b>Projects</b>
          <span className="dim">{list ? `${list.length} saved in this browser` : 'Loading…'}</span>
          <span className="grow" />
          <input className="txt proj-search" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn primary" onClick={() => set({ newOpen: true })}><Icon d="M12 5v14M5 12h14" /> New project</button>
          {!home && <button className="ibtn" onClick={() => set({ projectsOpen: false })} title="Close (Esc)">✕</button>}
        </header>
        <div className="proj-grid">
          {shown.map((p) => (
            <div key={p.id} className={'proj-card' + (openIds.has(p.id) ? ' is-open' : '')}>
              <button className="proj-thumb" onClick={() => open(p.id)} title="Open">
                <Mini design={p.design} width={248} />
              </button>
              <div className="proj-meta">
                {renaming === p.id ? (
                  <input autoFocus className="txt" defaultValue={p.design.name}
                    onBlur={async (e) => { await renameProject(p.id, e.target.value); setRenaming(null); void refresh(); }}
                    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur(); }} />
                ) : (
                  <b onDoubleClick={() => setRenaming(p.id)} title={p.design.name}>{p.design.name || 'Untitled'}</b>
                )}
                <span className="dim">{p.design.artboard.width}px · {ago(p.updatedAt)}{openIds.has(p.id) ? ' · open' : ''}</span>
              </div>
              <div className="proj-actions">
                <button className="lbtn" title="Rename" onClick={() => setRenaming(p.id)}><Icon d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" size={13} /></button>
                <button className="lbtn" title="Duplicate" onClick={async () => { await duplicateProject(p.id); set({ projectsOpen: false }); }}><Icon d="M8 8h12v12H8zM4 16V4h12" size={13} /></button>
                <button className="lbtn danger" title="Delete" onClick={async () => {
                  if (!confirm(`Delete "${p.design.name}"? This can't be undone. Export it first if you want a backup.`)) return;
                  await deleteProject(p.id);
                  void refresh();
                }}><Icon d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" size={13} /></button>
              </div>
            </div>
          ))}
          {list && !shown.length && (
            <div className="proj-empty">
              {q ? 'No projects match.' : 'No projects yet.'}
              <button className="btn primary" onClick={() => set({ newOpen: true })}>Start a new project</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
