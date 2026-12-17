/* ui designer — page serializer.
 * Plain JS with no imports and no outer references: the editor runs it on a sandboxed iframe (link imports)
 * and the browser extension injects it to read the live page. Returns a JSON-safe payload.
 */
function uiGrab(doc, win, opts) {
  opts = opts || {};
  const MAX = opts.maxNodes || 3000;
  const MAX_H = 40000;
  let count = 0;
  const root = doc.documentElement;
  const body = doc.body;
  const R = root.getBoundingClientRect();
  const SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, META: 1, LINK: 1, HEAD: 1, TITLE: 1, WBR: 1, SOURCE: 1, TRACK: 1, PARAM: 1, OPTION: 1, DATALIST: 1, BASE: 1 };
  const REPLACED = { IMG: 1, SVG: 1, VIDEO: 1, CANVAS: 1, INPUT: 1, TEXTAREA: 1, SELECT: 1, IFRAME: 1, BUTTON: 1, PICTURE: 1, OBJECT: 1, EMBED: 1, HR: 1 };
  const GENERIC = /^(system-ui|-apple-system|blinkmacsystemfont|sans-serif|serif|monospace|ui-sans-serif|ui-serif|ui-monospace|cursive|fantasy|inherit|initial)$/i;
  const floating = [];
  const docW = root.clientWidth || win.innerWidth;
  const docH = Math.min(MAX_H, Math.max(root.scrollHeight, body ? body.scrollHeight : 0, win.innerHeight));

  const cs = (el) => win.getComputedStyle(el);
  const px = (v) => parseFloat(v) || 0;
  const rd = (n) => Math.round(n * 10) / 10;
  const clear = (c) => !c || c === 'transparent' || /^rgba\(.*,\s*0\)$/.test(c);
  const abs = (u) => { try { return new URL(u, doc.baseURI).href; } catch (e) { return u; } };
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: rd(r.left - R.left), y: rd(r.top - R.top), w: rd(r.width), h: rd(r.height) };
  };
  const css = (st, decl) => { (st.css = st.css || []).push(decl); };
  const sides = ['Top', 'Right', 'Bottom', 'Left'];
  const borderOn = (s, k) => px(s['border' + k + 'Width']) > 0 && s['border' + k + 'Style'] !== 'none' && !clear(s['border' + k + 'Color']);
  const hasBox = (s) => !clear(s.backgroundColor) || s.backgroundImage !== 'none' || sides.some((k) => borderOn(s, k)) || s.boxShadow !== 'none';
  const tagOf = (el) => (el.tagName || '').toUpperCase();

  function nameOf(el, t, text) {
    if (text) return text.replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ').slice(0, 28);
    const sem = { HEADER: 'Header', NAV: 'Nav', MAIN: 'Main', SECTION: 'Section', FOOTER: 'Footer', ASIDE: 'Aside', FORM: 'Form', UL: 'List', OL: 'List', LI: 'Item', ARTICLE: 'Article', FIGURE: 'Figure', TABLE: 'Table', IMG: 'Image', SVG: 'Icon', A: 'Link', BUTTON: 'Button' };
    if (el.id && !/\d{3,}/.test(el.id)) return el.id.replace(/[-_]+/g, ' ').slice(0, 28);
    const cls = (typeof el.className === 'string' ? el.className : '').split(/\s+/).find((c) => c && c.length > 2 && !/\d{3,}|^(css|sc|jsx|tw)-|^[a-z]{1,3}:/.test(c) && /^[a-zA-Z][\w-]*$/.test(c));
    if (sem[t] && !cls) return sem[t];
    if (cls) return cls.replace(/[-_]+/g, ' ').slice(0, 28);
    return sem[t] || (t === 'DIV' || t === 'SPAN' ? 'Box' : t.toLowerCase());
  }

  function typography(s, st) {
    // Keep the first real family plus its generic fallback ("Georgia, serif") so the look survives missing fonts.
    const parts = s.fontFamily.split(',').map((f) => f.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    const named = parts.find((f) => !GENERIC.test(f));
    const generic = parts.slice().reverse().find((f) => /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace)$/i.test(f));
    if (named) st.fontFamily = generic ? named + ', ' + generic : named;
    else if (parts.length) st.fontFamily = /system|apple|blink/i.test(parts.join()) ? 'system-ui, sans-serif' : (generic || 'sans-serif');
    st.fontSize = String(rd(px(s.fontSize)));
    const w = parseInt(s.fontWeight, 10);
    if (w && w !== 400) st.fontWeight = w;
    const fs = px(s.fontSize) || 16;
    st.lineHeight = s.lineHeight === 'normal' ? 1.2 : Math.round((px(s.lineHeight) / fs) * 100) / 100;
    if (s.letterSpacing !== 'normal' && px(s.letterSpacing)) st.letterSpacing = Math.round((px(s.letterSpacing) / fs) * 1000) / 1000;
    if (s.textAlign === 'center' || s.textAlign === 'right') st.textAlign = s.textAlign;
    else if (s.textAlign === 'end') st.textAlign = 'right';
    else if (s.textAlign === 'justify') css(st, 'text-align: justify');
    if (s.textTransform !== 'none') st.textTransform = s.textTransform;
    if (s.fontStyle === 'italic') st.fontStyle = 'italic';
    st.color = s.color;
    const deco = s.textDecorationLine || '';
    if (deco && deco !== 'none') css(st, 'text-decoration: ' + deco);
  }

  function boxStyle(s, st) {
    const bg = s.backgroundImage;
    const col = clear(s.backgroundColor) ? '' : s.backgroundColor;
    if (bg && bg !== 'none') {
      const multi = /\)\s*,\s*(url|linear|radial|conic|repeating)/.test(bg);
      if (!multi && /^url\(/.test(bg)) {
        st.background = bg + ' ' + s.backgroundPosition + ' / ' + s.backgroundSize + ' ' + s.backgroundRepeat + (col ? ' ' + col : '');
      } else {
        st.background = bg;
        if (col) css(st, 'background-color: ' + col);
      }
    } else if (col) st.background = col;
    const on = sides.filter((k) => borderOn(s, k));
    if (on.length === 4 && sides.every((k) => s['border' + k + 'Width'] === s.borderTopWidth && s['border' + k + 'Color'] === s.borderTopColor && s['border' + k + 'Style'] === s.borderTopStyle)) {
      st.borderWidth = rd(px(s.borderTopWidth));
      st.borderStyle = ['solid', 'dashed', 'dotted'].indexOf(s.borderTopStyle) >= 0 ? s.borderTopStyle : 'solid';
      st.borderColor = s.borderTopColor;
    } else {
      on.forEach((k) => css(st, 'border-' + k.toLowerCase() + ': ' + s['border' + k + 'Width'] + ' ' + s['border' + k + 'Style'] + ' ' + s['border' + k + 'Color']));
    }
    if (s.borderRadius && !/^0px( 0px)*$/.test(s.borderRadius)) st.radius = s.borderRadius;
    if (s.boxShadow && s.boxShadow !== 'none') st.shadow = s.boxShadow;
    const op = parseFloat(s.opacity);
    if (op < 1) st.opacity = Math.round(op * 100) / 100;
    const p = sides.map((k) => Math.round(px(s['padding' + k])));
    if (p.some((v) => v)) st.padding = p[0] === p[2] && p[1] === p[3] ? (p[0] === p[1] ? String(p[0]) : p[0] + ' ' + p[1]) : p.join(' ');
    if (/hidden|clip|auto|scroll/.test(s.overflowX + s.overflowY)) st.overflow = 'hidden';
    const bf = (s.backdropFilter || s.webkitBackdropFilter || '').match(/blur\(([\d.]+)px\)/);
    if (bf) st.backdropBlur = parseFloat(bf[1]);
  }

  function inlineOnly(el, depth) {
    for (const n of el.childNodes) {
      if (n.nodeType !== 1) continue;
      const t = tagOf(n);
      if (t === 'BR' || SKIP[t]) continue;
      if (REPLACED[t]) return false;
      const s = cs(n);
      if (s.display === 'none') continue;
      if (s.display.indexOf('inline') !== 0 && s.display !== 'contents') return false;
      if (s.display !== 'inline' && hasBox(s)) return false;
      if (s.position === 'absolute' || s.position === 'fixed') return false;
      if (depth > 6 || !inlineOnly(n, depth + 1)) return false;
    }
    return true;
  }
  const textOf = (el) => (el.innerText || el.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  function svgData(el, color, r) {
    try {
      const c = el.cloneNode(true);
      c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      c.setAttribute('width', String(r.w));
      c.setAttribute('height', String(r.h));
      c.style.color = color;
      c.querySelectorAll('use').forEach((u) => {
        const href = u.getAttribute('href') || u.getAttribute('xlink:href') || '';
        const ref = href[0] === '#' ? doc.getElementById(href.slice(1)) : null;
        if (!ref) return;
        const g = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
        Array.from(ref.childNodes).forEach((ch) => g.appendChild(ch.cloneNode(true)));
        if (ref.getAttribute('viewBox') && !c.getAttribute('viewBox')) c.setAttribute('viewBox', ref.getAttribute('viewBox'));
        u.replaceWith(g);
      });
      const str = new win.XMLSerializer().serializeToString(c);
      if (str.length > 40000) return null;
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str);
    } catch (e) { return null; }
  }

  function imgSrc(img) {
    let src = img.currentSrc || img.getAttribute('src') || '';
    if (!src || (src.indexOf('data:') === 0 && src.length < 400)) {
      src = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original') ||
        ((img.getAttribute('data-srcset') || img.getAttribute('srcset') || '').split(',')[0] || '').trim().split(' ')[0] || src;
    }
    return src ? abs(src) : '';
  }

  function isButtonish(el, t, s) {
    if (t === 'BUTTON' || el.getAttribute('role') === 'button') return true;
    if (t === 'A' && hasBox(s) && px(s.paddingLeft) + px(s.paddingRight) > 6) return true;
    return false;
  }

  function node(kind, el, t, r, text) {
    count++;
    return { kind, tag: t.toLowerCase(), name: nameOf(el, t, kind === 'text' || kind === 'heading' || kind === 'button' || kind === 'badge' ? text : ''), x: r.x, y: r.y, w: r.w, h: r.h, style: {}, children: [] };
  }

  function margins(s) { return sides.map((k) => rd(px(s['margin' + k]))); }

  function conv(el) {
    if (count >= MAX || el.nodeType !== 1) return [];
    const t = tagOf(el);
    if (SKIP[t] || t === 'BR') return [];
    const s = cs(el);
    if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse' || parseFloat(s.opacity) === 0) return [];
    if (el.getAttribute('aria-hidden') === 'true' && !hasBox(s) && !el.querySelector('img,svg')) return [];
    if (s.display === 'contents') return kids(el);
    const r = rectOf(el);
    if (r.w < 1 || r.h < 1) return [];
    if (r.x + r.w <= 0 || r.x >= docW || r.y >= MAX_H || r.y + r.h <= 0) return [];
    const n = build(el, t, s, r);
    if (!n) return [];
    n.m = margins(s);
    if (s.position === 'absolute' || s.position === 'fixed') {
      if (r.w >= docW * 0.98 && r.h >= win.innerHeight * 0.9 && !hasBox(s) && s.position === 'fixed') return [];
      n.abs = true;
      floating.push(n);
      return [];
    }
    return [n];
  }

  function build(el, t, s, r) {
    let n;
    if (t === 'IMG' || t === 'PICTURE') {
      const img = t === 'PICTURE' ? el.querySelector('img') : el;
      const src = img ? imgSrc(img) : '';
      if (!src) return null;
      n = node('image', el, 'IMG', r);
      n.src = src;
      n.name = (img.getAttribute('alt') || 'Image').slice(0, 28) || 'Image';
      boxStyle(s, n.style);
      if (s.objectFit && s.objectFit !== 'cover') css(n.style, 'object-fit: ' + s.objectFit);
    } else if (t === 'SVG') {
      n = node('image', el, t, r);
      n.src = svgData(el, s.color, r) || '';
      n.name = el.getAttribute('aria-label') || 'Icon';
      if (!n.src) { n.kind = 'frame'; n.style.background = '#e5e5e5'; }
      n.style.background = n.style.background || 'transparent';
      css(n.style, 'object-fit: contain');
    } else if (t === 'VIDEO' || t === 'CANVAS' || t === 'IFRAME' || t === 'EMBED' || t === 'OBJECT') {
      let src = t === 'VIDEO' ? el.getAttribute('poster') : '';
      if (t === 'CANVAS') { try { src = el.toDataURL('image/png'); if (src.length > 400000) src = ''; } catch (e) { src = ''; } }
      n = node(src ? 'image' : 'frame', el, t, r);
      if (src) n.src = abs(src); else n.style.background = t === 'VIDEO' ? '#111111' : '#e7e5e0';
      n.name = t === 'VIDEO' ? 'Video' : t === 'CANVAS' ? 'Canvas' : 'Embed';
      boxStyle(s, n.style);
    } else if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (type === 'hidden') return null;
      if (type === 'submit' || type === 'button' || type === 'reset') {
        n = node('button', el, t, r, el.value || 'Submit');
        n.text = el.value || 'Submit';
      } else if (type === 'checkbox' || type === 'radio' || type === 'range' || type === 'color' || type === 'file') {
        n = node('frame', el, t, r);
        n.name = type;
        n.style.borderWidth = 1; n.style.borderStyle = 'solid'; n.style.borderColor = '#8a8a8a';
        n.style.radius = type === 'radio' ? '50%' : '3px';
      } else {
        n = node('input', el, t, r);
        n.placeholder = t === 'SELECT' ? ((el.options[el.selectedIndex] || {}).text || '') : (el.getAttribute('placeholder') || el.value || '');
        n.name = el.getAttribute('aria-label') || el.getAttribute('name') || 'Input';
      }
      boxStyle(s, n.style);
      typography(s, n.style);
      if (t === 'TEXTAREA') n.style.height = String(Math.round(r.h));
    } else if (t === 'HR') {
      n = node('divider', el, t, r);
      n.style.background = borderOn(s, 'Top') ? s.borderTopColor : (clear(s.backgroundColor) ? '#dddddd' : s.backgroundColor);
      n.style.height = String(Math.max(1, Math.round(px(s.borderTopWidth) || r.h)));
    } else {
      const text = textOf(el);
      if (text && inlineOnly(el, 0)) {
        const fs = px(s.fontSize) || 16;
        const kind = /^H[1-6]$/.test(t) ? 'heading' : isButtonish(el, t, s) ? 'button'
          : (!clear(s.backgroundColor) && text.length <= 32 && s.borderRadius !== '0px' && r.h < fs * 2.6) ? 'badge' : 'text';
        n = node(kind, el, t, r, text);
        n.text = text;
        boxStyle(s, n.style);
        typography(s, n.style);
        const lh = s.lineHeight === 'normal' ? fs * 1.2 : px(s.lineHeight);
        const single = r.h - px(s.paddingTop) - px(s.paddingBottom) < lh * 1.6;
        if (kind === 'text' || kind === 'heading') {
          if (single && !n.style.textAlign && !hasBox(s)) { n.style.width = 'auto'; css(n.style, 'white-space: nowrap'); }
        } else if (single) css(n.style, 'white-space: nowrap');
        if (kind === 'button' || kind === 'badge') n.style.alignSelf = 'auto';
      } else {
        const children = kids(el);
        const box = hasBox(s);
        if (!children.length && !box) return null;
        n = node(box ? 'frame' : 'stack', el, t, r);
        boxStyle(s, n.style);
        if (!box && children.length === 1 && !n.style.padding && Math.abs(children[0].w - r.w) < 1 && Math.abs(children[0].h - r.h) < 1) {
          count--;
          return children[0];
        }
        n.children = children;
        layout(n, s, r, children, true);
      }
    }
    if (n.style.width == null) n.style.width = String(Math.round(r.w));
    if (n.kind === 'image' || n.kind === 'frame' && !n.children.length || n.kind === 'input' && n.style.height == null) {
      if (n.style.height == null) n.style.height = String(Math.round(r.h));
    }
    return n;
  }

  function kids(el) {
    const out = [];
    for (const c of el.childNodes) {
      if (count >= MAX) break;
      if (c.nodeType === 1) { const r = conv(c); for (const x of r) out.push(x); }
      else if (c.nodeType === 3 && c.textContent.trim()) {
        const range = doc.createRange();
        range.selectNodeContents(c);
        const b = range.getBoundingClientRect();
        if (b.width < 1 || b.height < 1) continue;
        const r = { x: rd(b.left - R.left), y: rd(b.top - R.top), w: rd(b.width), h: rd(b.height) };
        const n = node('text', el, 'SPAN', r, c.textContent);
        n.text = c.textContent.replace(/\s+/g, ' ').trim();
        typography(cs(el), n.style);
        n.style.width = 'auto';
        css(n.style, 'white-space: nowrap');
        n.m = [0, 0, 0, 0];
        out.push(n);
      }
    }
    return out;
  }

  const mapAlign = (v) => (/start|left|self-start/.test(v) ? 'flex-start' : /end|right/.test(v) ? 'flex-end' : v === 'center' ? 'center' : v === 'baseline' || v === 'first baseline' ? 'baseline' : 'stretch');
  const mapJustify = (v) => (/space-between|space-around|space-evenly|center/.test(v) ? v : /end|right/.test(v) ? 'flex-end' : 'flex-start');

  function layout(n, s, r, children, useInsets) {
    const st = n.style;
    const pl = useInsets ? px(s.paddingLeft) + px(s.borderLeftWidth) : 0;
    const pt = useInsets ? px(s.paddingTop) + px(s.borderTopWidth) : 0;
    const pr = useInsets ? px(s.paddingRight) + px(s.borderRightWidth) : 0;
    const pb = useInsets ? px(s.paddingBottom) + px(s.borderBottomWidth) : 0;
    const cx = r.x + pl, cy = r.y + pt, cw = r.w - pl - pr;
    const d = s.display;
    if (d.indexOf('flex') >= 0) {
      const row = s.flexDirection.indexOf('row') === 0;
      st.direction = row ? 'row' : 'column';
      if (s.flexDirection.indexOf('reverse') > 0) css(st, 'flex-direction: ' + s.flexDirection);
      if (s.flexWrap !== 'nowrap') st.wrap = true;
      const g = px(row ? s.columnGap : s.rowGap);
      if (g) st.gap = Math.round(g);
      if (st.wrap) { const g2 = px(row ? s.rowGap : s.columnGap); if (Math.round(g2) !== Math.round(g)) css(st, (row ? 'row' : 'column') + '-gap: ' + Math.round(g2) + 'px'); }
      st.align = mapAlign(s.alignItems);
      st.justify = mapJustify(s.justifyContent);
      children.forEach((k) => { if (k.m && k.m.some((v) => Math.abs(v) > 0.5)) css(k.style, 'margin: ' + k.m.map((v) => Math.round(v) + 'px').join(' ')); });
    } else if (d.indexOf('grid') >= 0 && s.gridTemplateColumns && s.gridTemplateColumns !== 'none') {
      st.direction = 'row';
      st.wrap = true;
      st.align = mapAlign(s.alignItems);
      css(st, 'display: grid; grid-template-columns: ' + s.gridTemplateColumns + '; gap: ' + Math.round(px(s.rowGap)) + 'px ' + Math.round(px(s.columnGap)) + 'px');
      children.forEach((k) => { if (k.m && k.m.some((v) => Math.abs(v) > 0.5)) css(k.style, 'margin: ' + k.m.map((v) => Math.round(v) + 'px').join(' ')); });
    } else {
      const sameLine = children.length >= 2 && children[1].y < children[0].y + children[0].h - 1 && children[1].y + children[1].h > children[0].y + 1;
      if (sameLine) {
        st.direction = 'row';
        st.wrap = true;
        st.align = 'flex-start';
        let prevRight = cx, lineTop = cy;
        children.forEach((k, i) => {
          if (i > 0 && k.x < children[i - 1].x) { prevRight = cx; }
          const ml = k.x - prevRight, mt = k.y - lineTop;
          const parts = [];
          if (Math.abs(ml) > 0.5) parts.push('margin-left: ' + Math.round(ml) + 'px');
          if (Math.abs(mt) > 0.5) parts.push('margin-top: ' + Math.round(mt) + 'px');
          if (parts.length) css(k.style, parts.join('; '));
          prevRight = k.x + k.w;
        });
        st.gap = 0;
      } else {
        st.direction = 'column';
        st.align = 'flex-start';
        let prevBottom = cy;
        children.forEach((k) => {
          const mt = k.y - prevBottom, ml = k.x - cx, mr = cx + cw - (k.x + k.w);
          const parts = [];
          if (Math.abs(mt) > 0.5) parts.push('margin-top: ' + Math.round(mt) + 'px');
          if (ml > 0.5) {
            if (Math.abs(ml - mr) < 1.5 && k.style.width !== 'auto') k.style.alignSelf = 'center';
            else parts.push('margin-left: ' + Math.round(ml) + 'px');
          }
          if (parts.length) css(k.style, parts.join('; '));
          prevBottom = k.y + k.h;
        });
      }
    }
    const bottom = children.reduce((m, k) => Math.max(m, k.y + k.h), cy);
    if (r.h - (bottom - r.y) - pb > 2) st.minHeight = String(Math.round(r.h));
  }

  // ── Page root
  const bs = body ? cs(body) : cs(root);
  const rs = cs(root);
  const page = { kind: 'frame', tag: 'body', name: 'Page', x: 0, y: 0, w: docW, h: docH, style: {}, children: [] };
  page.style.background = !clear(bs.backgroundColor) ? bs.backgroundColor : !clear(rs.backgroundColor) ? rs.backgroundColor : '#ffffff';
  if (bs.backgroundImage !== 'none') boxStyle(bs, page.style);
  page.style.width = String(docW);
  page.style.minHeight = String(Math.round(docH));
  page.children = body ? kids(body) : [];
  const fake = { display: bs.display, flexDirection: bs.flexDirection, flexWrap: bs.flexWrap, columnGap: bs.columnGap, rowGap: bs.rowGap, alignItems: bs.alignItems, justifyContent: bs.justifyContent, gridTemplateColumns: bs.gridTemplateColumns };
  layout(page, fake, { x: 0, y: 0, w: docW, h: docH }, page.children, false);
  delete page.style.minHeight;
  page.style.minHeight = String(Math.round(docH));

  const strip = (n) => { delete n.m; if (n.style.css) { n.style.customCss = n.style.css.join('; '); delete n.style.css; } n.children.forEach(strip); };
  strip(page);
  floating.forEach(strip);

  return {
    v: 1,
    url: opts.url || doc.URL,
    title: doc.title || '',
    width: docW,
    height: docH,
    page: page,
    floating: floating,
    count: count,
    truncated: count >= MAX,
    bodyFont: bs.fontFamily,
    bodyColor: bs.color,
  };
}
