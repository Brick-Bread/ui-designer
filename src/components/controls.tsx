import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../store';
import { tokenColor } from '../color';

export function Section({ title, children, defaultOpen = true, right }: { title: string; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="sec">
      <header className="sec-h" onClick={() => setOpen(!open)}>
        <span className={'caret' + (open ? ' open' : '')} />
        <span className="sec-t">{title}</span>
        <span className="sec-r" onClick={(e) => e.stopPropagation()}>{right}</span>
      </header>
      {open && <div className="sec-b">{children}</div>}
    </section>
  );
}

export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="row">
      <span className="row-l" title={hint}>{label}</span>
      <div className="row-c">{children}</div>
    </div>
  );
}

export function Num({ value, onChange, step = 1, min, max, placeholder, suffix, width }: {
  value: number | undefined; onChange: (v: number | undefined) => void; step?: number; min?: number; max?: number;
  placeholder?: string; suffix?: string; width?: number;
}) {
  const [s, setS] = useState(value == null ? '' : String(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setS(value == null ? '' : String(value)); }, [value]);
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  const commit = (str: string) => {
    setS(str);
    if (str.trim() === '') return onChange(undefined);
    const n = parseFloat(str);
    if (!isNaN(n)) onChange(clamp(n));
  };
  return (
    <span className="num" style={width ? { width } : undefined}>
      <input
        value={s}
        placeholder={placeholder}
        inputMode="decimal"
        onFocus={() => (focused.current = true)}
        onBlur={() => { focused.current = false; setS(value == null ? '' : String(value)); }}
        onChange={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const k = (e.shiftKey ? 10 : 1) * step * (e.key === 'ArrowUp' ? 1 : -1);
            const n = clamp(+(((value ?? 0) + k).toFixed(4)));
            setS(String(n));
            onChange(n);
          }
        }}
      />
      {suffix && <i>{suffix}</i>}
    </span>
  );
}

export function Txt({ value, onChange, placeholder, list, mono, onCommit }: {
  value: string | undefined; onChange?: (v: string) => void; placeholder?: string; list?: string[]; mono?: boolean; onCommit?: (v: string) => void;
}) {
  const id = useId();
  const [local, setLocal] = useState(value ?? '');
  useEffect(() => setLocal(value ?? ''), [value]);
  return (
    <>
      <input
        className={'txt' + (mono ? ' mono' : '')}
        value={onCommit ? local : value ?? ''}
        placeholder={placeholder}
        list={list ? id : undefined}
        onChange={(e) => (onCommit ? setLocal(e.target.value) : onChange?.(e.target.value))}
        onBlur={() => onCommit && local !== (value ?? '') && onCommit(local)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {list && <datalist id={id}>{list.map((o) => <option key={o} value={o} />)}</datalist>}
    </>
  );
}

export function Area({ value, onChange, placeholder, rows = 3, mono }: { value: string | undefined; onChange: (v: string) => void; placeholder?: string; rows?: number; mono?: boolean }) {
  return <textarea className={'area' + (mono ? ' mono' : '')} rows={rows} value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} spellCheck={false} />;
}

export function Sel<T extends string>({ value, onChange, options }: { value: T | undefined; onChange: (v: T) => void; options: (T | { value: T; label: string })[] }) {
  return (
    <select className="sel" value={value ?? ''} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        const l = typeof o === 'string' ? o : o.label;
        return <option key={v} value={v}>{l}</option>;
      })}
    </select>
  );
}

export function Seg<T extends string>({ value, onChange, options }: { value: T | undefined; onChange: (v: T) => void; options: { value: T; label: ReactNode; title?: string }[] }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.value} title={o.title} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** Swatch preview for any color/gradient string, resolving $tokens. */
export function previewPaint(v: string | undefined) {
  if (!v) return 'transparent';
  const t = useStore.getState().design.tokens;
  return v.replace(/\$([a-zA-Z0-9-]+)/g, (m) => tokenColor(m, t) ?? 'transparent');
}

const toHex = (v: string | undefined) => {
  const t = useStore.getState().design.tokens;
  const r = tokenColor(v, t) ?? '';
  return /^#[0-9a-fA-F]{6}$/.test(r) ? r : /^#[0-9a-fA-F]{3}$/.test(r) ? '#' + r.slice(1).split('').map((c) => c + c).join('') : '#888888';
};

export function ColorInput({ value, onChange, allowNone = true }: { value: string | undefined; onChange: (v: string | undefined) => void; allowNone?: boolean }) {
  const tokens = useStore((s) => s.design.tokens.colors);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <div className="color" ref={ref}>
      <button className="swatch" style={{ background: previewPaint(value) }} onClick={() => setOpen(!open)} title="Pick token or custom color" />
      <input className="txt mono" value={value ?? ''} placeholder="none" onChange={(e) => onChange(e.target.value || undefined)} spellCheck={false} />
      {open && (
        <div className="pop">
          <div className="pop-t">Tokens</div>
          <div className="chips">
            {tokens.map((c) => (
              <button key={c.name} className={'chip' + (value === '$' + c.name ? ' on' : '')} onClick={() => { onChange('$' + c.name); setOpen(false); }}>
                <span style={{ background: c.value }} />{c.name}
              </button>
            ))}
          </div>
          <div className="pop-t">Custom</div>
          <div className="pop-row">
            <input type="color" value={toHex(value)} onChange={(e) => onChange(e.target.value)} />
            <button className="btn sm" onClick={() => onChange('transparent')}>Transparent</button>
            {allowNone && <button className="btn sm" onClick={() => { onChange(undefined); setOpen(false); }}>None</button>}
          </div>
          <div className="pop-hint">Gradients work too: <code>linear-gradient(180deg, $surface, $bg)</code></div>
        </div>
      )}
    </div>
  );
}

export function Icon({ d, size = 14 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
