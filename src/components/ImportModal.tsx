import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { importFromUrl } from '../importer/importer';
import { DEVICES } from './Inspector';
import { Check } from './controls';

const PROXY_KEY = 'ui-designer:proxy';
// Set at build time when a signed Firefox build has been released (see .github/workflows/release-extension.yml)
const FIREFOX_XPI = import.meta.env.VITE_FIREFOX_XPI as string | undefined;
const CHROME_STORE = import.meta.env.VITE_CHROME_STORE as string | undefined;

const isFirefox = typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent);

export function ImportModal() {
  const set = useStore((s) => s.set);
  const extension = useStore((s) => s.extension);
  const [url, setUrl] = useState('');
  const [width, setWidth] = useState(1440);
  const [shot, setShot] = useState(true);
  const [mode, setMode] = useState<'exact' | 'flow'>('exact');
  const [proxy, setProxy] = useState(() => localStorage.getItem(PROXY_KEY) ?? '');
  const [status, setStatus] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [howto, setHowto] = useState(false);
  const zip = (b: string) => new URL(`ui-designer-${b}.zip`, location.href).href;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !busy && set({ importOpen: false });
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [busy, set]);

  const go = async () => {
    if (!url.trim() || busy) return;
    localStorage.setItem(PROXY_KEY, proxy);
    setBusy(true);
    try {
      await importFromUrl(url, width, shot, proxy, (text) => setStatus({ text }), mode);
    } catch (e) {
      setStatus({ text: (e as Error).message || String(e), err: true });
    } finally {
      setBusy(false);
    }
  };

  const install = isFirefox
    ? FIREFOX_XPI ? { href: FIREFOX_XPI, label: 'Add to Firefox', oneClick: true } : { href: zip('firefox'), label: 'Download for Firefox', oneClick: false }
    : CHROME_STORE ? { href: CHROME_STORE, label: 'Add to Chrome', oneClick: true } : { href: zip('chrome'), label: 'Download for Chrome / Edge', oneClick: false };

  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && !busy && set({ importOpen: false })}>
      <div className="modal narrow">
        <header className="modal-h">
          <b>Import a website</b>
          <span className="dim">Turns a real page into an editable design, opened as a new project.</span>
          <span className="grow" />
          <button className="ibtn" onClick={() => !busy && set({ importOpen: false })} title="Close (Esc)">✕</button>
        </header>
        <div className="imp-body">
          <div className="imp-card">
            <h3>
              Browser extension
              {extension ? <span className="pill ok">Connected · v{extension}</span> : <span className="pill no">Not installed</span>}
            </h3>
            {extension ? (
              <p>
                You're set. Open any page and click the <b>ui designer</b> toolbar button, right-click → <b>Send page to ui designer</b>,
                or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd>. You get the page exactly as you see it, including pages built with
                JavaScript or behind a login, with a pixel-perfect screenshot. Link imports below also go through the extension.
              </p>
            ) : (
              <p>
                With the extension, one click on any open page imports it exactly as you see it, including logged-in and JavaScript-built
                pages, with a real screenshot. It also makes link imports reliable.
              </p>
            )}
            <div className="imp-row">
              {/* Firefox only shows its install prompt for a same-tab navigation to the .xpi (no target/rel), so no target here */}
              <a className="btn primary" href={install.href} target={install.oneClick && !isFirefox ? '_blank' : undefined} rel={install.oneClick && !isFirefox ? 'noreferrer' : undefined} onClick={() => !install.oneClick && setHowto(true)}>
                {extension ? 'Update' : install.label}
              </a>
              <a className="btn" href={zip(isFirefox ? 'chrome' : 'firefox')} onClick={() => setHowto(true)}>{isFirefox ? 'Chrome / Edge zip' : 'Firefox zip'}</a>
              {isFirefox && FIREFOX_XPI && <a className="btn" href={FIREFOX_XPI} download="ui-designer-firefox.xpi" onClick={() => setHowto(true)}>Download .xpi</a>}
              <button className="btn" onClick={() => setHowto(!howto)}>How to install</button>
            </div>
            {howto && (
              <ol>
                {isFirefox && FIREFOX_XPI ? (
                  <>
                    <li>Click <b>Add to Firefox</b>, then <b>Continue to Installation</b> → <b>Add</b>.</li>
                    <li>If Firefox only shows “prevented this site…” with an OK button: click <b>Download .xpi</b>, open <code>about:addons</code>, click the ⚙ gear → <b>Install Add-on From File…</b> and pick the file. You can also drag the file onto any Firefox window.</li>
                    <li>Reload this page. The badge above turns green.</li>
                  </>
                ) : isFirefox ? (
                  <>
                    <li>Unzip <code>ui-designer-firefox.zip</code>.</li>
                    <li>Open <code>about:debugging#/runtime/this-firefox</code> → <b>Load Temporary Add-on…</b> → pick <code>manifest.json</code>.</li>
                    <li>Temporary add-ons are removed when Firefox restarts. For a permanent one-click install, the repo can sign it with Mozilla for free (see README).</li>
                  </>
                ) : (
                  <>
                    <li>Unzip <code>ui-designer-chrome.zip</code> somewhere you'll keep it.</li>
                    <li>Open <code>chrome://extensions</code> (or <code>edge://extensions</code>) and turn on <b>Developer mode</b>.</li>
                    <li>Click <b>Load unpacked</b> and pick the unzipped folder. Pin the ui designer icon to your toolbar.</li>
                    <li>Reload this page. The badge above turns green.</li>
                  </>
                )}
              </ol>
            )}
          </div>

          <div className="imp-card">
            <h3>From a link</h3>
            <div className="imp-row">
              <input className="txt" autoFocus placeholder="https://example.com" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} disabled={busy} />
              <select className="sel" value={width} onChange={(e) => setWidth(+e.target.value)} disabled={busy}>
                {DEVICES.map((d) => <option key={d.label} value={d.w}>{d.label} · {d.w}</option>)}
              </select>
              <button className="btn primary" onClick={go} disabled={busy || !url.trim()}>{busy ? 'Importing…' : 'Import'}</button>
            </div>
            <div className="imp-row">
              <div className="seg">
                <button className={mode === 'exact' ? 'on' : ''} onClick={() => setMode('exact')} title="Every element keeps its exact position, size and font. Edit by moving things freely.">Exact copy</button>
                <button className={mode === 'flow' ? 'on' : ''} onClick={() => setMode('flow')} title="Converted to flex/grid layouts that reflow when you edit. Less exact.">Editable layout</button>
              </div>
              <span className="dim">{mode === 'exact' ? 'Pixel-faithful: exact positions, real web fonts.' : 'Reflowing flex/grid layout; some drift.'}</span>
            </div>
            <Check checked={shot} onChange={setShot} label="Add a reference screenshot (via image.thum.io; public pages only)" />
            <p>
              Imports the whole page, measured at the chosen width. Scripts are stripped for safety, so pages that build themselves with
              JavaScript may come out empty. Use the extension's toolbar button on the open page for those.
            </p>
            {!extension && (
              <div className="imp-row">
                <input className="txt mono" placeholder="Optional own proxy, e.g. https://my-proxy.workers.dev/?url={url}" value={proxy} onChange={(e) => setProxy(e.target.value)} disabled={busy} />
                <span className="dim">Without the extension, pages are fetched directly when the site allows it, otherwise through {proxy.includes('{url}') ? 'your proxy, then ' : ''}api.allorigins.win or r.jina.ai.</span>
              </div>
            )}
            {status && <p className={'imp-status' + (status.err ? ' err' : '')}>{status.text}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
