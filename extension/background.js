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
      scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 150));
      // eslint-disable-next-line no-undef
      const p = uiGrab(document, window, { url: location.href });
      p.scroll = at;
      return p;
    });
    scroll = payload.scroll || scroll;
    delete payload.scroll;
    badge(tab.id, '◐');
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
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.75 });
  return await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

// CORS-free fetching for the editor's "import from link". Only the editor's content script may ask, and cookies are never sent.
api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'uid-fetch' || !sender.url || !isEditor(sender.url)) return false;
  if (typeof msg.url !== 'string' || !/^https?:\/\//i.test(msg.url)) { sendResponse({ ok: false, status: 0, error: 'Not an http(s) URL' }); return false; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  fetch(msg.url, { credentials: 'omit', redirect: 'follow', signal: ctrl.signal, headers: { Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' } })
    .then(async (r) => sendResponse({ ok: r.ok, status: r.status, text: await r.text(), finalUrl: r.url }))
    .catch((e) => sendResponse({ ok: false, status: 0, error: e.name === 'AbortError' ? 'Timed out' : String(e.message || e) }))
    .finally(() => clearTimeout(timer));
  return true;
});
