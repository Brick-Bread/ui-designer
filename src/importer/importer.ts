import grabSrc from './grab.js?raw';
import { useStore } from '../store';
import { isPayload, payloadToDesign, type Payload, type RawNode } from './convert';
import type { FontFace } from '../types';
import { createProject } from '../projects';

type Grab = (doc: Document, win: Window, opts?: { url?: string; maxNodes?: number; mode?: 'exact' | 'flow' }) => Payload;
type Fonts = (p: Payload, fetchText: (u: string) => Promise<string>, fetchData: (u: string) => Promise<string>, onStatus?: (s: string) => void) => Promise<FontFace[]>;
let shared: { uiGrab: Grab; uiFonts: Fonts } | null = null;
const load = () => (shared ??= new Function(grabSrc + '\nreturn { uiGrab, uiFonts };')() as { uiGrab: Grab; uiFonts: Fonts });
const grab = () => load().uiGrab;
const uiFonts = () => load().uiFonts;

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

function bridgeFetch(url: string, binary = false) {
  return new Promise<{ text: string; finalUrl: string }>((resolve, reject) => {
    const id = Math.random().toString(36).slice(2);
    pending.set(id, { resolve, reject });
    window.postMessage({ type: 'uid-fetch', id, url, binary }, location.origin);
    setTimeout(() => { if (pending.delete(id)) reject(new Error('The extension did not answer in time')); }, 35000);
  });
}

// ───────── Link import ─────────

// Fallback fetchers when the extension isn't installed. r.jina.ai returns the *rendered* HTML (works for JS-built pages).
export const PUBLIC_PROXIES = ['https://api.allorigins.win/raw?url={url}', 'jina:'];
const proxyHost = (tpl: string) => (tpl === 'jina:' ? 'r.jina.ai' : new URL(tpl.replace('{url}', '')).hostname);

async function proxyFetch(template: string, url: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = template === 'jina:'
      ? await fetch('https://r.jina.ai/' + url, { signal: ctrl.signal, headers: { 'X-Return-Format': 'html' } })
      : template === 'direct:'
        ? await fetch(url, { signal: ctrl.signal })
        : await fetch(template.replace('{url}', encodeURIComponent(url)), { signal: ctrl.signal });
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
  const list = ['direct:', ...(customProxy.includes('{url}') ? [customProxy] : []), ...PUBLIC_PROXIES];
  let last: Error | null = null;
  for (const tpl of list) {
    try {
      onStatus(tpl === 'direct:' ? 'Fetching the page…' : `Fetching through ${proxyHost(tpl)}…`);
      return { html: await proxyFetch(tpl, url), finalUrl: url };
    } catch (e) { last = e as Error; }
  }
  throw new Error(`Could not fetch the page (${last?.message ?? 'no proxy'}). Install the extension for reliable imports.`);
}

/** Render fetched HTML in an invisible, script-free, same-origin iframe and serialize it. */
export async function renderAndGrab(html: string, url: string, width: number, mode: 'exact' | 'flow' = 'exact'): Promise<Payload> {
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
    const p = grab()(doc, win, { url, mode });
    if (p.count === 0) throw new Error('The page came out empty. It probably builds itself with JavaScript. Open it and use the extension menu instead.');
    return p;
  } finally {
    iframe.remove();
  }
}

export const screenshotUrl = (url: string, width: number) => `https://image.thum.io/get/width/${width}/fullpage/noanimate/${url}`;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    const t = setTimeout(() => resolve(null), 45000);
    img.onload = () => { clearTimeout(t); resolve(img.naturalWidth ? img : null); };
    img.onerror = () => {
      clearTimeout(t);
      if (img.crossOrigin) { const j = new Image(); j.onload = () => resolve(j); j.onerror = () => resolve(null); j.src = src; } // retry without CORS (no cropping then)
      else resolve(null);
    };
    img.src = src;
  });
}

