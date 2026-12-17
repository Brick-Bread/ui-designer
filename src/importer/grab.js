/* ui designer — page serializer.
 * Plain JS with no imports and no outer references: the editor runs it on a sandboxed iframe (link imports)
 * and the browser extension injects it to read the live page. Returns a JSON-safe payload.
 */
function uiGrab(doc, win, opts) {
  opts = opts || {};
  const EXACT = opts.mode !== 'flow';
  const MAX = opts.maxNodes || (EXACT ? 6000 : 3000);
  const MAX_H = 40000;
  let count = 0;
  const root = doc.documentElement;
  const body = doc.body;
  const R = root.getBoundingClientRect();
  const SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, META: 1, LINK: 1, HEAD: 1, TITLE: 1, WBR: 1, SOURCE: 1, TRACK: 1, PARAM: 1, OPTION: 1, DATALIST: 1, BASE: 1 };
  const REPLACED = { IMG: 1, SVG: 1, VIDEO: 1, CANVAS: 1, INPUT: 1, TEXTAREA: 1, SELECT: 1, IFRAME: 1, BUTTON: 1, PICTURE: 1, OBJECT: 1, EMBED: 1, HR: 1 };
  const GENERIC = /^(system-ui|-apple-system|blinkmacsystemfont|sans-serif|serif|monospace|ui-sans-serif|ui-serif|ui-monospace|cursive|fantasy|inherit|initial)$/i;
  const floating = [];
  const usedFamilies = {};
  const usedFaces = {}; // family(lower) → { 'weight|style': true }
  const noteFace = (stack, weight, style) => {
    stack.split(',').forEach((f) => {
      f = f.trim().replace(/^["']|["']$/g, '');
      if (!f || GENERIC.test(f)) return;
      const k = f.toLowerCase();
      usedFamilies[k] = f;
      (usedFaces[k] = usedFaces[k] || {})[parseInt(weight, 10) + '|' + (style === 'normal' ? 'normal' : 'italic')] = true;
    });
  };
  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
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
  // "Visually hidden" / screen-reader-only text (1px clipped boxes) isn't part of the design
  const srOnly = (el, s) => {
    if (s.position !== 'absolute' && s.position !== 'fixed') return false;
    const b = el.getBoundingClientRect();
    return (b.width <= 2 && b.height <= 2) || /rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(s.clip || '') || /inset\(50%\)/.test(s.clipPath || '');
  };

  let floatList = null;
  const floatsNear = (el, r) => {
    if (!floatList) {
      floatList = [];
      for (const f of doc.querySelectorAll('body *')) {
        if (floatList.length > 300) break;
        const fs = cs(f);
        if (fs.float === 'left' || fs.float === 'right') {
          const b = rectOf(f);
          if (b.w > 1 && b.h > 1) floatList.push({ el: f, side: fs.float, x0: b.x - px(fs.marginLeft), x1: b.x + b.w + px(fs.marginRight), y0: b.y - px(fs.marginTop), y1: b.y + b.h + px(fs.marginBottom) });
        }
      }
    }
    return floatList.filter((f) => !el.contains(f.el) && !f.el.contains(el) && f.y1 > r.y + 1 && f.y0 < r.y + r.h - 1 && f.x1 > r.x + 1 && f.x0 < r.x + r.w - 1);
  };
  // Invisible float spacers at the start of a text block reproduce wrapping around floated figures
  function floatSpacers(el, r) {
    let out = '';
    for (const f of floatsNear(el, r).slice(0, 4)) {
      const w = f.side === 'right' ? r.x + r.w - f.x0 : f.x1 - r.x;
      const top = Math.max(0, f.y0 - r.y), h = f.y1 - Math.max(f.y0, r.y);
      if (w < 2 || h < 2) continue;
      if (top > 0.5) out += '<span style="float: ' + f.side + '; width: 0; height: ' + rd(top) + 'px"></span>';
      out += '<span style="float: ' + f.side + '; clear: ' + f.side + '; width: ' + rd(w) + 'px; height: ' + rd(h) + 'px"></span>';
    }
    return out;
  }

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
    noteFace(s.fontFamily, s.fontWeight, s.fontStyle);
    // Keep the site's whole fallback chain (like the browser does), ending in a generic family
    const chain = parts.slice(0, 6);
    if (!generic) chain.push(/mono|code|consol|courier/i.test(parts.join()) ? 'monospace' : /serif/i.test(named || '') && !/sans/i.test(named || '') ? 'serif' : 'sans-serif');
    if (named || parts.length) st.fontFamily = chain.join(', ');
    st.fontSize = String(rd(px(s.fontSize)));
    const w = parseInt(s.fontWeight, 10);
    if (w && w !== 400) st.fontWeight = w;
    const fs = px(s.fontSize) || 16;
    if (s.lineHeight === 'normal') { if (EXACT) css(st, 'line-height: normal'); else st.lineHeight = 1.2; }
    else st.lineHeight = Math.round((px(s.lineHeight) / fs) * 1000) / 1000;
    if (s.letterSpacing !== 'normal' && px(s.letterSpacing)) st.letterSpacing = Math.round((px(s.letterSpacing) / fs) * 1000) / 1000;
    if (s.textAlign === 'center' || s.textAlign === 'right') st.textAlign = s.textAlign;
    else if (s.textAlign === 'end') st.textAlign = 'right';
    else if (s.textAlign === 'justify') css(st, 'text-align: justify');
    if (s.textTransform !== 'none') st.textTransform = s.textTransform;
    if (s.fontStyle === 'italic') st.fontStyle = 'italic';
    st.color = s.color;
    const deco = s.textDecorationLine || '';
    if (deco && deco !== 'none') css(st, 'text-decoration: ' + deco + (s.textDecorationColor && s.textDecorationColor !== s.color ? ' ' + s.textDecorationColor : '') + (s.textDecorationThickness && s.textDecorationThickness !== 'auto' ? ' ' + s.textDecorationThickness : ''));
    if (EXACT) {
      if (s.textShadow && s.textShadow !== 'none') css(st, 'text-shadow: ' + s.textShadow);
      if (s.fontFeatureSettings && s.fontFeatureSettings !== 'normal') css(st, 'font-feature-settings: ' + s.fontFeatureSettings);
      if (s.fontVariationSettings && s.fontVariationSettings !== 'normal') css(st, 'font-variation-settings: ' + s.fontVariationSettings);
      if (s.fontStretch && s.fontStretch !== '100%' && s.fontStretch !== 'normal') css(st, 'font-stretch: ' + s.fontStretch);
      if (s.wordSpacing && px(s.wordSpacing)) css(st, 'word-spacing: ' + s.wordSpacing);
      if (s.textIndent && px(s.textIndent)) css(st, 'text-indent: ' + s.textIndent);
      if (s.webkitTextStrokeWidth && px(s.webkitTextStrokeWidth)) css(st, '-webkit-text-stroke: ' + s.webkitTextStrokeWidth + ' ' + s.webkitTextStrokeColor);
      if (s.textOverflow === 'ellipsis') css(st, 'text-overflow: ellipsis');
      if ((s.backgroundClip || s.webkitBackgroundClip) === 'text') css(st, '-webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent');
      if (s.webkitLineClamp && s.webkitLineClamp !== 'none') css(st, 'display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: ' + s.webkitLineClamp + '; overflow: hidden');
    }
  }

  function boxStyle(s, st, el) {
    if (el && el === doc.activeElement) st._focused = true;
    if (EXACT && s.display === 'list-item' && (s.listStyleType !== 'none' || s.listStyleImage !== 'none')) {
      css(st, 'display: list-item; list-style: ' + s.listStyleType + ' ' + s.listStylePosition + (s.listStyleImage !== 'none' ? ' ' + s.listStyleImage : '') + '; color: ' + s.color);
    }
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
    if (EXACT) {
      if (s.zIndex !== 'auto' && s.position !== 'static') st.zIndex = parseInt(s.zIndex, 10) || 0;
      if (s.isolation === 'isolate') css(st, 'isolation: isolate');
      if (s.filter && s.filter !== 'none') css(st, 'filter: ' + s.filter);
      if (s.mixBlendMode && s.mixBlendMode !== 'normal') css(st, 'mix-blend-mode: ' + s.mixBlendMode);
      if (s.clipPath && s.clipPath !== 'none') css(st, 'clip-path: ' + s.clipPath);
      if (s.outlineStyle && s.outlineStyle !== 'none' && px(s.outlineWidth) && !st._focused) css(st, 'outline: ' + s.outlineWidth + ' ' + s.outlineStyle + ' ' + s.outlineColor + '; outline-offset: ' + s.outlineOffset);
      if (bg && bg !== 'none' && s.backgroundClip && s.backgroundClip !== 'border-box' && s.backgroundClip !== 'text') css(st, 'background-clip: ' + s.backgroundClip);
      if (bg && bg !== 'none' && s.backgroundAttachment === 'fixed') css(st, 'background-attachment: fixed');
      const mask = s.maskImage || s.webkitMaskImage;
      if (mask && mask !== 'none') css(st, '-webkit-mask: ' + mask + ' ' + (s.webkitMaskPosition || 'center') + ' / ' + (s.webkitMaskSize || 'contain') + ' ' + (s.webkitMaskRepeat || 'no-repeat') + '; mask: ' + mask + ' ' + (s.maskPosition || 'center') + ' / ' + (s.maskSize || 'contain') + ' ' + (s.maskRepeat || 'no-repeat'));
    }
  }

  // Inline formatting inside a text block → sanitized spans with only the styles that differ from their parent.
  const RICH_PROPS = [['color', 'color'], ['fontWeight', 'font-weight'], ['fontStyle', 'font-style'], ['fontSize', 'font-size'], ['letterSpacing', 'letter-spacing'], ['textTransform', 'text-transform']];
  function richHtml(el, base) {
    let changed = false;
    const pre = /^pre/.test(base.whiteSpace);
    const walk = (node, ps) => {
      let out = '';
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { out += esc(pre ? c.textContent : c.textContent.replace(/\s+/g, ' ')); continue; }
        if (c.nodeType !== 1) continue;
        const t = tagOf(c);
        if (t === 'BR') { out += '<br>'; continue; }
        if (SKIP[t]) continue;
        const cs2 = cs(c);
        if (cs2.display === 'none' || cs2.visibility === 'hidden' || srOnly(c, cs2)) continue;
        if (t === 'IMG' || t === 'SVG') {
          const b = c.getBoundingClientRect();
          const src = t === 'IMG' ? imgSrc(c) : svgData(c, cs2.color, { w: rd(b.width), h: rd(b.height) });
          if (src) {
            changed = true;
            out += '<img src="' + esc(src) + '" style="' + esc('width: ' + rd(b.width) + 'px; height: ' + rd(b.height) + 'px; vertical-align: ' + cs2.verticalAlign + '; margin: ' + cs2.marginTop + ' ' + cs2.marginRight + ' ' + cs2.marginBottom + ' ' + cs2.marginLeft + (cs2.borderRadius !== '0px' ? '; border-radius: ' + cs2.borderRadius : '')) + '">';
          }
          continue;
        }
        const d = [];
        RICH_PROPS.forEach(([k, p]) => { if (cs2[k] !== ps[k]) d.push(p + ': ' + cs2[k]); });
        if (cs2.fontFamily !== ps.fontFamily) {
          d.push('font-family: ' + cs2.fontFamily.replace(/"/g, "'"));
          noteFace(cs2.fontFamily, cs2.fontWeight, cs2.fontStyle);
        }
        if (cs2.fontWeight !== ps.fontWeight || cs2.fontStyle !== ps.fontStyle) noteFace(cs2.fontFamily, cs2.fontWeight, cs2.fontStyle);
        const deco = cs2.textDecorationLine;
        if (deco !== ps.textDecorationLine && deco && deco !== 'none') d.push('text-decoration: ' + deco + ' ' + cs2.textDecorationColor);
        if (!clear(cs2.backgroundColor)) {
          d.push('background: ' + cs2.backgroundColor);
          if (px(cs2.paddingLeft) || px(cs2.paddingTop)) d.push('padding: ' + cs2.paddingTop + ' ' + cs2.paddingRight + ' ' + cs2.paddingBottom + ' ' + cs2.paddingLeft);
          if (cs2.borderRadius !== '0px') d.push('border-radius: ' + cs2.borderRadius);
        }
        if (cs2.verticalAlign === 'super' || cs2.verticalAlign === 'sub') d.push('vertical-align: ' + cs2.verticalAlign);
        if (cs2.display !== 'inline' && cs2.display !== 'contents') {
          // inline-block chips/badges (and blocks inside them) keep their box
          d.push('display: ' + cs2.display);
          if (/flex|grid/.test(cs2.display)) d.push('align-items: ' + cs2.alignItems + '; justify-content: ' + cs2.justifyContent + (px(cs2.columnGap) ? '; column-gap: ' + cs2.columnGap : ''));
          if (cs2.verticalAlign !== 'baseline' && cs2.verticalAlign !== 'super' && cs2.verticalAlign !== 'sub') d.push('vertical-align: ' + cs2.verticalAlign);
          const m = [cs2.marginTop, cs2.marginRight, cs2.marginBottom, cs2.marginLeft];
          if (m.some((v) => px(v))) d.push('margin: ' + m.join(' '));
          if (clear(cs2.backgroundColor) && (px(cs2.paddingLeft) || px(cs2.paddingTop) || px(cs2.paddingRight))) d.push('padding: ' + cs2.paddingTop + ' ' + cs2.paddingRight + ' ' + cs2.paddingBottom + ' ' + cs2.paddingLeft);
          if (clear(cs2.backgroundColor) && cs2.borderRadius !== '0px' && sides.some((k) => borderOn(cs2, k))) d.push('border-radius: ' + cs2.borderRadius);
          if (!c.textContent.trim()) { const b = c.getBoundingClientRect(); d.push('width: ' + rd(b.width) + 'px; height: ' + rd(b.height) + 'px'); }
        }
        if (cs2.display === 'inline') {
          // inline spans: horizontal spacing still matters (e.g. a gap after a badge)
          if (px(cs2.marginLeft) || px(cs2.marginRight)) d.push('margin-left: ' + cs2.marginLeft + '; margin-right: ' + cs2.marginRight);
          if (clear(cs2.backgroundColor) && (px(cs2.paddingLeft) || px(cs2.paddingRight))) d.push('padding-left: ' + cs2.paddingLeft + '; padding-right: ' + cs2.paddingRight);
        }
        sides.forEach((k) => { if (borderOn(cs2, k) && !borderOn(ps, k)) d.push('border-' + k.toLowerCase() + ': ' + cs2['border' + k + 'Width'] + ' ' + cs2['border' + k + 'Style'] + ' ' + cs2['border' + k + 'Color']); });
        if (cs2.lineHeight !== ps.lineHeight && cs2.display !== 'inline') d.push('line-height: ' + cs2.lineHeight);
        if (cs2.textShadow !== ps.textShadow && cs2.textShadow !== 'none') d.push('text-shadow: ' + cs2.textShadow);
        const inner = walk(c, cs2);
        if (d.length) { changed = true; out += '<span style="' + esc(d.join('; ')) + '">' + inner + '</span>'; } else out += inner;
      }
      return out;
    };
    const html = walk(el, base).trim();
    return changed ? html : null;
  }

  function inlineOnly(el, depth) {
    for (const n of el.childNodes) {
      if (n.nodeType !== 1) continue;
      const t = tagOf(n);
      if (t === 'BR' || SKIP[t]) continue;
      const s = cs(n);
      if (s.display === 'none' || srOnly(n, s)) continue;
      if (t === 'IMG' || t === 'SVG') {
        // small inline images/icons can stay inside rich text
        const fs = px(cs(el).fontSize) || 16;
        if (s.display.indexOf('inline') === 0 && n.getBoundingClientRect().height <= fs * 2.5) continue;
        return false;
      }
      if (REPLACED[t]) return false;
      if (s.display.indexOf('inline') !== 0 && s.display !== 'contents') return false;
      if (s.position === 'absolute' || s.position === 'fixed') return false;
      if (s.display !== 'inline' && s.display !== 'contents') {
        // Small inline-blocks (badges, chips, icon wrappers) flow with the text: keep them inside rich text
        const fs = px(cs(el).fontSize) || 16;
        if (n.getBoundingClientRect().height > fs * 3.2 || n.getElementsByTagName('*').length > 30) return false;
        if (n.querySelector('img,video,canvas,iframe,input,textarea,select,button')) {
          const big = Array.from(n.querySelectorAll('img,video,canvas,iframe')).some((m) => m.getBoundingClientRect().height > fs * 2.5);
          if (big || n.querySelector('input,textarea,select,video,canvas,iframe')) return false;
        }
        continue;
      }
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
      const src = el.querySelectorAll('*'), dst = c.querySelectorAll('*');
      for (let i = 0; i < src.length && i < 600; i++) {
        const k = win.getComputedStyle(src[i]);
        const d = dst[i];
        if (!d || !d.setAttribute) continue;
        // CSS variables can't resolve inside a standalone SVG image: resolve any var() in attributes first
        for (const at of Array.from(d.attributes || [])) {
          if (at.value.indexOf('var(') >= 0) { const v = k.getPropertyValue(at.name); if (v) d.setAttribute(at.name, v.replace(/url\(\s*["']?[^#"')]*#([^"')]+)["']?\s*\)/g, 'url(#$1)')); }
        }
        ['fill', 'stroke', 'stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stop-color', 'stop-opacity', 'flood-color', 'flood-opacity'].forEach((p) => {
          let v = k.getPropertyValue(p);
          if (!v || v === 'normal') return;
          // computed url(#gradient) comes back as an absolute page URL, which breaks inside a standalone SVG image
          v = v.replace(/url\(\s*["']?[^#"')]*#([^"')]+)["']?\s*\)/g, 'url(#$1)');
          d.setAttribute(p, v);
        });
      }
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
    if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse' || parseFloat(s.opacity) === 0 || srOnly(el, s)) return [];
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
    // <picture> is treated as a container: its <img> keeps its own box (often wider than the picture and clipped)
    if (t === 'IMG' || (t === 'PICTURE' && !EXACT)) {
      const img = t === 'PICTURE' ? el.querySelector('img') : el;
      const src = img ? imgSrc(img) : '';
      if (!src) return null;
      n = node('image', el, 'IMG', r);
      n.src = src;
      n.name = (img.getAttribute('alt') || 'Image').slice(0, 28) || 'Image';
      boxStyle(s, n.style, el);
      if (s.objectFit && s.objectFit !== 'cover') css(n.style, 'object-fit: ' + s.objectFit);
      if (EXACT && s.objectPosition && s.objectPosition !== '50% 50%') css(n.style, 'object-position: ' + s.objectPosition);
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
      const sr = rectOf(el);
      n.crop = [sr.x, sr.y, sr.w, sr.h, cropKey]; // replaced by an isolated capture (extension) or a screenshot crop
      try { el.setAttribute('data-uid-crop', String(cropKey)); } catch (e) { /* read-only */ }
      cropKey++;
      n.name = t === 'VIDEO' ? 'Video' : t === 'CANVAS' ? 'Canvas' : 'Embed';
      boxStyle(s, n.style, el);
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
        // What's actually visible: a typed value, else the placeholder (unless the site hides it, e.g. floating labels)
        const ph = win.getComputedStyle(el, '::placeholder');
        const phHidden = clear(ph.color) || parseFloat(ph.opacity) === 0;
        n.placeholder = t === 'SELECT' ? ((el.options[el.selectedIndex] || {}).text || '') : (el.value || (phHidden ? '' : el.getAttribute('placeholder') || ''));
        n.name = el.getAttribute('aria-label') || el.getAttribute('name') || 'Input';
      }
      boxStyle(s, n.style, el);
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
        boxStyle(s, n.style, el);
        typography(s, n.style);
        const rich = richHtml(el, s);
        if (rich) n.html = rich;
        if (EXACT) {
          const spacers = floatSpacers(el, rectOf(el));
          if (spacers) n.html = spacers + (n.html || esc(text).replace(/\n/g, '<br>'));
        }
        if (EXACT && /flex|grid/.test(s.display)) css(n.style, 'display: ' + (s.display.indexOf('inline') === 0 ? 'inline-flex' : 'flex') + '; flex-direction: ' + (s.flexDirection || 'row') + '; align-items: ' + (s.alignItems === 'normal' ? 'stretch' : s.alignItems) + '; justify-content: ' + (s.justifyContent === 'normal' ? 'flex-start' : s.justifyContent) + (px(s.columnGap) ? '; column-gap: ' + s.columnGap : ''));
        const lh = s.lineHeight === 'normal' ? fs * 1.2 : px(s.lineHeight);
        const single = r.h - px(s.paddingTop) - px(s.paddingBottom) < lh * 1.6;
        if (kind === 'text' || kind === 'heading') {
          if (single && !n.style.textAlign && !hasBox(s)) { n.style.width = 'auto'; css(n.style, 'white-space: nowrap'); }
        } else if (single) css(n.style, 'white-space: nowrap');
        if (kind === 'button' || kind === 'badge') n.style.alignSelf = 'auto';
      } else {
        const inner = { x: r.x + px(s.borderLeftWidth), y: r.y + px(s.borderTopWidth) };
        const children = EXACT ? kidsX(el, inner) : kids(el);
        const box = hasBox(s);
        const pseudoKids = EXACT ? pseudos(el, s, r) : [];
        if (!children.length && !box && !pseudoKids.length) return null;
        n = node(box ? 'frame' : 'stack', el, t, r);
        boxStyle(s, n.style, el);
        const effects = n.style.opacity != null || n.style.zIndex != null || n.style.customCss || n.style.backdropBlur || s.zIndex !== 'auto' || (s.transform && s.transform !== 'none');
        if (!box && !effects && !pseudoKids.length && children.length === 1 && !n.style.padding && !n.style.overflow && Math.abs(children[0].w - r.w) < 1 && Math.abs(children[0].h - r.h) < 1) {
          count--;
          return children[0];
        }
        if (EXACT) {
          n.children = pseudoKids.filter((p) => p.before).concat(children, pseudoKids.filter((p) => !p.before));
          n.children.forEach((p) => delete p.before);
          n.style.layout = 'absolute';
          delete n.style.padding; // children carry exact positions already
        } else {
          n.children = children;
          layout(n, s, r, children, true);
        }
      }
    }
    if (EXACT) {
      const textish = n.kind === 'text' || n.kind === 'heading';
      if ((n.kind === 'button' || n.kind === 'badge') && !/flex|grid/.test(s.display)) css(n.style, 'display: block');
      if (n.style.width == null) n.style.width = String(textish ? Math.ceil(r.w + 1) : rd(r.w));
      if (n.style.height == null && (!textish || /flex|grid/.test(s.display) || hasBox(s))) n.style.height = String(rd(r.h));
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

  // ───────── Exact mode: every element keeps its measured box, positioned inside its parent's padding box ─────────
  // Positions come from the *untransformed* layout box (offset chain), and each element's own CSS transform is
  // re-applied on top, so scaled/rotated/perspective content renders exactly like the site does.
  const lcache = new Map();
  function layoutRect(el) {
    if (lcache.has(el)) return lcache.get(el);
    const bb = rectOf(el);
    let r = bb;
    if (el.offsetWidth === undefined) {
      // SVG and other non-HTML elements: offset relative to the parent's box
      const p = el.parentElement;
      if (p) { const pl = layoutRect(p), pb = rectOf(p); r = { x: rd(pl.x + bb.x - pb.x), y: rd(pl.y + bb.y - pb.y), w: bb.w, h: bb.h }; }
    } else {
      const op = el.offsetParent;
      let x, y;
      if (!op || (op === body && cs(body).position === 'static')) { x = el.offsetLeft; y = el.offsetTop; }
      else { const pr = layoutRect(op); x = pr.x + op.clientLeft + el.offsetLeft; y = pr.y + op.clientTop + el.offsetTop; }
      if (!op && cs(el).position === 'fixed') { x = bb.x; y = bb.y; }
      const w = el.offsetWidth, h = el.offsetHeight;
      // offset* are whole pixels; prefer the precise bounding box whenever it agrees (no transforms involved)
      r = Math.abs(bb.x - x) <= 1 && Math.abs(bb.y - y) <= 1 && Math.abs(bb.w - w) <= 1 && Math.abs(bb.h - h) <= 1 ? bb : { x, y, w, h };
    }
    lcache.set(el, r);
    return r;
  }
  // Map a screen-space rect inside `parent` into layout space
  const toLayout = (parent, sr) => { const pl = layoutRect(parent), pb = rectOf(parent); return { x: rd(pl.x + sr.x - pb.x), y: rd(pl.y + sr.y - pb.y), w: sr.w, h: sr.h }; };
  let cropKey = 0;

  function convX(el, origin) {
    if (count >= MAX || el.nodeType !== 1) return [];
    const t = tagOf(el);
    if (SKIP[t] || t === 'BR') return [];
    const s = cs(el);
    if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse' || parseFloat(s.opacity) === 0 || srOnly(el, s)) return [];
    if (s.display === 'contents') return kidsX(el, origin);
    const r = rectOf(el);
    if (r.w < 1 || r.h < 1) {
      // Zero-size wrappers often hold visible absolutely-positioned children (menus, carousels, decorations)
      return /hidden|clip/.test(s.overflowX + s.overflowY) ? [] : kidsX(el, origin);
    }
    if (r.x + r.w <= 0 || r.x >= docW + 2 || r.y >= MAX_H || r.y + r.h <= 0) return [];
    const box = layoutRect(el);
    const tf = s.transform && s.transform !== 'none' ? s.transform : null;
    if (s.position === 'fixed') {
      if (r.w >= docW * 0.98 && r.h >= win.innerHeight * 0.9 && !hasBox(s)) return [];
      const n = build(el, t, s, box);
      if (!n) return [];
      n.x = box.x; n.y = box.y; n.abs = true;
      if (tf) css(n.style, 'transform: ' + tf + '; transform-origin: ' + s.transformOrigin);
      floating.push(n);
      return [];
    }
    const n = build(el, t, s, box);
    if (!n) return [];
    // z-index also applies to static flex/grid items
    if (s.zIndex !== 'auto' && s.position === 'static' && n.style.zIndex == null && el.parentElement && /flex|grid/.test(cs(el.parentElement).display)) n.style.zIndex = parseInt(s.zIndex, 10) || 0;
    n.x = rd(box.x - origin.x);
    n.y = rd(box.y - origin.y);
    if (tf) css(n.style, 'transform: ' + tf + '; transform-origin: ' + s.transformOrigin);
    return [n];
  }

  function kidsX(el, origin) {
    const out = [];
    for (const c of el.childNodes) {
      if (count >= MAX) break;
      if (c.nodeType === 1) { const r = convX(c, origin); for (const x of r) out.push(x); }
      else if (c.nodeType === 3 && c.textContent.trim()) {
        const range = doc.createRange();
        range.selectNodeContents(c);
        const b = range.getBoundingClientRect();
        if (b.width < 1 || b.height < 1) continue;
        const lines = range.getClientRects().length;
        const r = toLayout(el, { x: rd(b.left - R.left), y: rd(b.top - R.top), w: rd(b.width), h: rd(b.height) });
        const n = node('text', el, 'SPAN', r, c.textContent);
        n.text = c.textContent.replace(/\s+/g, ' ').trim();
        typography(cs(el), n.style);
        n.x = rd(r.x - origin.x); n.y = rd(r.y - origin.y);
        if (lines > 1) n.style.width = String(Math.ceil(r.w + 1));
        else { n.style.width = 'auto'; css(n.style, 'white-space: nowrap'); }
        out.push(n);
      }
    }
    return out;
  }

  // ::before / ::after with visible content (icons, decorations, badges)
  function pseudos(el, s, r) {
    const out = [];
    const bl = px(s.borderLeftWidth), bt = px(s.borderTopWidth);
    const pw = r.w - bl - px(s.borderRightWidth), ph = r.h - bt - px(s.borderBottomWidth);
    ['::before', '::after'].forEach((which) => {
      const ps = win.getComputedStyle(el, which);
      const content = ps.content;
      if (!content || content === 'none' || content === 'normal' || ps.display === 'none') return;
      const str = /^["']/.test(content) ? content.slice(1, -1).replace(/\\([0-9a-fA-F]{1,6})\s?/g, (m, h) => String.fromCodePoint(parseInt(h, 16))) : '';
      const img = (content.match(/^url\(["']?([^"')]+)["']?\)/) || [])[1];
      const box = hasBox(ps);
      if (!str.trim() && !box && !img) return;
      const w = px(ps.width), h = px(ps.height);
      let x, y;
      if (ps.position === 'absolute' || ps.position === 'fixed') {
        x = ps.left !== 'auto' ? px(ps.left) : ps.right !== 'auto' ? pw - px(ps.right) - w : px(s.paddingLeft);
        y = ps.top !== 'auto' ? px(ps.top) : ps.bottom !== 'auto' ? ph - px(ps.bottom) - h : px(s.paddingTop);
      } else if (which === '::before') { x = px(s.paddingLeft) + px(ps.marginLeft); y = px(s.paddingTop) + px(ps.marginTop); }
      else { x = pw - px(s.paddingRight) - (w || 0) - px(ps.marginRight); y = px(s.paddingTop) + px(ps.marginTop); }
      const n = { kind: img ? 'image' : str.trim() ? 'text' : 'frame', tag: 'pseudo', name: which.slice(2), x: rd(x), y: rd(y), w, h, style: {}, children: [], before: which === '::before' };
      count++;
      if (img) n.src = abs(img);
      boxStyle(ps, n.style);
      if (str.trim()) { n.text = str; typography(ps, n.style); css(n.style, 'white-space: pre'); }
      n.style.width = w ? String(rd(w)) : 'auto';
      if (h) n.style.height = String(rd(h));
      if (ps.transform && ps.transform !== 'none') css(n.style, 'transform: ' + ps.transform + '; transform-origin: ' + ps.transformOrigin);
      out.push(n);
    });
    return out;
  }

  // Web fonts: @font-face rules from readable stylesheets; cross-origin sheets are listed for the editor to fetch.
  const fontFaces = [];
  const sheets = [];
  const unq = (v) => (v || '').trim().replace(/^["']|["']$/g, '');
  function collectRules(rules, base) {
    for (const rule of Array.from(rules)) {
      if (rule.type === 5) {
        const st = rule.style;
        const src = (st.getPropertyValue('src') || '').replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (m, u) => { try { return 'url("' + new URL(u, base).href + '")'; } catch (e) { return m; } });
        fontFaces.push({ family: unq(st.getPropertyValue('font-family')), src, weight: st.getPropertyValue('font-weight') || 'normal', style: st.getPropertyValue('font-style') || 'normal', unicodeRange: st.getPropertyValue('unicode-range') || '' });
      } else if (rule.type === 3) {
        try { collectRules(rule.styleSheet.cssRules, rule.styleSheet.href || base); } catch (e) { if (rule.href) { try { sheets.push(new URL(rule.href, base).href); } catch (e2) { /* skip */ } } }
      } else if (rule.cssRules) {
        collectRules(rule.cssRules, base);
      }
    }
  }
  for (const sh of Array.from(doc.styleSheets)) {
    try { collectRules(sh.cssRules, sh.href || doc.baseURI); } catch (e) { if (sh.href) sheets.push(sh.href); }
  }

  // ── Page root
  const bs = body ? cs(body) : cs(root);
  const rs = cs(root);
  const page = { kind: 'frame', tag: 'body', name: 'Page', x: 0, y: 0, w: docW, h: docH, style: {}, children: [] };
  page.style.background = !clear(bs.backgroundColor) ? bs.backgroundColor : !clear(rs.backgroundColor) ? rs.backgroundColor : '#ffffff';
  if (bs.backgroundImage !== 'none') boxStyle(bs, page.style);
  page.style.width = String(docW);
  page.style.minHeight = String(Math.round(docH));
  if (EXACT) {
    css(page.style, 'color-scheme: ' + (rs.colorScheme && rs.colorScheme !== 'normal' ? rs.colorScheme.split(' ')[0] : 'light'));
    page.children = body ? kidsX(body, { x: 0, y: 0 }) : [];
    page.style.layout = 'absolute';
    page.style.height = String(Math.round(docH));
    page.style.overflow = 'hidden';
    delete page.style.minHeight;
  } else {
    page.children = body ? kids(body) : [];
    const fake = { display: bs.display, flexDirection: bs.flexDirection, flexWrap: bs.flexWrap, columnGap: bs.columnGap, rowGap: bs.rowGap, alignItems: bs.alignItems, justifyContent: bs.justifyContent, gridTemplateColumns: bs.gridTemplateColumns };
    layout(page, fake, { x: 0, y: 0, w: docW, h: docH }, page.children, false);
    delete page.style.minHeight;
    page.style.minHeight = String(Math.round(docH));
  }

  const strip = (n) => { delete n.m; delete n.style._focused; if (n.style.css) { n.style.customCss = n.style.css.join('; '); delete n.style.css; } n.children.forEach(strip); };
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
    mode: EXACT ? 'exact' : 'flow',
    cropCount: cropKey,
    vw: win.innerWidth,
    fontFaces: fontFaces.filter((f) => usedFamilies[f.family.toLowerCase()]),
    sheets: sheets,
    usedFamilies: Object.keys(usedFamilies).map((k) => usedFamilies[k]),
    usedFaces: Object.keys(usedFaces).reduce((o, k) => { o[k] = Object.keys(usedFaces[k]); return o; }, {}),
  };
}

/* Resolve the @font-face files a captured page actually renders and embed them as data: URLs.
 * Shared by the extension (runs inside the page, so requests carry the page's origin/referrer) and link imports. */
async function uiFonts(p, fetchText, fetchData, onStatus) {
  onStatus = onStatus || function () {};
  const used = new Set((p.usedFamilies || []).map((f) => f.toLowerCase()));
  if (!used.size) return [];
  const faces = (p.fontFaces || []).slice();
  const parse = (css, base) => {
    const out = [];
    const re = /@font-face\s*{([^}]*)}/g;
    let m;
    while ((m = re.exec(css))) {
      const body = m[1];
      const get = (k) => { const r = new RegExp('(?:^|;)\\s*' + k + '\\s*:\\s*([^;]+)', 'i').exec(body); return r ? r[1].trim() : ''; };
      const src = get('src').replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (mm, u) => { try { return 'url("' + new URL(u, base).href + '")'; } catch (e) { return mm; } });
      out.push({ family: get('font-family').replace(/^["']|["']$/g, ''), src: src, weight: get('font-weight') || 'normal', style: get('font-style') || 'normal', unicodeRange: get('unicode-range') });
    }
    return out;
  };
  const sheets = Array.from(new Set(p.sheets || [])).sort((a, b) => Number(/font|type/i.test(b)) - Number(/font|type/i.test(a))).slice(0, 40);
  if (sheets.length) onStatus('Reading ' + sheets.length + ' stylesheet' + (sheets.length > 1 ? 's' : '') + ' for fonts…');
  await Promise.all(sheets.map(async (href) => {
    try {
      const css = await fetchText(href);
      parse(css, href).forEach((f) => faces.push(f));
      const imports = css.match(/@import\s+(?:url\()?\s*["']?[^"')\s;]+/g) || [];
      for (const im of imports.slice(0, 5)) {
        try {
          const u = new URL(im.replace(/@import\s+(?:url\()?\s*["']?/, ''), href).href;
          parse(await fetchText(u), u).forEach((f) => faces.push(f));
        } catch (e) { /* skip */ }
      }
    } catch (e) { /* unreadable sheet */ }
  }));
  const coversLatin = (range) => !range.trim() || range.split(',').some((part) => {
    const m = part.trim().replace(/^U\+/i, '').split('-');
    const lo = parseInt(m[0].replace(/\?/g, '0'), 16), hi = parseInt((m[1] || m[0]).replace(/\?/g, 'F'), 16);
    return lo <= 0x61 && hi >= 0x41;
  });
  const combos = p.usedFaces || {};
  const rendered = (f) => {
    const list = combos[f.family.toLowerCase()];
    if (!list) return true;
    const ws = (f.weight === 'normal' ? '400' : f.weight === 'bold' ? '700' : f.weight).split(/\s+/).map((w) => parseInt(w, 10));
    const italic = /italic|oblique/.test(f.style);
    return list.some((c) => {
      const parts = c.split('|');
      const wn = parseInt(parts[0], 10);
      return (parts[1] === 'italic') === italic && (ws[1] ? wn >= ws[0] && wn <= ws[1] : Math.abs(wn - ws[0]) < 1);
    });
  };
  const pickUrl = (src) => {
    const re = /url\(\s*"([^"]+)"\s*\)\s*(?:format\(\s*["']?([\w-]+)["']?\s*\))?/g;
    const urls = [];
    let m;
    while ((m = re.exec(src))) urls.push({ url: m[1], fmt: (m[2] || '').toLowerCase() });
    const rank = (u) => (u.fmt.indexOf('woff2') >= 0 || /\.woff2(\?|$)/i.test(u.url) ? 0 : u.fmt.indexOf('woff') >= 0 || /\.woff(\?|$)/i.test(u.url) ? 1 : /truetype|opentype/.test(u.fmt) || /\.(ttf|otf)(\?|$)/i.test(u.url) ? 2 : /^data:(font|application)/.test(u.url) ? 3 : 9);
    const best = urls.filter((u) => rank(u) < 9).sort((a, b) => rank(a) - rank(b))[0];
    return best ? best.url : null;
  };
  const seen = {};
  const wanted = faces.filter((f) => {
    if (!used.has(f.family.toLowerCase()) || !coversLatin(f.unicodeRange || '') || !rendered(f)) return false;
    const url = pickUrl(f.src);
    if (!url) return false;
    const key = f.family + '|' + f.weight + '|' + f.style + '|' + url;
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  }).slice(0, 48);
  if (!wanted.length) return [];
  onStatus('Embedding ' + wanted.length + ' web font file' + (wanted.length > 1 ? 's' : '') + '…');
  let total = 0;
  const out = [];
  await Promise.all(wanted.map(async (f) => {
    const url = pickUrl(f.src);
    try {
      const data = url.indexOf('data:') === 0 ? url : await fetchData(url);
      if (!/^data:/.test(data) || data.length < 200) return;
      total += data.length;
      if (total > 12000000) return;
      out.push({ family: f.family, src: data, url: url, weight: f.weight, style: f.style, unicodeRange: f.unicodeRange || undefined });
    } catch (e) {
      if (typeof console !== 'undefined') console.warn('[ui-designer] font not embedded:', f.family, f.weight, url, e && e.message ? e.message : e);
    }
  }));
  return out;
}
