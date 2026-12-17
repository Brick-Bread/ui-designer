import { useStore } from '../store';
import type { HoverStyle, NodeStyle, UINode } from '../types';
import { CONTAINER_TYPES, TEXT_TYPES, TYPO_TYPES } from '../types';
import { findNode, isFree } from '../tree';
import { measure } from '../actions';
import { deleteSelected, duplicateSelected, reorder, setNode, setStyle, wrapSelected } from '../actions';
import { Area, Check, ColorInput, Icon, Num, Row, Section, Sel, Seg, Txt } from './controls';
import { FONTS } from '../fonts';
import { ICON_NAMES, ICONS } from '../icons';
import { SCALE_STEPS } from '../render';

const DIM_OPTS = ['auto', 'fill', '100%'];
const RADIUS_OPTS = ['$sm', '$md', '$lg', '$full', '0'];
const SHADOW_OPTS = ['$sm', '$md', '$lg', 'none'];
const FONT_OPTS = ['$heading', '$body', '$mono', ...FONTS.map((f) => f.name)];
const SIZE_OPTS = SCALE_STEPS.map((s) => '$' + s);

export const DEVICES = [
  { label: 'Desktop', w: 1440, h: 900 },
  { label: 'Laptop', w: 1280, h: 800 },
  { label: 'Tablet', w: 834, h: 1112 },
  { label: 'Mobile', w: 390, h: 844 },
];

export function Inspector() {
  const selectedId = useStore((s) => s.selectedId);
  const node = useStore((s) => (s.selectedId ? findNode(s.design.nodes, s.selectedId) : null));
  const isRoot = useStore((s) => (s.selectedId ? isFree(s.design.nodes, s.selectedId) : false));
  if (!selectedId || !node) return <ArtboardSettings />;
  return <NodeInspector key={node.id} node={node} isRoot={isRoot} />;
}

function ArtboardSettings() {
  const design = useStore((s) => s.design);
  const update = useStore((s) => s.update);
  const a = design.artboard;
  return (
    <>
      <Section title="Document">
        <Row label="Name"><Txt value={design.name} onChange={(v) => update((d) => { d.name = v; })} /></Row>
      </Section>
      <Section title="Artboard">
        <div className="device-row">
          {DEVICES.map((dv) => (
            <button key={dv.label} className={'btn sm' + (a.width === dv.w ? ' on' : '')} onClick={() => { update((d) => { d.artboard.width = dv.w; d.artboard.height = dv.h; }, { record: true }); }}>
              {dv.label}<span className="dim"> {dv.w}</span>
            </button>
          ))}
        </div>
        <Row label="Size">
          <Num value={a.width} min={200} onChange={(v) => v && update((d) => { d.artboard.width = v; })} suffix="W" />
          <Num value={a.height} min={200} onChange={(v) => v && update((d) => { d.artboard.height = v; })} suffix="H" />
        </Row>
        <Row label="Fill"><ColorInput value={a.background} allowNone={false} onChange={(v) => update((d) => { d.artboard.background = v ?? '$bg'; })} /></Row>
      </Section>
      <div className="empty-hint">
        <p>Select something on the canvas to style it.</p>
        <p className="dim">Shortcuts: <kbd>⌘Z</kbd> undo · <kbd>⌘⇧Z</kbd> redo · <kbd>⌘D</kbd> duplicate · <kbd>⌘C</kbd>/<kbd>⌘V</kbd> copy/paste · <kbd>Del</kbd> delete · arrows nudge · <kbd>P</kbd> preview · <kbd>Esc</kbd> deselect · <kbd>Alt N</kbd> new project · <kbd>Alt W</kbd> close tab · <kbd>⌘/Ctrl Alt ←→</kbd> switch tabs</p>
      </div>
    </>
  );
}