/** Replace video/canvas/iframe placeholders with the matching region of the screenshot. */
function cropEmbeds(p: Payload, img: HTMLImageElement | null) {
  const scale = img ? img.naturalWidth / (p.vw || p.width) : 1;
  const visit = (n: RawNode) => {
    if (n.crop) {
      const isolated = p.crops?.[n.crop[4] ?? -1];
      if (isolated) { n.src = isolated; n.kind = 'image'; delete n.style.background; delete n.crop; n.children.forEach(visit); return; }
      if (!img) { delete n.crop; n.children.forEach(visit); return; }
      try {
        const [x, y, w, h] = n.crop;
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
        c.getContext('2d')!.drawImage(img, x * scale, y * scale, w * scale, h * scale, 0, 0, c.width, c.height);
        n.src = c.toDataURL('image/jpeg', 0.85);
        n.kind = 'image';
        delete n.style.background;
      } catch { /* tainted (cross-origin screenshot): keep the placeholder */ }
      delete n.crop;
    }
    n.children.forEach(visit);
  };
  [p.page, ...p.floating].forEach(visit);
}

// ───────── Web fonts ─────────
async function fetchText(url: string): Promise<string> {
  if (useStore.getState().extension) return (await bridgeFetch(url)).text;
  try { const r = await fetch(url); if (r.ok) return await r.text(); } catch { /* CORS */ }
  return proxyFetchAny(url, false) as Promise<string>;
}
async function fetchDataUrl(url: string): Promise<string> {
  if (useStore.getState().extension) return (await bridgeFetch(url, true)).text;
  let blob: Blob | null = null;
  try { const r = await fetch(url); if (r.ok) blob = await r.blob(); } catch { /* CORS */ }
  if (!blob) blob = (await proxyFetchAny(url, true)) as Blob;
  return await new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result as string); fr.onerror = () => reject(fr.error); fr.readAsDataURL(blob!); });
}
async function proxyFetchAny(url: string, binary: boolean): Promise<string | Blob> {
  for (const tpl of [...(localStorage.getItem('ui-designer:proxy')?.includes('{url}') ? [localStorage.getItem('ui-designer:proxy')!] : []), ...PUBLIC_PROXIES]) {
    if (tpl === 'jina:' && binary) continue;
    try {
      const r = tpl === 'jina:' ? await fetch('https://r.jina.ai/' + url, { headers: { 'X-Return-Format': 'html' } }) : await fetch(tpl.replace('{url}', encodeURIComponent(url)));
      if (r.ok) return binary ? await r.blob() : await r.text();
    } catch { /* next */ }
  }
  throw new Error('fetch failed');
}

export async function resolveFonts(p: Payload, onStatus: (s: string) => void): Promise<FontFace[]> {
  return (await uiFonts()(p, fetchText, fetchDataUrl, onStatus)) as FontFace[];
}

export async function importPayload(p: Payload, opts: { screenshot: boolean }, onStatus: (s: string) => void = (s) => toast(s, 0)) {
  let shot: { src: string; height: number } | null = null;
  if (opts.screenshot) {
    const src = p.screenshot || (/^https?:/.test(p.url) ? screenshotUrl(p.url, Math.round(p.width)) : null);
    if (src) {
      onStatus(p.screenshot ? 'Placing the screenshot…' : 'Capturing a reference screenshot (this can take ~20s)…');
      const img = await loadImage(src);
      if (img) {
        shot = { src, height: (img.naturalHeight * p.width) / img.naturalWidth };
        cropEmbeds(p, img);
      }
    }
  }
  if (p.crops) cropEmbeds(p, null);
  const fonts = p.fonts?.length ? p.fonts : await resolveFonts(p, onStatus).catch(() => []);
  const design = payloadToDesign(p, shot, fonts);
  await createProject(design);
  useStore.getState().set({ importOpen: false, newOpen: false, projectsOpen: false, leftTab: 'layers' });
  toast(`Opened as a new project: imported ${p.count} element${p.count === 1 ? '' : 's'}${p.truncated ? ' (page was large, so it was cut short)' : ''}${shot ? '. The screenshot is a hidden layer at the bottom of Layers' : ''}. `, 9000);
}

export async function importFromUrl(rawUrl: string, width: number, screenshot: boolean, customProxy: string, onStatus: (s: string) => void, mode: 'exact' | 'flow' = 'exact') {
  let url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  new URL(url); // throws on garbage
  const { html, finalUrl } = await fetchHtml(url, customProxy, onStatus);
  onStatus('Rendering and measuring the page…');
  const p = await renderAndGrab(html, finalUrl || url, width, mode);
  await importPayload(p, { screenshot }, onStatus);
}
