import { useState } from 'react';
import { useStore } from '../store';
import { closeTab, flushActive, renameProject, switchTab } from '../projects';

export function TabBar() {
  const tabs = useStore((s) => s.tabs);
  const active = useStore((s) => s.projectId);
  const set = useStore((s) => s.set);
  const [renaming, setRenaming] = useState<string | null>(null);

  return (
    <div className="tabbar" role="tablist">
      {tabs.map((t) => (
        <div
          key={t.id}
          role="tab"
          aria-selected={t.id === active}
          className={'ptab' + (t.id === active ? ' on' : '')}
          title={t.name}
          onClick={() => switchTab(t.id)}
          onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); void closeTab(t.id); } }}
          onDoubleClick={() => setRenaming(t.id)}
        >
          {renaming === t.id ? (
            <input
              autoFocus
              className="ptab-rename"
              defaultValue={t.name}
              onClick={(e) => e.stopPropagation()}
              onBlur={(e) => { void renameProject(t.id, e.target.value); setRenaming(null); }}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur(); }}
            />
          ) : (
            <span className="ptab-name">{t.name || 'Untitled'}</span>
          )}
          <button className="ptab-x" title="Close tab (Alt+W). The project stays in Projects." onClick={(e) => { e.stopPropagation(); void closeTab(t.id); }}>×</button>
        </div>
      ))}
      <button className="ptab-new" title="New project (Alt+N)" onClick={() => set({ newOpen: true })}>+</button>
      <span className="grow" />
      {active && <button className="ptab-all" title="Open this project at full size in a new tab (hover states and animations work)" onClick={async () => { await flushActive(); window.open(`${location.pathname}#view=${active}`, '_blank'); }}>Full-size preview ↗</button>}
      <button className="ptab-all" onClick={() => set({ projectsOpen: true })}>All projects</button>
    </div>
  );
}
