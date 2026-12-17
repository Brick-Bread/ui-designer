// ui designer — page importer (background). Works as a Chrome MV3 service worker and a Firefox event page.
const api = globalThis.browser ?? globalThis.chrome;
const DEFAULT_EDITOR = '__EDITOR_URL__';
const EDITOR_ORIGINS = __EDITOR_ORIGINS__;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const editorUrl = async () => (await api.storage.local.get('editorUrl')).editorUrl || DEFAULT_EDITOR;
const isEditor = (url) => {
  try {
    const u = new URL(url);
    return EDITOR_ORIGINS.includes(u.origin) || ((u.hostname === 'localhost' || u.hostname === '127.0.0.1') && u.protocol === 'http:');
  } catch (e) { return false; }
};

function setupMenus() {
  api.contextMenus.removeAll(() => {
    api.contextMenus.create({ id: 'uid-send', title: 'Send page to ui designer', contexts: ['page', 'image', 'link', 'selection'] });
    api.contextMenus.create({ id: 'uid-open', title: 'Open ui designer', contexts: ['action'] });
  });
}
api.runtime.onInstalled.addListener(setupMenus);
api.runtime.onStartup?.addListener(setupMenus);

api.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'uid-send') send(tab);
  if (info.menuItemId === 'uid-open') editorUrl().then((url) => api.tabs.create({ url }));
});
api.action.onClicked.addListener((tab) => send(tab));
api.commands?.onCommand.addListener(async (cmd) => {
  if (cmd !== 'send-page') return;
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  send(tab);
});

const badge = (tabId, text, color = '#2f2f2b') => {
  api.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
  api.action.setBadgeText({ tabId, text }).catch(() => {});
};
const run = async (tabId, func, args = []) => (await api.scripting.executeScript({ target: { tabId }, func, args }))[0]?.result;

let busy = false;
async function send(tab) {
  if (!tab || tab.id == null || busy) return;
  if (!/^https?:/.test(tab.url || '')) { badge(tab.id, '✕', '#b4532a'); setTimeout(() => badge(tab.id, ''), 2500); return; }
  if (tab.url.startsWith(await editorUrl())) return; // that's the editor itself
  busy = true;
  badge(tab.id, '…');
  let scroll = [0, 0];
  try {
    await api.scripting.executeScript({ target: { tabId: tab.id }, files: ['grab.js'] });
    const payload = await run(tab.id, async () => {
      const at = [scrollX, scrollY];
      // Warm-up: scroll through the page so lazy images load and scroll-triggered reveals fire, then capture from the top
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const maxY = Math.min(document.documentElement.scrollHeight, 40000);
      for (let y = 0; y < maxY; y += Math.round(innerHeight * 0.8)) { scrollTo(0, y); await wait(140); }
      scrollTo(0, maxY); await wait(400);
      scrollTo(0, 0); await wait(900);
      await new Promise((r) => setTimeout(r, 150));
      // eslint-disable-next-line no-undef
      const p = uiGrab(document, window, { url: location.href, mode: 'exact' });
      p.scroll = at;
      return p;
    });
    scroll = payload.scroll || scroll;
    delete payload.scroll;
    // Fonts are fetched from inside the page: requests carry the site's origin/referrer (many font hosts require that)
    try {
      payload.fonts = await run(tab.id, async (lite) => {
        const fetchText = async (u) => {
          try { const r = await fetch(u); if (r.ok) return await r.text(); } catch (e) { /* CORS: ask the extension */ }
          const res = await chrome.runtime.sendMessage({ type: 'uid-fetch', url: u });
          if (res && res.ok) return res.text;
          throw new Error('stylesheet unavailable');
        };
        const fetchData = async (u) => {
          const r = await fetch(u);
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const blob = await r.blob();
          return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });
        };
        // eslint-disable-next-line no-undef
        return await uiFonts(lite, fetchText, fetchData);
      }, [{ fontFaces: payload.fontFaces, sheets: payload.sheets, usedFamilies: payload.usedFamilies, usedFaces: payload.usedFaces }]);
    } catch (e) { console.warn('font capture failed', e); }
    badge(tab.id, '◐');
    if (payload.cropCount) { try { payload.crops = await isolatedCaptures(tab, payload.cropCount); } catch (e) { console.warn('isolated captures failed', e); } }
    try { payload.screenshot = await fullPageShot(tab); } catch (e) { console.warn('screenshot failed', e); payload.screenshot = null; }
    // One-time id: only the editor tab we open for this import may claim it (not some other open editor tab).
    const id = crypto.randomUUID();
    await api.storage.local.set({ pendingImport: { id, payload } });
    await api.tabs.create({ url: (await editorUrl()) + '#import=' + id, index: tab.index + 1, active: true });
    badge(tab.id, '');
  } catch (e) {
    console.error('ui designer import failed', e);
    badge(tab.id, '!', '#b4532a');
    setTimeout(() => badge(tab.id, ''), 4000);
  } finally {
    busy = false;
    run(tab.id, (x, y) => scrollTo(x, y), scroll).catch(() => {});
  }
}

