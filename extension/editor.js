// ui designer — page importer (content script on the editor only).
// Bridges the editor page and the extension: delivers captured pages and fetches links without CORS limits.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  if (!document.querySelector('meta[name="ui-designer-editor"]')) return;
  const VERSION = api.runtime.getManifest().version;
  api.storage.local.set({ editorUrl: location.origin + location.pathname });

  const post = (m) => window.postMessage(m, location.origin);
  let delivering = false;
  const deliver = async (importId) => {
    if (delivering || typeof importId !== 'string' || !importId) return;
    delivering = true;
    try {
      const { pendingImport } = await api.storage.local.get('pendingImport');
      if (pendingImport && pendingImport.id === importId) {
        await api.storage.local.remove('pendingImport');
        post({ type: 'uid-import', payload: pendingImport.payload });
      }
    } finally { delivering = false; }
  };

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || typeof e.data !== 'object') return;
    const d = e.data;
    if (d.type === 'uid-ping') { post({ type: 'uid-extension-ready', version: VERSION }); deliver(d.importId); }
    if (d.type === 'uid-fetch' && typeof d.id === 'string' && typeof d.url === 'string') {
      api.runtime.sendMessage({ type: 'uid-fetch', url: d.url, binary: !!d.binary }, (r) => {
        const err = api.runtime.lastError;
        post({ type: 'uid-fetch-result', id: d.id, ...(r || { ok: false, status: 0, error: err ? err.message : 'No response from the extension' }) });
      });
    }
  });
  post({ type: 'uid-extension-ready', version: VERSION });
})();
