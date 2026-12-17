// Builds the browser extension for Chrome (MV3 service worker) and Firefox (MV3 event page)
// into dist/extension-{chrome,firefox}/ and zips them as dist/ui-designer-{chrome,firefox}.zip.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { deflateRawSync, crc32 } from 'node:zlib';
import { resolve, relative, join } from 'node:path';

/** Minimal ZIP writer (deflate), so the build needs no external zip tool. */
function zipDir(dir, file) {
  const files = [];
  const walk = (d) => readdirSync(d).sort().forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); });
  walk(dir);
  const locals = [], centrals = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(relative(dir, f).split('\\').join('/'));
    const raw = readFileSync(f), data = deflateRawSync(raw, { level: 9 }), crc = crc32(raw);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18);
    h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    locals.push(h, name, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    centrals.push(c, name);
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  writeFileSync(file, Buffer.concat([...locals, cd, end]));
}

const PUBLIC_URL = process.env.UID_PUBLIC_URL ?? 'https://brick-bread.me/ui-designer/';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const origin = new URL(PUBLIC_URL).origin;
const editorPath = new URL(PUBLIC_URL).pathname.replace(/\/?$/, '/');
const out = resolve('dist');
if (!existsSync(out)) mkdirSync(out);

const base = {
  manifest_version: 3,
  name: 'ui designer — page importer',
  short_name: 'ui designer',
  version: pkg.version,
  description: 'Send any web page to ui designer as an editable design with a reference screenshot, and import links without CORS limits.',
  icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
  action: { default_title: 'Send this page to ui designer (Alt+Shift+U)', default_icon: { 16: 'icons/16.png', 32: 'icons/32.png' } },
  permissions: ['activeTab', 'scripting', 'storage', 'unlimitedStorage', 'contextMenus'],
  host_permissions: ['<all_urls>'],
  commands: { 'send-page': { suggested_key: { default: 'Alt+Shift+U' }, description: 'Send this page to ui designer' } },
  content_scripts: [{
    matches: [`${origin}${editorPath}*`, 'http://localhost/*', 'http://127.0.0.1/*'],
    js: ['editor.js'],
    run_at: 'document_idle',
  }],
  homepage_url: PUBLIC_URL,
};

const targets = {
  chrome: { ...base, background: { service_worker: 'background.js' }, minimum_chrome_version: '116' },
  firefox: {
    ...base,
    background: { scripts: ['background.js'] },
    browser_specific_settings: {
      gecko: { id: 'ui-designer-importer@extension', strict_min_version: '140.0', data_collection_permissions: { required: ['none'] } },
    },
  },
};

const grab = readFileSync('src/importer/grab.js', 'utf8');
const background = readFileSync('extension/background.js', 'utf8')
  .replace("'__EDITOR_URL__'", JSON.stringify(PUBLIC_URL))
  .replace('__EDITOR_ORIGINS__', JSON.stringify([origin]));

for (const [name, manifest] of Object.entries(targets)) {
  const dir = resolve(out, `extension-${name}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  writeFileSync(resolve(dir, 'background.js'), background);
  writeFileSync(resolve(dir, 'grab.js'), grab);
  cpSync('extension/editor.js', resolve(dir, 'editor.js'));
  cpSync('extension/icons', resolve(dir, 'icons'), { recursive: true });
  const zip = resolve(out, `ui-designer-${name}.zip`);
  zipDir(dir, zip);
  console.log(`extension: ${name} → dist/ui-designer-${name}.zip`);
}
