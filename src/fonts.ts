export type FontCat = 'sans' | 'serif' | 'mono' | 'display';

export interface FontDef {
  name: string;
  spec: string; // google fonts axis spec ('' = default weight only)
  cat: FontCat;
  overused?: boolean;
}

const W = 'wght@400;500;600;700';

export const FONTS: FontDef[] = [
  { name: 'Fraunces', spec: 'wght@300;400;600;700', cat: 'serif' },
  { name: 'Newsreader', spec: W, cat: 'serif' },
  { name: 'Instrument Serif', spec: 'ital@0;1', cat: 'serif' },
  { name: 'Young Serif', spec: '', cat: 'serif' },
  { name: 'Source Serif 4', spec: W, cat: 'serif' },
  { name: 'Libre Caslon Text', spec: 'wght@400;700', cat: 'serif' },
  { name: 'Bricolage Grotesque', spec: W, cat: 'display' },
  { name: 'Syne', spec: W, cat: 'display' },
  { name: 'Space Grotesk', spec: W, cat: 'display' },
  { name: 'Schibsted Grotesk', spec: W, cat: 'sans' },
  { name: 'Instrument Sans', spec: W, cat: 'sans' },
  { name: 'Hanken Grotesk', spec: W, cat: 'sans' },
  { name: 'Work Sans', spec: W, cat: 'sans' },
  { name: 'Archivo', spec: W, cat: 'sans' },
  { name: 'Epilogue', spec: W, cat: 'sans' },
  { name: 'Manrope', spec: W, cat: 'sans' },
  { name: 'IBM Plex Sans', spec: W, cat: 'sans' },
  { name: 'Geist', spec: W, cat: 'sans' },
  { name: 'DM Sans', spec: W, cat: 'sans' },
  { name: 'Outfit', spec: W, cat: 'sans' },
  { name: 'Inter', spec: W, cat: 'sans', overused: true },
  { name: 'Roboto', spec: W, cat: 'sans', overused: true },
  { name: 'Poppins', spec: W, cat: 'sans', overused: true },
  { name: 'JetBrains Mono', spec: 'wght@400;500;700', cat: 'mono' },
  { name: 'IBM Plex Mono', spec: 'wght@400;500;600', cat: 'mono' },
  { name: 'Geist Mono', spec: 'wght@400;500;600', cat: 'mono' },
];

/** "Georgia, serif" → "Georgia" */
export const primaryFont = (name: string) => name.split(',')[0].trim().replace(/^["']|["']$/g, '');
export const fontDef = (name: string) => FONTS.find((f) => f.name.toLowerCase() === primaryFont(name).toLowerCase());
const GENERIC_FAMILY = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|-apple-system|blinkmacsystemfont|emoji|math)$/i;

export function fontStack(name: string) {
  if (GENERIC_FAMILY.test(name.trim())) return name.trim(); // "sans-serif" must stay unquoted to stay generic
  if (name.includes(',')) {
    // Already a stack (imported sites): quote named families, keep generics bare
    return name.split(',').map((f) => f.trim().replace(/^["']|["']$/g, '')).filter(Boolean)
      .map((f) => (GENERIC_FAMILY.test(f) ? f : `"${f}"`)).join(', ');
  }
  const d = fontDef(name);
  const fallback = d?.cat === 'serif' ? 'Georgia, serif' : d?.cat === 'mono' ? 'ui-monospace, monospace' : 'system-ui, sans-serif';
  return `"${name}", ${fallback}`;
}

export function googleFontUrl(name: string) {
  const d = fontDef(name);
  const fam = encodeURIComponent(primaryFont(name)).replace(/%20/g, '+');
  const spec = d ? d.spec : '';
  return `https://fonts.googleapis.com/css2?family=${fam}${spec ? ':' + spec : ''}&display=swap`;
}
