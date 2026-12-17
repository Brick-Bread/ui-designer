import { memo, useEffect, useRef, useState } from 'react';
import type { Design, UINode } from '../types';
import { fontFaceCss, resolveColor, toReact, tokenVars } from '../render';
import { NodeView } from './NodeView';
import { ensureFont } from '../actions';
import { tokenColor } from '../color';

const count = (ns: UINode[]): number => ns.reduce((n, x) => n + 1 + count(x.children), 0);

/** Live miniature of a design (top of the artboard, cropped to the given aspect). Renders lazily when scrolled into view. */
export const Mini = memo(function Mini({ design, width, aspect = 0.625 }: { design: Design; width: number; aspect?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    const f = design.tokens.fonts;
    [f.heading, f.body].forEach(ensureFont);
  }, [visible, design.tokens.fonts]);

  const W = design.artboard.width;
  const scale = width / W;
  const height = Math.round(width * aspect);
  const bg = tokenColor(design.artboard.background, design.tokens) ?? '#eee';
  const reference = design.nodes.find((n) => n.reference && n.src);
  const heavy = count(design.nodes) > 1200;

  return (
    <div ref={ref} className="mini" style={{ width, height, background: bg.startsWith('$') ? '#eee' : resolveColor(bg) }} aria-hidden>
      {visible && design.fonts?.length ? <style>{fontFaceCss(design.fonts)}</style> : null}
      {visible && (heavy ? (
        reference ? <img src={reference.src} alt="" style={{ width: '100%', display: 'block' }} /> : <div className="mini-heavy">{design.tokens.colors.slice(0, 6).map((c) => <i key={c.name} style={{ background: c.value }} />)}</div>
      ) : (
        <div className="mini-artboard" style={{ ...toReact(tokenVars(design.tokens)), width: W, minHeight: design.artboard.height, transform: `scale(${scale})`, background: resolveColor(design.artboard.background), color: 'var(--color-ink)', fontFamily: 'var(--font-body)' }}>
          {design.nodes.filter((n) => !n.reference).map((n) => <NodeView key={n.id} node={n} isRoot />)}
        </div>
      ))}
    </div>
  );
});