const blobToDataUrl = (blob) => new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.onerror = () => reject(fr.error); fr.readAsDataURL(blob); });

/** Canvases, videos and iframes: capture each one alone (everything else hidden), so no page content is baked into it. */
async function isolatedCaptures(tab, count) {
  const out = {};
  try {
    for (let k = 0; k < Math.min(count, 12); k++) {
      const rect = await run(tab.id, async (key) => {
        const el = document.querySelector(`[data-uid-crop="${key}"]`);
        if (!el) return null;
        let st = document.getElementById('uid-iso');
        if (!st) { st = document.createElement('style'); st.id = 'uid-iso'; document.documentElement.appendChild(st); }
        st.textContent = `html{background:#fff!important}html *{visibility:hidden!important;transition:none!important;animation-play-state:paused!important}[data-uid-crop="${key}"],[data-uid-crop="${key}"] *{visibility:visible!important}`;
        const r0 = el.getBoundingClientRect();
        scrollTo(0, Math.max(0, scrollY + r0.top - 20));
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 150)));
        const r = el.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight };
      }, [k]);
      if (!rect) continue;
      // Capture over white and over black: the difference gives the true transparency (difference matting)
      const grabRegion = async () => {
        await sleep(520);
        const url = await api.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
        const bmp = await createImageBitmap(await (await fetch(url)).blob());
        const sx = bmp.width / rect.vw;
        const x0 = Math.max(0, rect.x), y0 = Math.max(0, rect.y), x1 = Math.min(rect.vw, rect.x + rect.w), y1 = Math.min(rect.vh, rect.y + rect.h);
        if (x1 - x0 < 2 || y1 - y0 < 2) return null;
        const c = new OffscreenCanvas(Math.round((x1 - x0) * sx), Math.round((y1 - y0) * sx));
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(bmp, x0 * sx, y0 * sx, (x1 - x0) * sx, (y1 - y0) * sx, 0, 0, c.width, c.height);
        return { c, ctx };
      };
      const white = await grabRegion();
      if (!white) continue;
      await run(tab.id, () => { const st = document.getElementById('uid-iso'); st.textContent = st.textContent.replace('background:#fff', 'background:#000'); });
      const black = await grabRegion();
      let transparent = false;
      if (black && black.c.width === white.c.width && black.c.height === white.c.height) {
        const W = white.ctx.getImageData(0, 0, white.c.width, white.c.height), B = black.ctx.getImageData(0, 0, black.c.width, black.c.height);
        const w = W.data, bl = B.data;
        for (let i = 0; i < w.length; i += 4) {
          const a = 255 - Math.max(w[i] - bl[i], w[i + 1] - bl[i + 1], w[i + 2] - bl[i + 2]);
          if (a < 250) transparent = true;
          if (a <= 0) { w[i + 3] = 0; continue; }
          w[i] = Math.min(255, (bl[i] * 255) / a); w[i + 1] = Math.min(255, (bl[i + 1] * 255) / a); w[i + 2] = Math.min(255, (bl[i + 2] * 255) / a); w[i + 3] = a;
        }
        white.ctx.putImageData(W, 0, 0);
      }
      // Place the visible part at its offset inside a full-size image (the element may extend past the viewport)
      let final = white.c;
      const sx = white.c.width / Math.max(1, Math.min(rect.vw, rect.x + rect.w) - Math.max(0, rect.x));
      const offX = Math.max(0, -rect.x) * sx, offY = Math.max(0, -rect.y) * sx;
      let fw = rect.w * sx, fh = rect.h * sx;
      if (offX > 0.5 || offY > 0.5 || fw - white.c.width > 1 || fh - white.c.height > 1) {
        const k2 = Math.min(1, 4096 / Math.max(fw, fh));
        const full = new OffscreenCanvas(Math.max(1, Math.round(fw * k2)), Math.max(1, Math.round(fh * k2)));
        full.getContext('2d').drawImage(white.c, offX * k2, offY * k2, white.c.width * k2, white.c.height * k2);
        final = full;
        transparent = true;
      }
      out[k] = await blobToDataUrl(await final.convertToBlob(transparent ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.88 }));
    }
  } finally {
    await run(tab.id, () => {
      document.getElementById('uid-iso')?.remove();
      document.querySelectorAll('[data-uid-crop]').forEach((e) => e.removeAttribute('data-uid-crop'));
    }).catch(() => {});
  }
  return out;
}

