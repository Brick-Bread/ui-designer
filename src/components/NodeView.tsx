import { memo, useEffect, useRef, useState, type RefObject } from 'react';
import type { UINode } from '../types';
import { useStore } from '../store';
import { cssMap, sanitizeHtml, toReact } from '../render';
import { runAnim } from '../animation';
import { ICONS } from '../icons';
import { findNode } from '../tree';

/** Drives WAAPI animations for a node: timeline scrubbing in edit mode, real triggers in preview. */
function useAnimations(ref: RefObject<HTMLElement | null>, node: UINode) {
  const mode = useStore((s) => s.mode);
  const previewKey = useStore((s) => s.previewKey);
  const scrubbing = useStore((s) => s.scrubTime != null);
  const selected = useStore((s) => s.selectedId === node.id);
  const key = JSON.stringify(node.animations);

  useEffect(() => {
    const el = ref.current;
    if (!el || !node.animations.length) return;
    const created: Animation[] = [];
    const cleanups: (() => void)[] = [];

    if (scrubbing) {
      node.animations
        .filter((a) => a.trigger === 'enter' || a.trigger === 'loop' || a.trigger === 'scroll' || selected)
        .forEach((a) => { const an = runAnim(el, a); if (an) { an.pause(); created.push(an); } });
      const apply = (t: number | null) => { if (t != null) created.forEach((an) => (an.currentTime = t)); };
      apply(useStore.getState().scrubTime);
      cleanups.push(useStore.subscribe((s, p) => { if (s.scrubTime !== p.scrubTime) apply(s.scrubTime); }));
    } else if (mode === 'preview') {
      for (const a of node.animations) {
        if (a.trigger === 'enter' || a.trigger === 'loop') { const an = runAnim(el, a); if (an) created.push(an); }
      }
      const scroll = node.animations.filter((a) => a.trigger === 'scroll');
      if (scroll.length) {
        const pending = scroll.map((a) => runAnim(el, a)).filter(Boolean) as Animation[];
        pending.forEach((p) => { p.pause(); p.currentTime = 0; created.push(p); });
        const io = new IntersectionObserver((es) => {
          if (es.some((e) => e.isIntersecting)) { pending.forEach((p) => p.play()); io.disconnect(); }
        }, { threshold: 0.2 });
        io.observe(el);
        cleanups.push(() => io.disconnect());
      }
      const bind = (trigger: 'hover' | 'press', on: string, off: string[]) => {
        const list = node.animations.filter((a) => a.trigger === trigger);
        if (!list.length) return;
        const running: (Animation | null)[] = [];
        const start = () => list.forEach((a, i) => {
          if (!running[i]) { running[i] = runAnim(el, a, { iterations: 1, direction: 'normal', delay: 0 }); if (running[i]) created.push(running[i]!); }
          const an = running[i];
          if (an) { an.playbackRate = 1; an.play(); }
        });
        const stop = () => running.forEach((an) => { if (an && (an.currentTime as number) > 0) { an.playbackRate = -1; an.play(); } });
        el.addEventListener(on, start);
        off.forEach((o) => el.addEventListener(o, stop));
        cleanups.push(() => { el.removeEventListener(on, start); off.forEach((o) => el.removeEventListener(o, stop)); });
      };
      bind('hover', 'pointerenter', ['pointerleave']);
      bind('press', 'pointerdown', ['pointerup', 'pointerleave']);
    }
    return () => { cleanups.forEach((f) => f()); created.forEach((a) => a.cancel()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, previewKey, scrubbing, selected, key]);
}

interface Props { node: UINode; isRoot: boolean; parentDir?: 'row' | 'column'; parentAbsolute?: boolean }

export const NodeView = memo(function NodeView({ node, isRoot, parentDir, parentAbsolute }: Props) {
  const ref = useRef<HTMLElement | null>(null);
  const mode = useStore((s) => s.mode);
  const editing = useStore((s) => s.editingTextId === node.id);
  const [toggled, setToggled] = useState<boolean | null>(null);
  useAnimations(ref, node);

  useEffect(() => {
    if (!editing || !ref.current) return;
    const el = ref.current;
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
  }, [editing]);

  if (node.hidden) return null;

  const style = toReact(cssMap(node, { isRoot, parentDir, parentAbsolute }));
  if (node.reference) style.pointerEvents = 'none';
  const setRef = (el: HTMLElement | null) => { ref.current = el; };
  const common = { 'data-node': node.id, style } as const;
  // html is sanitized on import and on every edit; sanitize again defensively at render time
  const rich = node.html != null ? { __html: sanitizeHtml(node.html) } : undefined;

  const commitText = () => {
    const el = ref.current;
    const st = useStore.getState();
    if (!el) return;
    const text = el.innerText.replace(/\n$/, '');
    const html = node.html != null ? sanitizeHtml(el.innerHTML) : undefined;
    st.update((d) => { const n = findNode(d.nodes, node.id); if (n) { n.text = text; if (html != null) n.html = html; } }, { record: true });
    st.set({ editingTextId: null });
  };
  const editProps = editing ? {
    contentEditable: true, suppressContentEditableWarning: true, onBlur: commitText,
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && node.type !== 'text')) { e.preventDefault(); (e.target as HTMLElement).blur(); }
    },
  } : {};

  switch (node.type) {
    case 'frame':
    case 'stack':
      return (
        <div ref={setRef} {...common}>
          {node.children.map((c) => <NodeView key={c.id} node={c} isRoot={false} parentDir={node.style.direction ?? 'column'} parentAbsolute={node.style.layout === 'absolute'} />)}
        </div>
      );
    case 'heading':
      return node.html != null ? <h2 ref={setRef} {...common} {...editProps} dangerouslySetInnerHTML={rich} /> : <h2 ref={setRef} {...common} {...editProps}>{node.text}</h2>;
    case 'text':
      return node.html != null ? <p ref={setRef} {...common} {...editProps} dangerouslySetInnerHTML={rich} /> : <p ref={setRef} {...common} {...editProps}>{node.text}</p>;
    case 'button':
      return node.html != null ? <div ref={setRef} role="button" {...common} {...editProps} dangerouslySetInnerHTML={rich} /> : <div ref={setRef} role="button" {...common} {...editProps}>{node.text}</div>;
    case 'badge':
      return node.html != null ? <span ref={setRef} {...common} {...editProps} dangerouslySetInnerHTML={rich} /> : <span ref={setRef} {...common} {...editProps}>{node.text}</span>;
    case 'avatar':
      return node.src
        ? <span ref={setRef} {...common}><img src={node.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} draggable={false} /></span>
        : <span ref={setRef} {...common} {...editProps}>{node.text}</span>;
    case 'input':
      return <input ref={setRef as (el: HTMLInputElement | null) => void} {...common} placeholder={node.placeholder} readOnly={mode === 'edit'} tabIndex={mode === 'edit' ? -1 : 0} />;
    case 'image':
      return node.src
        ? <img ref={setRef as (el: HTMLImageElement | null) => void} {...common} src={node.src} alt={node.name} draggable={false} />
        : <div ref={setRef} {...common} className="img-ph"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M4 5h16v14H4zM4 15l4.5-4.5 4 4 2.5-2.5L20 17" /><circle cx="15.5" cy="9" r="1.5" /></svg></div>;
    case 'divider':
      return <div ref={setRef} {...common} role="separator" />;
    case 'icon':
      return (
        <span ref={setRef} {...common}>
          <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <path d={ICONS[node.icon ?? ''] ?? ICONS['spark']} />
          </svg>
        </span>
      );
    case 'toggle': {
      const on = toggled ?? !!node.checked;
      return (
        <span ref={setRef} {...common} style={{ ...style, background: on ? 'currentColor' : style.background, transition: 'background var(--motion-base) var(--ease)', cursor: mode === 'preview' ? 'pointer' : undefined }}
          onClick={() => mode === 'preview' && setToggled(!on)}>
          <span className="tg-thumb" style={{ left: on ? 'calc(100% - 2px)' : '2px', translate: on ? '-100% 0' : '0 0' }} />
        </span>
      );
    }
  }
});
