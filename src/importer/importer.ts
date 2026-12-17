import grabSrc from './grab.js?raw';
import { useStore } from '../store';
import { isPayload, payloadToDesign, type Payload } from './convert';
import { createProject } from '../projects';

type Grab = (doc: Document, win: Window, opts?: { url?: string; maxNodes?: number }) => Payload;
let grabFn: Grab | null = null;
const grab = (): Grab => (grabFn ??= new Function(grabSrc + '\nreturn uiGrab;')() as Grab);

// ───────── Browser-extension bridge ─────────
// The extension's content script posts messages into this window; we only accept ones from this window itself.

const pending = new Map<string, { resolve: (v: { text: string; finalUrl: string }) => void; reject: (e: Error) => void }>();

let importId: string | null = null;

export function initBridge() {
  const m = location.hash.match(/^#import=([\w-]{8,64})$/);
  if (m) importId = m[1];
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || typeof e.data !== 'object') return;
    const d = e.data as Record<string, unknown>;
    if (d.type === 'uid-extension-ready') {
      useStore.getState().set({ extension: String(d.version ?? '?') });
    } else if (d.type === 'uid-fetch-result' && typeof d.id === 'string') {
      const p = pending.get(d.id);
      if (!p) return;
      pending.delete(d.id);
      if (d.ok && typeof d.text === 'string') p.resolve({ text: d.text, finalUrl: String(d.finalUrl ?? '') });
      else p.reject(new Error(d.status ? `The site answered HTTP ${d.status}` : String(d.error ?? 'Request failed')));
    } else if (d.type === 'uid-import' && importId) {
      importId = null; // accept exactly one import per opened tab
      if (isPayload(d.payload)) void importPayload(d.payload, { screenshot: true });
      else toast('Received page data, but it was not in a format I understand.');
    }
  });
  const ping = () => window.postMessage({ type: 'uid-ping', importId }, location.origin);
  [0, 300, 1000, 2500, 5000, 9000].forEach((t) => setTimeout(ping, t));
  if (importId) {
    toast('Waiting for the page from the browser extension…', 0);
    history.replaceState(null, '', location.pathname + location.search);
    setTimeout(() => {
      const st = useStore.getState();
      if (!st.extension && st.toast?.startsWith('Waiting')) toast('The extension did not respond. Is the ui designer extension installed and enabled?');
    }, 6000);
  }
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string, ms = 5000) {
  clearTimeout(toastTimer);
  useStore.getState().set({ toast: msg });
  if (ms) toastTimer = setTimeout(() => useStore.getState().set({ toast: null }), ms);
}

function bridgeFetch(url: string) {
  return new Promise<{ text: string; finalUrl: string }>((resolve, reject) => {
    const id = Math.random().toString(36).slice(2);
    pending.set(id, { resolve, reject });
    window.postMessage({ type: 'uid-fetch', id, url }, location.origin);
    setTimeout(() => { if (pending.delete(id)) reject(new Error('The extension did not answer in time')); }, 35000);
  });
}

// ───────── Link import ─────────

export const PUBLIC_PROXIES = ['https://api.allorigins.win/raw?url={url}'];

async function proxyFetch(template: string, url: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(template.replace('{url}', encodeURIComponent(url)), { signal: ctrl.signal });
    if (!res.ok) throw new Error(`proxy answered HTTP ${res.status}`);
    const text = await res.text();
    if (!/<(html|body|div|head)/i.test(text)) throw new Error('proxy did not return HTML');
    return text;
  } finally { clearTimeout(t); }
}

export async function fetchHtml(url: string, customProxy: string, onStatus: (s: string) => void): Promise<{ html: string; finalUrl: string }> {
  if (useStore.getState().extension) {
    onStatus('Fetching through the extension…');
    const r = await bridgeFetch(url);
    return { html: r.text, finalUrl: r.finalUrl || url };
  }
  const list = [...(customProxy.includes('{url}') ? [customProxy] : []), ...PUBLIC_PROXIES];
  let last: Error | null = null;
  for (const tpl of list) {
    try {
      onStatus(`Fetching through ${new URL(tpl.replace('{url}', '')).hostname}…`);
      return { html: await proxyFetch(tpl, url), finalUrl: url };
    } catch (e) { last = e as Error; }
  }
  throw new Error(`Could not fetch the page (${last?.message ?? 'no proxy'}). Install the extension for reliable imports.`);
}

