import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { TEMPLATES, THEMES, designFromTemplate } from '../defaults';
import { createProject } from '../projects';
import { ensureFont } from '../actions';
import { DEVICES } from './Inspector';
import { Mini } from './Mini';

export function NewProjectModal() {
  const set = useStore((s) => s.set);
  const [name, setName] = useState('');
  const [device, setDevice] = useState(DEVICES[0].label);
  const [theme, setTheme] = useState(THEMES[0].name);
  const templates = useMemo(() => TEMPLATES.filter((t) => t.id !== 'blank').map((t) => ({ t, design: designFromTemplate(t.id) })), []);

  useEffect(() => {
    THEMES.forEach((t) => { ensureFont(t.tokens.fonts.heading); ensureFont(t.tokens.fonts.body); });
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && set({ newOpen: false });
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [set]);

  const blank = async () => {
    const d = designFromTemplate('blank', theme);
    const dv = DEVICES.find((x) => x.label === device)!;
    d.artboard.width = dv.w;
    d.artboard.height = dv.h;
    d.name = name.trim() || 'Untitled';
    await createProject(d);
    set({ newOpen: false, projectsOpen: false, leftTab: 'insert' });
  };
  const fromTemplate = async (id: string) => {
    await createProject(designFromTemplate(id));
    set({ newOpen: false, projectsOpen: false });
  };

  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && set({ newOpen: false })}>
      <div className="modal narrow new-modal">
        <header className="modal-h">
          <b>New project</b>
          <span className="grow" />
          <button className="ibtn" onClick={() => set({ newOpen: false })} title="Close (Esc)">✕</button>
        </header>
        <div className="imp-body">
          <div className="imp-card">
            <h3>Blank</h3>
            <div className="imp-row">
              <input className="txt" autoFocus placeholder="Untitled" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && blank()} />
              <div className="seg">
                {DEVICES.map((d) => <button key={d.label} className={device === d.label ? 'on' : ''} onClick={() => setDevice(d.label)}>{d.label}</button>)}
              </div>
            </div>
            <div className="theme-pick">
              {THEMES.map((t) => {
                const c = Object.fromEntries(t.tokens.colors.map((x) => [x.name, x.value]));
                return (
                  <button key={t.name} className={'tp' + (theme === t.name ? ' on' : '')} style={{ background: c.bg, color: c.ink }} onClick={() => setTheme(t.name)} title={t.blurb}>
                    <span style={{ fontFamily: `"${t.tokens.fonts.heading}"` }}>{t.name}</span>
                    <i style={{ background: c.accent }} />
                  </button>
                );
              })}
            </div>
            <div className="imp-row">
              <button className="btn primary" onClick={blank}>Create blank project</button>
              <span className="dim">Enter ↵</span>
            </div>
          </div>

          <div className="imp-card">
            <h3>From a template</h3>
            <div className="tpl-grid">
              {templates.map(({ t, design }) => (
                <button key={t.id} className="tpl-card" onClick={() => fromTemplate(t.id)}>
                  <Mini design={design} width={196} />
                  <b>{t.name}</b>
                  <span className="dim">{t.theme}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="imp-card">
            <h3>From somewhere else</h3>
            <div className="imp-row">
              <button className="btn" onClick={() => set({ newOpen: false, importOpen: true })}>Import a website…</button>
              <button className="btn" onClick={() => document.getElementById('open-file-input')?.click()}>Open a .uidesign.json file…</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
