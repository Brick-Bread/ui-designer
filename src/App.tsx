import { useEffect, useMemo } from 'react';
import { useStore, type RightTab } from './store';
import { TopBar } from './components/TopBar';
import { LeftPanel } from './components/LeftPanel';
import { Canvas } from './components/Canvas';
import { Inspector } from './components/Inspector';
import { AnimatePanel } from './components/AnimatePanel';
import { TokensPanel } from './components/TokensPanel';
import { CheckPanel } from './components/CheckPanel';
import { Timeline } from './components/Timeline';
import { PromptModal } from './components/PromptModal';
import { ImportModal } from './components/ImportModal';
import { copySelected, deleteSelected, duplicateSelected, ensureFont, paste } from './actions';
import { findNode, isRootId, walk } from './tree';
import { runCheck } from './humanity';

function useFonts() {
  const design = useStore((s) => s.design);
  useEffect(() => {
    const f = design.tokens.fonts;
    [f.heading, f.body, f.mono].forEach(ensureFont);
    walk(design.nodes, (n) => n.style.fontFamily && ensureFont(n.style.fontFamily));
  }, [design]);
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable="true"]')) return;
      const st = useStore.getState();
      if (st.promptOpen || st.importOpen) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); st.redo(); return; }
      if (mod && k === 'd') { e.preventDefault(); duplicateSelected(); return; }
      if (mod && k === 'c') { copySelected(); return; }
      if (mod && k === 'v') { e.preventDefault(); paste(); return; }
      if (mod) return;
      if (k === 'escape') { st.set(st.mode === 'preview' ? { mode: 'edit' } : { selectedId: null, selectedAnimId: null }); return; }
      if (k === 'p') { st.set({ mode: st.mode === 'edit' ? 'preview' : 'edit', selectedId: null, scrubTime: null }); return; }
      if (k === 'delete' || k === 'backspace') { e.preventDefault(); deleteSelected(); return; }
      if (k === 'enter' && st.selectedId) {
        const n = findNode(st.design.nodes, st.selectedId);
        if (n?.text != null) { e.preventDefault(); st.set({ editingTextId: n.id }); }
        return;
      }
      if (k.startsWith('arrow') && st.selectedId && isRootId(st.design.nodes, st.selectedId)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0;
        const dy = k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0;
        st.update((d) => { const n = findNode(d.nodes, st.selectedId!); if (n) { n.x += dx; n.y += dy; } });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

const RIGHT_TABS: { id: RightTab; label: string }[] = [
  { id: 'design', label: 'Design' },
  { id: 'animate', label: 'Animate' },
  { id: 'tokens', label: 'Tokens' },
  { id: 'check', label: 'Check' },
];

function RightPanel() {
  const tab = useStore((s) => s.rightTab);
  const set = useStore((s) => s.set);
  const design = useStore((s) => s.design);
  const score = useMemo(() => runCheck(design).score, [design]);
  return (
    <aside className="panel right">
      <div className="tabs">
        {RIGHT_TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => set({ rightTab: t.id })}>
            {t.label}{t.id === 'check' && <span className={'tab-score ' + (score >= 78 ? 'good' : score >= 60 ? 'meh' : 'bad')}>{score}</span>}
          </button>
        ))}
      </div>
      <div className="panel-body">
        {tab === 'design' && <Inspector />}
        {tab === 'animate' && <AnimatePanel />}
        {tab === 'tokens' && <TokensPanel />}
        {tab === 'check' && <CheckPanel />}
      </div>
    </aside>
  );
}

export default function App() {
  useFonts();
  useShortcuts();
  const promptOpen = useStore((s) => s.promptOpen);
  const importOpen = useStore((s) => s.importOpen);
  const toastMsg = useStore((s) => s.toast);
  const mode = useStore((s) => s.mode);
  return (
    <div className={'app mode-' + mode}>
      <TopBar />
      <div className="main">
        <LeftPanel />
        <div className="center">
          <Canvas />
          <Timeline />
        </div>
        <RightPanel />
      </div>
      {promptOpen && <PromptModal />}
      {importOpen && <ImportModal />}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
  );
}