/** Scroll-and-stitch full-page screenshot. Fixed/sticky elements are hidden after the first frame so they don't repeat. */
async function fullPageShot(tab) {
  const m = await run(tab.id, () => ({ vw: innerWidth, vh: innerHeight, total: Math.min(document.documentElement.scrollHeight, 16000) }));
  const OUT = 0.5;
  const steps = Math.min(30, Math.ceil(m.total / m.vh));
  const canvas = new OffscreenCanvas(Math.round(m.vw * OUT), Math.round(m.total * OUT));
  const ctx = canvas.getContext('2d');
  try {
    for (let i = 0; i < steps; i++) {
      const y = await run(tab.id, async (top, hide) => {
        if (hide) {
          for (const el of document.querySelectorAll('body *')) {
            const p = getComputedStyle(el).position;
            if (p === 'fixed' || p === 'sticky') { el.setAttribute('data-uid-hidden', el.style.visibility || ' '); el.style.setProperty('visibility', 'hidden', 'important'); }
          }
        }
        scrollTo(0, top);
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 60)));
        return scrollY;
      }, [i * m.vh, i === 1]);
      await sleep(520); // captureVisibleTab is rate-limited to ~2 calls/second
      const url = await api.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 82 });
      const bmp = await createImageBitmap(await (await fetch(url)).blob());
      ctx.drawImage(bmp, 0, 0, bmp.width, bmp.height, 0, Math.round(y * OUT), canvas.width, Math.round(m.vh * OUT));
      bmp.close?.();
    }
  } finally {
    await run(tab.id, () => {
      for (const el of document.querySelectorAll('[data-uid-hidden]')) {
        const v = el.getAttribute('data-uid-hidden');
        el.style.visibility = v === ' ' ? '' : v;
        el.removeAttribute('data-uid-hidden');
      }
    }).catch(() => {});
  }
  return blobToDataUrl(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.75 }));
}

// CORS-free fetching for the editor's "import from link". Only the editor's content script may ask, and cookies are never sent.
api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only our own scripts can reach this listener: the editor bridge, and the capture script injected into the page being imported
  if (!msg || msg.type !== 'uid-fetch' || sender.id !== api.runtime.id || !sender.url || (!isEditor(sender.url) && msg.binary)) return false;
  if (typeof msg.url !== 'string' || !/^https?:\/\//i.test(msg.url)) { sendResponse({ ok: false, status: 0, error: 'Not an http(s) URL' }); return false; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  fetch(msg.url, { credentials: 'omit', redirect: 'follow', signal: ctrl.signal, headers: { Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' } })
    .then(async (r) => {
      if (!msg.binary) return sendResponse({ ok: r.ok, status: r.status, text: await r.text(), finalUrl: r.url });
      // Binary (fonts): return a data: URL
      const buf = new Uint8Array(await r.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      const type = (r.headers.get('content-type') || 'application/octet-stream').split(';')[0];
      sendResponse({ ok: r.ok, status: r.status, text: `data:${type};base64,${btoa(bin)}`, finalUrl: r.url });
    })
    .catch((e) => sendResponse({ ok: false, status: 0, error: e.name === 'AbortError' ? 'Timed out' : String(e.message || e) }))
    .finally(() => clearTimeout(timer));
  return true;
});
