import { useStore } from './store';
import type { NodeStyle, UINode } from './types';
import { cloneFresh, contains, findList, findNode, isContainer, isRootId, removeNode } from './tree';
import { makeNode } from './defaults';
import { googleFontUrl, primaryFont } from './fonts';

const S = () => useStore.getState();

/** Measured rect of a node relative to the artboard, in artboard px. */
export function measure(id: string) {
  const art = document.querySelector('.artboard');
  const el = art?.querySelector(`[data-node="${id}"]`);
  if (!art || !el) return null;
  const a = art.getBoundingClientRect(), b = el.getBoundingClientRect();
  const z = S().zoom;
  return { x: (b.left - a.left) / z, y: (b.top - a.top) / z, w: b.width / z, h: b.height / z };
}

let pasteOffset = 0;

export function insertNode(node: UINode, at?: { parentId?: string | null; x?: number; y?: number }) {
  const st = S();
  const sel = st.selectedId ? findNode(st.design.nodes, st.selectedId) : null;
  const parentId = at?.parentId !== undefined ? at.parentId : isContainer(sel) ? sel!.id : null;
  st.update((d) => {
    if (parentId) {
      const p = findNode(d.nodes, parentId);
      if (p) {
        if (p.style.layout === 'absolute') { node.x = Math.round(at?.x ?? 24); node.y = Math.round(at?.y ?? 24); if (node.style.width === 'fill') node.style.width = '320'; }
        p.children.push(node);
        return;
      }
    }
    pasteOffset = (pasteOffset + 24) % 240;
    node.x = Math.round(at?.x ?? d.artboard.width / 2 - 160 + pasteOffset);
    node.y = Math.round(at?.y ?? 120 + pasteOffset);
    if (node.style.width === 'fill') node.style.width = '320';
    d.nodes.push(node);
  }, { record: true });
  st.set({ selectedId: node.id, rightTab: st.rightTab === 'tokens' || st.rightTab === 'check' ? 'design' : st.rightTab });
}

export function deleteSelected() {
  const { selectedId, update, set } = S();
  if (!selectedId) return;
  update((d) => { removeNode(d.nodes, selectedId); }, { record: true });
  set({ selectedId: null, selectedAnimId: null });
}

export function duplicateSelected() {
  const { selectedId, design, update, set } = S();
  if (!selectedId) return;
  const n = findNode(design.nodes, selectedId);
  if (!n) return;
  const c = cloneFresh(n);
  const root = isRootId(design.nodes, selectedId);
  if (root) { c.x += 24; c.y += 24; }
  update((d) => {
    const r = findList(d.nodes, selectedId)!;
    r.list.splice(r.index + 1, 0, c);
  }, { record: true });
  set({ selectedId: c.id });
}

let clipboard: UINode | null = null;
export function copySelected() {
  const { selectedId, design } = S();
  const n = selectedId ? findNode(design.nodes, selectedId) : null;
  if (n) clipboard = JSON.parse(JSON.stringify(n));
}
export function paste() {
  if (!clipboard) return;
  const c = cloneFresh(clipboard);
  insertNode(c, isContainer(selectedNode()) ? undefined : { parentId: null, x: c.x + 24, y: c.y + 24 });
}

export function selectedNode() {
  const { selectedId, design } = S();
  return selectedId ? findNode(design.nodes, selectedId) : null;
}

export type DropPos = 'before' | 'after' | 'inside';

export function moveNode(id: string, targetId: string | null, pos: DropPos) {
  const { design, update } = S();
  const node = findNode(design.nodes, id);
  if (!node) return;
  if (targetId && (targetId === id || contains(node, targetId))) return;
  const wasRoot = isRootId(design.nodes, id);
  const rect = measure(id);
  update((d) => {
    const n = removeNode(d.nodes, id)!;
    let list: UINode[];
    let index: number;
    if (!targetId) { list = d.nodes; index = d.nodes.length; }
    else if (pos === 'inside') {
      const t = findNode(d.nodes, targetId)!;
      list = t.children; index = t.children.length;
    } else {
      const r = findList(d.nodes, targetId)!;
      list = r.list; index = r.index + (pos === 'after' ? 1 : 0);
    }
    const toRoot = list === d.nodes;
    if (toRoot && !wasRoot && rect) {
      n.x = Math.round(rect.x); n.y = Math.round(rect.y);
      if (!n.style.width || n.style.width === 'fill' || n.style.width === 'auto') n.style.width = String(Math.round(rect.w));
    }
    list.splice(index, 0, n);
  }, { record: true });
}

export function wrapSelected() {
  const { selectedId, design, update, set } = S();
  if (!selectedId) return;
  const n = findNode(design.nodes, selectedId);
  if (!n) return;
  const root = isRootId(design.nodes, selectedId);
  const wrapper = makeNode('stack', { name: 'Group', style: { direction: 'column', align: 'flex-start', gap: 8 } });
  update((d) => {
    const r = findList(d.nodes, selectedId)!;
    const taken = r.list[r.index];
    if (root) { wrapper.x = taken.x; wrapper.y = taken.y; taken.x = 0; taken.y = 0; }
    wrapper.children = [taken];
    r.list[r.index] = wrapper;
  }, { record: true });
  set({ selectedId: wrapper.id });
}

export function reorder(dir: 1 | -1) {
  const { selectedId, update } = S();
  if (!selectedId) return;
  update((d) => {
    const r = findList(d.nodes, selectedId);
    if (!r) return;
    const j = r.index + dir;
    if (j < 0 || j >= r.list.length) return;
    const [n] = r.list.splice(r.index, 1);
    r.list.splice(j, 0, n);
  }, { record: true });
}

export function setStyle(id: string, patch: Partial<NodeStyle>) {
  S().update((d) => {
    const n = findNode(d.nodes, id);
    if (!n) return;
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '') delete (n.style as Record<string, unknown>)[k];
      else (n.style as Record<string, unknown>)[k] = v;
    }
  });
}

export function setNode(id: string, patch: Partial<UINode>) {
  S().update((d) => {
    const n = findNode(d.nodes, id);
    if (n) Object.assign(n, patch);
  });
}

const loaded = new Set<string>();
export function ensureFont(full: string) {
  const name = full ? primaryFont(full) : '';
  if (!name || name.startsWith('$') || loaded.has(name)) return;
  if (/^(system-ui|-apple-system|blinkmacsystemfont|segoe ui|helvetica( neue)?|arial|georgia|times( new roman)?|courier( new)?|menlo|monaco|consolas|verdana|tahoma|sf pro.*|sans-serif|serif|monospace)$/i.test(name)) return;
  loaded.add(name);
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = googleFontUrl(name);
  document.head.appendChild(l);
}

export function download(name: string, text: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
