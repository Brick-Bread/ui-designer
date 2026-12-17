import { create } from 'zustand';
import { produce, type Draft } from 'immer';
import type { Design } from './types';
import { designFromTemplate, defaultMeta } from './defaults';

const KEY = 'ui-designer:design:v1';

function load(): Design {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as Design;
      if (d && d.version === 1 && Array.isArray(d.nodes)) return { ...d, meta: { ...defaultMeta(), ...d.meta } };
    }
  } catch { /* corrupted storage — start fresh */ }
  return designFromTemplate('hero');
}

export type LeftTab = 'insert' | 'layers' | 'presets';
export type RightTab = 'design' | 'animate' | 'tokens' | 'check';

interface State {
  design: Design;
  selectedId: string | null;
  hoverId: string | null;
  editingTextId: string | null;
  selectedAnimId: string | null;
  past: Design[];
  future: Design[];
  lastRecord: number;
  mode: 'edit' | 'preview';
  previewKey: number;
  zoom: number;
  snap: boolean;
  scrubTime: number | null;
  leftTab: LeftTab;
  rightTab: RightTab;
  promptOpen: boolean;
  timelineOpen: boolean;
  fitRequest: number;
  playToken: number;
  importOpen: boolean;
  extension: string | null;
  toast: string | null;
  saveError: boolean;
  set: (p: Partial<State>) => void;
  /** record: true = always push history, false = never, 'coalesce' (default) = group rapid edits */
  update: (recipe: (d: Draft<Design>) => void, opts?: { record?: boolean | 'coalesce' }) => void;
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
  replaceDesign: (d: Design) => void;
}

export const useStore = create<State>((set, get) => ({
  design: load(),
  selectedId: null,
  hoverId: null,
  editingTextId: null,
  selectedAnimId: null,
  past: [],
  future: [],
  lastRecord: 0,
  mode: 'edit',
  previewKey: 0,
  zoom: 0.75,
  snap: true,
  scrubTime: null,
  leftTab: 'insert',
  rightTab: 'design',
  promptOpen: false,
  timelineOpen: true,
  fitRequest: 1,
  playToken: 0,
  importOpen: false,
  extension: null,
  toast: null,
  saveError: false,
  set: (p) => set(p),
  update: (recipe, opts = {}) => {
    const { design, past, lastRecord } = get();
    const next = produce(design, recipe);
    if (next === design) return;
    const record = opts.record ?? 'coalesce';
    const now = Date.now();
    const push = record === true || (record === 'coalesce' && now - lastRecord > 600);
    set({
      design: next,
      past: push ? [...past.slice(-99), design] : past,
      future: push || record !== false ? [] : get().future,
      lastRecord: record === false ? lastRecord : now,
    });
  },
  checkpoint: () => {
    const { design, past } = get();
    set({ past: [...past.slice(-99), design], future: [], lastRecord: Date.now() });
  },
  undo: () => {
    const { past, design, future } = get();
    if (!past.length) return;
    set({ design: past[past.length - 1], past: past.slice(0, -1), future: [design, ...future], lastRecord: 0 });
  },
  redo: () => {
    const { past, design, future } = get();
    if (!future.length) return;
    set({ design: future[0], future: future.slice(1), past: [...past, design], lastRecord: 0 });
  },
  replaceDesign: (d) => {
    const { design, past } = get();
    set({ design: d, past: [...past.slice(-99), design], future: [], selectedId: null, selectedAnimId: null, lastRecord: 0 });
  },
}));

// Autosave (debounced)
let t: ReturnType<typeof setTimeout> | undefined;
useStore.subscribe((s, prev) => {
  if (s.design === prev.design) return;
  clearTimeout(t);
  t = setTimeout(() => {
    let ok = true;
    try { localStorage.setItem(KEY, JSON.stringify(s.design)); } catch { ok = false; /* quota exceeded */ }
    if (useStore.getState().saveError === ok) useStore.setState({ saveError: !ok });
  }, 400);
});
