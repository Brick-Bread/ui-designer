import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import type { Meta } from '../types';
import { ANIM_LIBS, FRAMEWORKS, buildCss, buildPrompt, type Rects } from '../prompt';
import { runCheck } from '../humanity';
import { download, measure } from '../actions';
import { slug, walk } from '../tree';
import { Area, Check, Row, Sel, Txt } from './controls';
import { grade } from './CheckPanel';

type Tab = 'prompt' | 'css' | 'json';

export function PromptModal() {
  const design = useStore((s) => s.design);
  const update = useStore((s) => s.update);
  const set = useStore((s) => s.set);
  const [tab, setTab] = useState<Tab>('prompt');
  const [copied, setCopied] = useState(false);
  const [rects, setRects] = useState<Rects>({});
  const m = design.meta;
  const meta = (p: Partial<Meta>) => update((d) => { Object.assign(d.meta, p); });

  useEffect(() => {
    const r: Rects = {};
    walk(design.nodes, (n) => { const x = measure(n.id); if (x) r[n.id] = x; });
    setRects(r);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && set({ promptOpen: false });
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const check = useMemo(() => runCheck(design), [design]);
  const out = useMemo(() => {
    if (tab === 'css') return buildCss(design);
    if (tab === 'json') return JSON.stringify(design, null, 2);
    return buildPrompt(design, check.findings, rects);
  }, [tab, design, check, rects]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(out); } catch {
      const ta = document.createElement('textarea'); ta.value = out; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 1400);
  };
  const ext = tab === 'prompt' ? 'md' : tab;
  const g = grade(check.score);

  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && set({ promptOpen: false })}>
      <div className="modal">
        <header className="modal-h">
          <b>Claude prompt</b>
          <span className="dim">Everything Claude needs to rebuild this design exactly.</span>
          <span className="grow" />
          <button className="ibtn" onClick={() => set({ promptOpen: false })} title="Close (Esc)">✕</button>
        </header>
        <div className="modal-b">
          <div className="modal-form">
            <Row label="Build with"><Sel value={m.framework} onChange={(v) => meta({ framework: v })} options={FRAMEWORKS.map((f) => ({ value: f.id, label: f.label }))} /></Row>
            <Row label="Motion via"><Sel value={m.animLib} onChange={(v) => meta({ animLib: v })} options={ANIM_LIBS.map((f) => ({ value: f.id, label: f.label }))} /></Row>
            <div className="label">What is it?</div>
            <Area rows={2} value={m.intent} placeholder="Landing page for a research note-taking app" onChange={(v) => meta({ intent: v })} />
            <div className="label">Who is it for?</div>
            <Txt value={m.audience} placeholder="PhD students and journalists who cite a lot" onChange={(v) => meta({ audience: v })} />
            <div className="label">Personality</div>
            <Txt value={m.personality} placeholder="Calm, literate, a bit dry. Like a good librarian." onChange={(v) => meta({ personality: v })} />
            <div className="label">Responsive behaviour</div>
            <Area rows={3} value={m.responsive} onChange={(v) => meta({ responsive: v })} />
            <div className="label">Extra notes for Claude</div>
            <Area rows={3} value={m.notes} placeholder="Wire the sign-in form to a fake async submit with a loading state…" onChange={(v) => meta({ notes: v })} />
            <div className="label">Include</div>
            <Check checked={m.includeRules} onChange={(v) => meta({ includeRules: v })} label="Anti-AI-look hard rules" />
            <Check checked={m.includeCheck} onChange={(v) => meta({ includeCheck: v })} label={`Humanity check fixes (${check.findings.length})`} />
            <Check checked={m.includeCss} onChange={(v) => meta({ includeCss: v })} label="Reference CSS" />
            <Check checked={m.includeJson} onChange={(v) => meta({ includeJson: v })} label="Design JSON" />
            <div className={'mini-score tone-' + g.tone}>Humanity score <b>{check.score}</b> · {g.label}</div>
          </div>
          <div className="modal-out">
            <div className="out-tabs">
              <div className="seg">
                {(['prompt', 'css', 'json'] as Tab[]).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'prompt' ? 'Prompt' : t.toUpperCase()}</button>)}
              </div>
              <span className="dim mono">{out.length.toLocaleString()} chars · ~{Math.round(out.length / 4).toLocaleString()} tokens</span>
              <span className="grow" />
              <button className="btn sm" onClick={() => download(`${slug(design.name)}${tab === 'prompt' ? '-claude-prompt' : ''}.${ext}`, out)}>Download .{ext}</button>
              <button className="btn sm primary" onClick={copy}>{copied ? 'Copied ✓' : 'Copy'}</button>
            </div>
            {out.length > 200000 && <div className="out-warn">This is very large (~{Math.round(out.length / 4000)}k tokens). For imported pages, turn off the JSON and CSS, or delete the sections you don't need, before sending it to Claude.</div>}
            <pre className="out">{out}</pre>
          </div>
        </div>
      </div>
    </div>
  );
}
