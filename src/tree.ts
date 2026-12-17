import type { UINode } from './types';
import { CONTAINER_TYPES } from './types';

export const uid = (p = 'n') => p + '_' + Math.random().toString(36).slice(2, 8);

export function findNode(nodes: UINode[], id: string): UINode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    const c = findNode(n.children, id);
    if (c) return c;
  }
  return null;
}

export function findList(nodes: UINode[], id: string, parent: UINode | null = null):
  { list: UINode[]; index: number; parent: UINode | null } | null {
  const i = nodes.findIndex((n) => n.id === id);
  if (i >= 0) return { list: nodes, index: i, parent };
  for (const n of nodes) {
    const r = findList(n.children, id, n);
    if (r) return r;
  }
  return null;
}

export function pathTo(nodes: UINode[], id: string): UINode[] | null {
  for (const n of nodes) {
    if (n.id === id) return [n];
    const p = pathTo(n.children, id);
    if (p) return [n, ...p];
  }
  return null;
}

export const rootOf = (nodes: UINode[], id: string) => pathTo(nodes, id)?.[0] ?? null;
export const isRootId = (nodes: UINode[], id: string) => nodes.some((n) => n.id === id);
export const isContainer = (n: UINode | null | undefined) => !!n && CONTAINER_TYPES.includes(n.type);

export function removeNode(nodes: UINode[], id: string): UINode | null {
  const r = findList(nodes, id);
  if (!r) return null;
  return r.list.splice(r.index, 1)[0];
}

export function walk(nodes: UINode[], fn: (n: UINode, parents: UINode[]) => void, parents: UINode[] = []) {
  for (const n of nodes) {
    fn(n, parents);
    walk(n.children, fn, [...parents, n]);
  }
}

export function contains(node: UINode, id: string): boolean {
  return node.id === id || node.children.some((c) => contains(c, id));
}

export function cloneFresh(node: UINode): UINode {
  const c: UINode = JSON.parse(JSON.stringify(node));
  const re = (n: UINode) => {
    n.id = uid(n.type);
    n.animations.forEach((a) => (a.id = uid('a')));
    n.children.forEach(re);
  };
  re(c);
  return c;
}

export function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'el';
}
export const className = (n: UINode) => slug(n.name) + '-' + n.id.slice(-4);
