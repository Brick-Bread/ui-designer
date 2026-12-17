// Multi-project support: projects persist in IndexedDB; open ones show as tabs, each with its own undo history.
import { useStore } from './store';
import type { Design } from './types';
import { defaultMeta, designFromTemplate } from './defaults';
import { uid } from './tree';

export interface ProjectRecord { id: string; design: Design; createdAt: number; updatedAt: number }
export interface Tab { id: string; name: string }

const LEGACY_KEY = 'ui-designer:design:v1';
const DB_NAME = 'ui-designer';

// ───────── IndexedDB (tiny promise wrapper) ─────────
let dbp: Promise<IDBDatabase> | null = null;
function db() {
  return (dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('projects', { keyPath: 'id' });
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}
async function run<T>(store: 'projects' | 'meta', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
const getProject = (id: string) => run<ProjectRecord | undefined>('projects', 'readonly', (s) => s.get(id));
const putProject = (p: ProjectRecord) => run('projects', 'readwrite', (s) => s.put(p));
const delProject = (id: string) => run('projects', 'readwrite', (s) => s.delete(id));
export const loadDesign = async (id: string) => { const p = await getProject(id); return p ? normalize(p.design) : null; };
export const listProjects = async () =>
  (await run<ProjectRecord[]>('projects', 'readonly', (s) => s.getAll())).sort((a, b) => b.updatedAt - a.updatedAt);

const saveSession = () => {
  const { tabs, projectId } = useStore.getState();
  return run('meta', 'readwrite', (s) => s.put({ tabs: tabs.map((t) => t.id), active: projectId }, 'session')).catch(() => {});
};

// ───────── In-memory state for open tabs ─────────
interface Open { design: Design; past: Design[]; future: Design[] }
const open = new Map<string, Open>();
const created = new Map<string, number>();

const normalize = (d: Design): Design => ({ ...d, meta: { ...defaultMeta(), ...d.meta } });

/** Stash the active project's design + history, then load another one into the store. */
function activate(id: string) {
  const st = useStore.getState();
  if (st.projectId && open.has(st.projectId)) open.set(st.projectId, { design: st.design, past: st.past, future: st.future });
  const o = open.get(id)!;
  useStore.setState({
    projectId: id, design: o.design, past: o.past, future: o.future, lastRecord: 0,
    selectedId: null, selectedAnimId: null, editingTextId: null, hoverId: null, scrubTime: null,
    mode: 'edit', fitRequest: Date.now(), home: false,
  });
  void saveSession();
}

export async function initProjects() {
  try {
    // One-time migration from the single-design localStorage era
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      try {
        const d = JSON.parse(legacy) as Design;
        if (d?.version === 1 && Array.isArray(d.nodes) && d.tokens && d.artboard) {
          const now = Date.now();
          const id = uid('p');
          await putProject({ id, design: normalize(d), createdAt: now, updatedAt: now });
          await run('meta', 'readwrite', (s) => s.put({ tabs: [id], active: id }, 'session'));
        }
      } catch { /* ignore corrupt legacy data */ }
      localStorage.removeItem(LEGACY_KEY);
    }

    const session = await run<{ tabs: string[]; active: string } | undefined>('meta', 'readonly', (s) => s.get('session'));
    const tabs: Tab[] = [];
    for (const id of session?.tabs ?? []) {
      const p = await getProject(id);
      if (!p) continue;
      open.set(id, { design: normalize(p.design), past: [], future: [] });
      created.set(id, p.createdAt);
      tabs.push({ id, name: p.design.name });
    }
    if (!tabs.length) {
      const all = await listProjects();
      if (all.length) {
        useStore.setState({ tabs: [], home: true });
        return;
      }
      await createProject(designFromTemplate('hero'));
      return;
    }
    useStore.setState({ tabs });
    activate(tabs.some((t) => t.id === session?.active) ? session!.active : tabs[0].id);
  } catch (e) {
    console.error('Project storage unavailable, running without persistence', e);
    useStore.setState({ saveError: true });
  }
}

export async function createProject(design: Design) {
  const id = uid('p');
  const now = Date.now();
  const d = normalize(design);
  open.set(id, { design: d, past: [], future: [] });
  created.set(id, now);
  useStore.setState((s) => ({ tabs: [...s.tabs, { id, name: d.name }] }));
  activate(id);
  await putProject({ id, design: d, createdAt: now, updatedAt: now }).catch(() => useStore.setState({ saveError: true }));
  return id;
}

export async function openProject(id: string) {
  const st = useStore.getState();
  if (!open.has(id)) {
    const p = await getProject(id);
    if (!p) return;
    open.set(id, { design: normalize(p.design), past: [], future: [] });
    created.set(id, p.createdAt);
    useStore.setState({ tabs: [...st.tabs, { id, name: p.design.name }] });
  }
  activate(id);
}

export function switchTab(id: string) {
  if (id !== useStore.getState().projectId && open.has(id)) activate(id);
}

export function cycleTab(dir: 1 | -1) {
  const { tabs, projectId } = useStore.getState();
  if (tabs.length < 2) return;
  const i = tabs.findIndex((t) => t.id === projectId);
  switchTab(tabs[(i + dir + tabs.length) % tabs.length].id);
}

export async function closeTab(id: string) {
  await flush(id);
  const { tabs, projectId } = useStore.getState();
  const i = tabs.findIndex((t) => t.id === id);
  const rest = tabs.filter((t) => t.id !== id);
  if (projectId === id) {
    const st = useStore.getState();
    open.set(id, { design: st.design, past: st.past, future: st.future });
  }
  open.delete(id);
  if (projectId === id) {
    if (rest.length) {
      useStore.setState({ tabs: rest, projectId: null });
      activate(rest[Math.min(i, rest.length - 1)].id);
    } else {
      useStore.setState({ tabs: [], projectId: null, home: true, selectedId: null });
      void saveSession();
    }
  } else {
    useStore.setState({ tabs: rest });
    void saveSession();
  }
}

export async function deleteProject(id: string) {
  if (open.has(id)) await closeTab(id);
  await delProject(id);
}

export async function duplicateProject(id: string) {
  await flush(id);
  const p = await getProject(id);
  if (!p) return;
  return createProject({ ...JSON.parse(JSON.stringify(p.design)), name: p.design.name + ' copy' });
}

export async function renameProject(id: string, name: string) {
  name = name.trim();
  if (!name) return;
  if (id === useStore.getState().projectId) {
    useStore.getState().update((d) => { d.name = name; }, { record: true });
    return;
  }
  const o = open.get(id);
  const p = await getProject(id);
  if (!p) return;
  p.design = { ...(o?.design ?? p.design), name };
  if (o) o.design = p.design;
  p.updatedAt = Date.now();
  await putProject(p);
  useStore.setState((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, name } : t)) }));
}

// ───────── Autosave ─────────
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const pendingSave = new Map<string, Design>();

async function write(id: string, design: Design) {
  try {
    await putProject({ id, design, createdAt: created.get(id) ?? Date.now(), updatedAt: Date.now() });
    if (useStore.getState().saveError) useStore.setState({ saveError: false });
  } catch {
    useStore.setState({ saveError: true });
  }
}
export const flushActive = async () => { const id = useStore.getState().projectId; if (id) await flush(id); };
async function flush(id: string) {
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.delete(id);
  const d = pendingSave.get(id);
  pendingSave.delete(id);
  if (d) await write(id, d);
}

useStore.subscribe((s, prev) => {
  if (!s.projectId || s.design === prev.design || s.projectId !== prev.projectId) return;
  const id = s.projectId;
  pendingSave.set(id, s.design);
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => void flush(id), 400));
  if (s.design.name !== prev.design.name) useStore.setState({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, name: s.design.name } : t)) });
});
window.addEventListener('beforeunload', () => { for (const id of [...pendingSave.keys()]) void flush(id); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') for (const id of [...pendingSave.keys()]) void flush(id); });