function NodeInspector({ node, isRoot }: { node: UINode; isRoot: boolean }) {
  const s = node.style;
  const st = (p: Partial<NodeStyle>) => setStyle(node.id, p);
  const cont = CONTAINER_TYPES.includes(node.type);
  const typo = TYPO_TYPES.includes(node.type) || cont;
  const update = useStore((x) => x.update);
  const setHover = (p: Partial<HoverStyle>) => update((d) => {
    const n = findNode(d.nodes, node.id);
    if (!n) return;
    const h = { ...(n.hover ?? {}), ...p };
    for (const k of Object.keys(h) as (keyof HoverStyle)[]) if (h[k] === undefined || h[k] === '' as never) delete h[k];
    n.hover = Object.keys(h).length ? h : undefined;
  });
  const h = node.hover ?? {};

  return (
    <>
      <div className="insp-head">
        <input className="insp-name" value={node.name} onChange={(e) => setNode(node.id, { name: e.target.value })} />
        <span className="insp-type">{node.type}</span>
      </div>
      <div className="insp-actions">
        <button className="ibtn" title="Duplicate (⌘D)" onClick={duplicateSelected}><Icon d="M8 8h12v12H8zM4 16V4h12" /></button>
        <button className="ibtn" title="Wrap in group" onClick={wrapSelected}><Icon d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M8 9h8v6H8z" /></button>
        <button className="ibtn" title="Move back" onClick={() => reorder(-1)}><Icon d="M12 19V5M6 11l6-6 6 6" /></button>
        <button className="ibtn" title="Move forward" onClick={() => reorder(1)}><Icon d="M12 5v14M6 13l6 6 6-6" /></button>
        <span className="grow" />
        <button className="ibtn danger" title="Delete (Del)" onClick={deleteSelected}><Icon d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></button>
      </div>

      {(TEXT_TYPES.includes(node.type) || ['input', 'image', 'icon', 'toggle', 'avatar'].includes(node.type)) && (
        <Section title="Content">
          {TEXT_TYPES.includes(node.type) && <Area value={node.text} rows={node.type === 'text' ? 3 : 2} onChange={(v) => setNode(node.id, { text: v })} />}
          {node.type === 'input' && <Row label="Placeholder"><Txt value={node.placeholder} onChange={(v) => setNode(node.id, { placeholder: v })} /></Row>}
          {(node.type === 'image' || node.type === 'avatar') && <Row label="Image URL"><Txt value={node.src} placeholder="https://…" onChange={(v) => setNode(node.id, { src: v })} /></Row>}
          {node.type === 'icon' && (
            <div className="icon-grid">
              {ICON_NAMES.map((n) => (
                <button key={n} title={n} className={node.icon === n ? 'on' : ''} onClick={() => setNode(node.id, { icon: n })}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[n]} /></svg>
                </button>
              ))}
            </div>
          )}
          {node.type === 'toggle' && <Check checked={!!node.checked} onChange={(v) => setNode(node.id, { checked: v })} label="On" />}
        </Section>
      )}

      <Section title="Position & size">
        {isRoot && (
          <Row label="Position">
            <Num value={node.x} onChange={(v) => setNode(node.id, { x: v ?? 0 })} suffix="X" />
            <Num value={node.y} onChange={(v) => setNode(node.id, { y: v ?? 0 })} suffix="Y" />
          </Row>
        )}
        <Row label="Width"><Txt value={s.width} placeholder="auto" list={DIM_OPTS} onChange={(v) => st({ width: v })} /></Row>
        <Row label="Height"><Txt value={s.height} placeholder="auto" list={DIM_OPTS} onChange={(v) => st({ height: v })} /></Row>
        <Row label="Max width"><Txt value={s.maxWidth} placeholder="none" onChange={(v) => st({ maxWidth: v })} /></Row>
        <Row label="Min height"><Txt value={s.minHeight} placeholder="none" onChange={(v) => st({ minHeight: v })} /></Row>
        {!isRoot && (
          <Row label="Align self">
            <Sel value={s.alignSelf ?? 'auto'} onChange={(v) => st({ alignSelf: v === 'auto' ? undefined : v })} options={['auto', 'flex-start', 'center', 'flex-end', 'stretch', 'baseline']} />
          </Row>
        )}
        <Row label="Rotate / Z">
          <Num value={s.rotate} step={0.5} suffix="°" onChange={(v) => st({ rotate: v })} />
          <Num value={s.zIndex} suffix="z" onChange={(v) => st({ zIndex: v })} />
        </Row>
        <Row label="Opacity"><input type="range" min={0} max={1} step={0.01} value={s.opacity ?? 1} onChange={(e) => st({ opacity: +e.target.value === 1 ? undefined : +e.target.value })} /><span className="val">{Math.round((s.opacity ?? 1) * 100)}%</span></Row>
      </Section>

      {cont && (
        <Section title="Layout">
          <Row label="Mode" hint="Free: children keep exact x/y positions and can be dragged anywhere (imported sites use this).">
            <Seg value={s.layout === 'absolute' ? 'absolute' : 'flex'} onChange={(v) => {
              if (v === 'absolute') {
                // Freeze the current flex arrangement into exact positions
                const pr = measure(node.id);
                const el = document.querySelector(`.artboard [data-node="${node.id}"]`);
                const cs = el ? getComputedStyle(el) : null;
                const bl = cs ? parseFloat(cs.borderLeftWidth) || 0 : 0, bt = cs ? parseFloat(cs.borderTopWidth) || 0 : 0;
                const rects = node.children.map((c) => measure(c.id));
                update((d) => {
                  const n = findNode(d.nodes, node.id);
                  if (!n || !pr) return;
                  n.style.layout = 'absolute';
                  n.style.width = String(Math.round(pr.w));
                  n.style.height = String(Math.round(pr.h));
                  n.children.forEach((c, i) => {
                    const r = rects[i];
                    if (!r) return;
                    c.x = Math.round(r.x - pr.x - bl); c.y = Math.round(r.y - pr.y - bt);
                    c.style.width = String(Math.round(r.w));
                    if (c.type !== 'text' && c.type !== 'heading') c.style.height = String(Math.round(r.h));
                    delete c.style.alignSelf;
                  });
                }, { record: true });
              } else update((d) => { const n = findNode(d.nodes, node.id); if (n) delete n.style.layout; }, { record: true });
            }} options={[{ value: 'flex', label: 'Flex' }, { value: 'absolute', label: 'Free' }]} />
          </Row>
          {s.layout !== 'absolute' && <>
          <Row label="Direction">
            <Seg value={s.direction ?? 'column'} onChange={(v) => st({ direction: v })} options={[{ value: 'row', label: '→ Row' }, { value: 'column', label: '↓ Column' }]} />
          </Row>
          <Row label="Align">
            <Sel value={s.align ?? 'stretch'} onChange={(v) => st({ align: v })} options={['flex-start', 'center', 'flex-end', 'stretch', 'baseline']} />
          </Row>
          <Row label="Justify">
            <Sel value={s.justify ?? 'flex-start'} onChange={(v) => st({ justify: v })} options={['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly']} />
          </Row>
          <Row label="Gap"><Num value={s.gap} min={0} suffix="px" onChange={(v) => st({ gap: v })} /><Check checked={!!s.wrap} onChange={(v) => st({ wrap: v || undefined })} label="Wrap" /></Row>
          </>}
          <Row label="Clip"><Check checked={s.overflow === 'hidden'} onChange={(v) => st({ overflow: v ? 'hidden' : undefined })} label="Clip content" /></Row>
        </Section>
      )}
      <Section title="Spacing">
        <Row label="Padding" hint="1–4 values, like CSS: 24 · 12 20 · 8 16 12 16"><Txt value={s.padding} placeholder="0" mono onChange={(v) => st({ padding: v })} /></Row>
      </Section>

      <Section title="Fill, border & effects">
        <Row label="Fill"><ColorInput value={s.background} onChange={(v) => st({ background: v })} /></Row>
        <Row label="Border">
          <Num value={s.borderWidth} min={0} suffix="px" width={64} onChange={(v) => st({ borderWidth: v })} />
          <Sel value={s.borderStyle ?? 'solid'} onChange={(v) => st({ borderStyle: v })} options={['solid', 'dashed', 'dotted', 'none']} />
        </Row>
        {!!s.borderWidth && <Row label="Border color"><ColorInput value={s.borderColor} onChange={(v) => st({ borderColor: v })} /></Row>}
        <Row label="Radius" hint="Token ($sm…$full), px, or 4 corners: 4px 16px 16px 16px"><Txt value={s.radius} placeholder="0" list={RADIUS_OPTS} mono onChange={(v) => st({ radius: v })} /></Row>
        <Row label="Shadow" hint="Token or any box-shadow. $color refs allowed."><Txt value={s.shadow} placeholder="none" list={SHADOW_OPTS} mono onChange={(v) => st({ shadow: v })} /></Row>
        <Row label="Backdrop blur"><Num value={s.backdropBlur} min={0} suffix="px" onChange={(v) => st({ backdropBlur: v || undefined })} /></Row>
      </Section>

      {typo && (
        <Section title="Typography" defaultOpen={!cont}>
          <Row label="Font"><Txt value={s.fontFamily} placeholder="inherit" list={FONT_OPTS} onChange={(v) => st({ fontFamily: v })} /></Row>
          <Row label="Size / weight">
            <Txt value={s.fontSize} placeholder="inherit" list={SIZE_OPTS} mono onChange={(v) => st({ fontSize: v })} />
            <Sel value={String(s.fontWeight ?? '') as string} onChange={(v) => st({ fontWeight: v ? +v : undefined })} options={[{ value: '', label: '—' }, ...['300', '400', '500', '600', '700', '800'].map((w) => ({ value: w, label: w }))]} />
          </Row>
          <Row label="Line / tracking">
            <Num value={s.lineHeight} step={0.05} min={0.6} placeholder="lh" onChange={(v) => st({ lineHeight: v })} />
            <Num value={s.letterSpacing} step={0.005} suffix="em" onChange={(v) => st({ letterSpacing: v || undefined })} />
          </Row>
          <Row label="Color"><ColorInput value={s.color} onChange={(v) => st({ color: v })} /></Row>
          <Row label="Align">
            <Seg value={s.textAlign ?? 'left'} onChange={(v) => st({ textAlign: v === 'left' ? undefined : v })} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }]} />
          </Row>
          <Row label="Case / style">
            <Sel value={s.textTransform ?? 'none'} onChange={(v) => st({ textTransform: v === 'none' ? undefined : v })} options={['none', 'uppercase', 'lowercase', 'capitalize']} />
            <Check checked={s.fontStyle === 'italic'} onChange={(v) => st({ fontStyle: v ? 'italic' : undefined })} label="Italic" />
          </Row>
        </Section>
      )}

      <Section title="Hover state" defaultOpen={!!node.hover} right={<span className="dim">preview mode</span>}>
        <Row label="Fill"><ColorInput value={h.background} onChange={(v) => setHover({ background: v })} /></Row>
        <Row label="Text"><ColorInput value={h.color} onChange={(v) => setHover({ color: v })} /></Row>
        <Row label="Border"><ColorInput value={h.borderColor} onChange={(v) => setHover({ borderColor: v })} /></Row>
        <Row label="Shadow"><Txt value={h.shadow} list={SHADOW_OPTS} mono onChange={(v) => setHover({ shadow: v || undefined })} /></Row>
        <Row label="Lift / scale">
          <Num value={h.translateY} step={1} suffix="y" onChange={(v) => setHover({ translateY: v || undefined })} />
          <Num value={h.scale} step={0.01} suffix="×" onChange={(v) => setHover({ scale: v })} />
        </Row>
      </Section>

      <Section title="Custom CSS" defaultOpen={!!s.customCss}>
        <Area mono rows={4} value={s.customCss} placeholder={'border-bottom: 1px solid $line;\nmix-blend-mode: multiply;'} onChange={(v) => st({ customCss: v })} />
        <p className="tip">Any CSS declarations. <code>$token</code> resolves to the colour token. Applied last, so it wins.</p>
      </Section>
    </>
  );
}
