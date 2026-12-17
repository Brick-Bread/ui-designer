import { useEffect, useState } from 'react';
import type { Design } from '../types';
import { useStore } from '../store';
import { fontFaceCss, hoverCss, resolveColor, toReact, tokenVars } from '../render';
import { NodeView } from './NodeView';
import { ensureFont } from '../actions';
import { walk } from '../tree';

/** Full-size, chrome-free preview of one project (opened via #view=<projectId>). */
export function ViewPage({ load }: { load: () => Promise<Design | null> }) {
  const [design, setDesign] = useState<Design | null | undefined>(undefined);
  useEffect(() => {
    document.body.classList.add('view-page');
    load().then((d) => {
      if (d) {
        const own = new Set((d.fonts ?? []).map((f) => f.family.toLowerCase()));
        const want = (n: string) => !own.has(n.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase());
        [d.tokens.fonts.heading, d.tokens.fonts.body, d.tokens.fonts.mono].filter(want).forEach(ensureFont);
        walk(d.nodes, (n) => { if (n.style.fontFamily && want(n.style.fontFamily)) ensureFont(n.style.fontFamily); });
        useStore.setState({ mode: 'preview' });
        document.title = d.name + ' · preview';
      }
      setDesign(d);
    });
  }, [load]);
  if (design === undefined) return null;
  if (!design) return <p style={{ padding: 40 }}>Project not found in this browser.</p>;
  const { width, height, background } = design.artboard;
  return (
    <>
      <style>{fontFaceCss(design.fonts)}</style>
      <style>{hoverCss(design, '.artboard.is-preview')}</style>
      <div className="artboard is-preview view-artboard" style={{ ...toReact(tokenVars(design.tokens)), width, minHeight: height, background: resolveColor(background), color: 'var(--color-ink)', fontFamily: 'var(--font-body)' }}>
        {design.nodes.filter((n) => !n.reference && !n.hidden).map((n) => <NodeView key={n.id} node={n} isRoot />)}
      </div>
    </>
  );
}