/** Render fetched HTML in an invisible, script-free, same-origin iframe and serialize it. */
export async function renderAndGrab(html: string, url: string, width: number): Promise<Payload> {
  const clean = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<meta[^>]+http-equiv[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/(<head[^>]*>)/i, `$1<base href="${url.replace(/"/g, '&quot;')}">`)
    // lazy images: promote data-src so the serializer sees real URLs
    .replace(/<img\b([^>]*?)\sloading=["']?lazy["']?/gi, '<img$1');
  const withBase = /<base /i.test(clean) ? clean : `<base href="${url.replace(/"/g, '&quot;')}">` + clean;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.setAttribute('aria-hidden', 'true');
  Object.assign(iframe.style, { position: 'fixed', left: '-20000px', top: '0', width: width + 'px', height: '900px', border: '0', opacity: '0', pointerEvents: 'none' });
  document.body.appendChild(iframe);
  try {
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      iframe.addEventListener('load', done, { once: true });
      setTimeout(done, 20000);
      iframe.srcdoc = withBase;
    });
    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win || !doc.body) throw new Error('Could not render the page');
    try { await Promise.race([doc.fonts.ready, new Promise((r) => setTimeout(r, 4000))]); } catch { /* ignore */ }
    await new Promise((r) => setTimeout(r, 300));
    const p = grab()(doc, win, { url });
    if (p.count === 0) throw new Error('The page came out empty. It probably builds itself with JavaScript. Open it and use the extension menu instead.');
    return p;
  } finally {
    iframe.remove();
  }
}

export const screenshotUrl = (url: string, width: number) => `https://image.thum.io/get/width/${width}/fullpage/noanimate/${url}`;

function imageHeight(src: string, width: number): Promise<number | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const t = setTimeout(() => resolve(null), 45000);
    img.onload = () => { clearTimeout(t); resolve(img.naturalWidth ? (img.naturalHeight * width) / img.naturalWidth : null); };
    img.onerror = () => { clearTimeout(t); resolve(null); };
    img.src = src;
  });
}

export async function importPayload(p: Payload, opts: { screenshot: boolean }, onStatus: (s: string) => void = (s) => toast(s, 0)) {
  let shot: { src: string; height: number } | null = null;
  if (opts.screenshot) {
    const src = p.screenshot || (/^https?:/.test(p.url) ? screenshotUrl(p.url, Math.round(p.width)) : null);
    if (src) {
      onStatus(p.screenshot ? 'Placing the screenshot…' : 'Capturing a reference screenshot (this can take ~20s)…');
      const h = await imageHeight(src, p.width);
      if (h) shot = { src, height: h };
    }
  }
  const design = payloadToDesign(p, shot);
  await createProject(design);
  useStore.getState().set({ importOpen: false, newOpen: false, projectsOpen: false, leftTab: 'layers' });
  toast(`Opened as a new project: imported ${p.count} element${p.count === 1 ? '' : 's'}${p.truncated ? ' (page was large, so it was cut short)' : ''}${shot ? '. The screenshot is a hidden layer at the bottom of Layers' : ''}. `, 9000);
}

export async function importFromUrl(rawUrl: string, width: number, screenshot: boolean, customProxy: string, onStatus: (s: string) => void) {
  let url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  new URL(url); // throws on garbage
  const { html, finalUrl } = await fetchHtml(url, customProxy, onStatus);
  onStatus('Rendering and measuring the page…');
  const p = await renderAndGrab(html, finalUrl || url, width);
  await importPayload(p, { screenshot }, onStatus);
}
