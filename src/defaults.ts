import type { Anim, Design, Meta, NodeStyle, NodeType, Tokens, UINode } from './types';
import { uid } from './tree';
import { ANIM_PRESETS, mkAnim } from './animation';

const BASE: Record<NodeType, { name: string; style: NodeStyle; extra?: Partial<UINode> }> = {
  frame: {
    name: 'Frame',
    style: { width: '320', height: 'auto', direction: 'column', gap: 12, padding: '24', background: '$surface', radius: '$md', borderWidth: 1, borderStyle: 'solid', borderColor: '$line', align: 'stretch', justify: 'flex-start' },
  },
  stack: { name: 'Stack', style: { width: 'auto', height: 'auto', direction: 'row', gap: 8, align: 'center', justify: 'flex-start' } },
  heading: {
    name: 'Heading', extra: { text: 'A heading with a point of view' },
    style: { fontFamily: '$heading', fontSize: '$2xl', fontWeight: 600, lineHeight: 1.15, letterSpacing: -0.02, color: '$ink' },
  },
  text: {
    name: 'Text', extra: { text: 'Say one concrete thing a real person would say.' },
    style: { fontFamily: '$body', fontSize: '$base', lineHeight: 1.55, color: '$muted' },
  },
  button: {
    name: 'Button', extra: { text: 'Get started' },
    style: { padding: '10 18', gap: 8, background: '$accent', color: '$accent-ink', radius: '$sm', fontFamily: '$body', fontSize: '$sm', fontWeight: 600, alignSelf: 'flex-start' },
  },
  input: {
    name: 'Input', extra: { placeholder: 'you@studio.com' },
    style: { width: 'fill', padding: '10 12', background: '$bg', color: '$ink', borderWidth: 1, borderStyle: 'solid', borderColor: '$line', radius: '$sm', fontFamily: '$body', fontSize: '$sm' },
  },
  image: { name: 'Image', extra: { src: '' }, style: { width: 'fill', height: '180', radius: '$sm', background: '$line' } },
  divider: { name: 'Divider', style: { width: 'fill', height: '1', background: '$line' } },
  badge: {
    name: 'Badge', extra: { text: 'Beta' },
    style: { padding: '4 8', radius: '$full', background: '$line', color: '$ink', fontFamily: '$body', fontSize: '$xs', fontWeight: 600, letterSpacing: 0.01, alignSelf: 'flex-start' },
  },
  avatar: {
    name: 'Avatar', extra: { text: 'JM', src: '' },
    style: { width: '40', height: '40', radius: '$full', background: '$accent', color: '$accent-ink', fontFamily: '$body', fontSize: '$sm', fontWeight: 600 },
  },
  icon: { name: 'Icon', extra: { icon: 'arrow-right' }, style: { width: '20', height: '20', color: '$ink' } },
  toggle: { name: 'Toggle', extra: { checked: true }, style: { width: '40', height: '22', color: '$accent', background: '$line', radius: '$full' } },
};

export interface El extends Partial<Omit<UINode, 'style' | 'children'>> { style?: NodeStyle; children?: UINode[] }

export function makeNode(type: NodeType, p: El = {}): UINode {
  const b = BASE[type];
  return {
    id: uid(type), type, name: b.name, x: 0, y: 0, animations: [], ...b.extra, ...p,
    style: { ...b.style, ...p.style },
    children: p.children ?? [],
  } as UINode;
}

const el = makeNode;
const H = (text: string, style: NodeStyle = {}, p: El = {}) => el('heading', { text, style, name: p.name ?? 'Heading', ...p });
const T = (text: string, style: NodeStyle = {}, p: El = {}) => el('text', { text, style, name: p.name ?? 'Text', ...p });
const B = (text: string, style: NodeStyle = {}, p: El = {}) => el('button', { text, style, ...p });
const S = (children: UINode[], style: NodeStyle = {}, p: El = {}) => el('stack', { children, style, ...p });
const F = (children: UINode[], style: NodeStyle = {}, p: El = {}) => el('frame', { children, style, ...p });

const preset = (name: string, delay = 0, extra: Partial<Anim> = {}): Anim => {
  const a = ANIM_PRESETS.find((p) => p.name === name)!.make();
  return { ...a, delay, ...extra };
};
const secondary: NodeStyle = { background: 'transparent', color: '$ink', borderWidth: 1, borderStyle: 'solid', borderColor: '$line' };

// ───────────────────────────── Themes ─────────────────────────────

const motion = { fast: 140, base: 220, slow: 480, easing: 'cubic-bezier(0.2, 0, 0, 1)' };

export interface Theme { name: string; blurb: string; tokens: Tokens }

const colors = (bg: string, surface: string, ink: string, muted: string, line: string, accent: string, accentInk: string) => [
  { name: 'bg', value: bg }, { name: 'surface', value: surface }, { name: 'ink', value: ink },
  { name: 'muted', value: muted }, { name: 'line', value: line }, { name: 'accent', value: accent },
  { name: 'accent-ink', value: accentInk },
];

export const THEMES: Theme[] = [
  {
    name: 'Editorial', blurb: 'Paper, ink and one burnt-orange accent. Serif headlines.',
    tokens: {
      colors: colors('#F4EFE6', '#FBF8F2', '#1B1A17', '#6B645A', '#DDD3C3', '#C2410C', '#FFF8F1'),
      fonts: { heading: 'Fraunces', body: 'Hanken Grotesk', mono: 'IBM Plex Mono' },
      typeBase: 16, typeRatio: 1.25, spaceUnit: 4,
      radii: { sm: 3, md: 6, lg: 10, full: 999 },
      shadows: { sm: '0 1px 0 rgba(27,26,23,.06)', md: '0 1px 2px rgba(27,26,23,.06), 0 12px 32px -12px rgba(27,26,23,.18)', lg: '0 24px 60px -20px rgba(27,26,23,.28)' },
      motion,
    },
  },
  {
    name: 'Swiss', blurb: 'Grid-strict, zero radius, signal red.',
    tokens: {
      colors: colors('#FAFAF7', '#FFFFFF', '#111111', '#5C5C5C', '#E3E3DE', '#E3241B', '#FFFFFF'),
      fonts: { heading: 'Schibsted Grotesk', body: 'Schibsted Grotesk', mono: 'JetBrains Mono' },
      typeBase: 16, typeRatio: 1.333, spaceUnit: 8,
      radii: { sm: 0, md: 0, lg: 0, full: 999 },
      shadows: { sm: 'none', md: 'none', lg: '0 0 0 1px #111111' },
      motion: { ...motion, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
    },
  },
  {
    name: 'Warm Craft', blurb: 'Cream, terracotta and olive. Soft, friendly, tactile.',
    tokens: {
      colors: colors('#F6F0E4', '#FFFBF3', '#2B2621', '#75695C', '#E6DAC6', '#B4532A', '#FFF7EE'),
      fonts: { heading: 'Young Serif', body: 'Work Sans', mono: 'IBM Plex Mono' },
      typeBase: 16, typeRatio: 1.2, spaceUnit: 4,
      radii: { sm: 8, md: 14, lg: 22, full: 999 },
      shadows: { sm: '0 1px 2px rgba(80,50,20,.08)', md: '0 2px 4px rgba(80,50,20,.05), 0 14px 30px -14px rgba(80,50,20,.25)', lg: '0 30px 60px -24px rgba(80,50,20,.35)' },
      motion: { ...motion, easing: 'cubic-bezier(0.34, 1.3, 0.64, 1)' },
    },
  },
  {
    name: 'Brutalist', blurb: 'Hard edges, hard shadows, highlighter yellow.',
    tokens: {
      colors: colors('#FFFDF5', '#FFFFFF', '#111111', '#3F3F3F', '#111111', '#FFD400', '#111111'),
      fonts: { heading: 'Space Grotesk', body: 'Space Grotesk', mono: 'JetBrains Mono' },
      typeBase: 16, typeRatio: 1.414, spaceUnit: 8,
      radii: { sm: 0, md: 0, lg: 0, full: 999 },
      shadows: { sm: '3px 3px 0 #111111', md: '5px 5px 0 #111111', lg: '8px 8px 0 #111111' },
      motion: { fast: 80, base: 120, slow: 240, easing: 'steps(4, end)' },
    },
  },
  {
    name: 'Dark Studio', blurb: 'Warm charcoal, bone text, amber accent.',
    tokens: {
      colors: colors('#141413', '#1D1C1A', '#ECE8DF', '#9A958A', '#2E2C29', '#E8B84A', '#1A1408'),
      fonts: { heading: 'Bricolage Grotesque', body: 'IBM Plex Sans', mono: 'IBM Plex Mono' },
      typeBase: 15, typeRatio: 1.25, spaceUnit: 4,
      radii: { sm: 6, md: 10, lg: 16, full: 999 },
      shadows: { sm: '0 1px 0 rgba(255,255,255,.04) inset', md: '0 1px 0 rgba(255,255,255,.05) inset, 0 16px 40px -16px rgba(0,0,0,.6)', lg: '0 30px 80px -20px rgba(0,0,0,.7)' },
      motion,
    },
  },
  {
    name: 'Soft Utility', blurb: 'Calm product UI. Forest green, quiet greys.',
    tokens: {
      colors: colors('#F5F6F4', '#FFFFFF', '#16181A', '#5E6560', '#E2E5E1', '#2F6F4E', '#F3FBF6'),
      fonts: { heading: 'Manrope', body: 'Manrope', mono: 'Geist Mono' },
      typeBase: 15, typeRatio: 1.2, spaceUnit: 4,
      radii: { sm: 6, md: 10, lg: 14, full: 999 },
      shadows: { sm: '0 1px 2px rgba(22,24,26,.06)', md: '0 1px 2px rgba(22,24,26,.04), 0 8px 24px -8px rgba(22,24,26,.14)', lg: '0 24px 48px -16px rgba(22,24,26,.22)' },
      motion,
    },
  },
];

export const cloneTokens = (t: Tokens): Tokens => JSON.parse(JSON.stringify(t));

// ───────────────────────────── Blocks (insertable compositions) ─────────────────────────────

export const BLOCKS: { id: string; name: string; make: () => UINode }[] = [
  {
    id: 'card', name: 'Card', make: () => F([
      el('badge', { text: 'Field notes' }),
      H('Three things we learned shipping in public', { fontSize: '$xl' }),
      T('Short, specific, and written like a person who was there.'),
      B('Read the notes', { alignSelf: 'flex-start' }),
    ], { width: '340', gap: 14 }, { name: 'Card' }),
  },
  {
    id: 'nav', name: 'Nav bar', make: () => S([
      H('Northwind', { fontSize: '$lg', fontWeight: 700 }, { name: 'Brand' }),
      S([T('Product', { color: '$ink', fontSize: '$sm' }), T('Pricing', { color: '$ink', fontSize: '$sm' }), T('Changelog', { color: '$ink', fontSize: '$sm' })], { gap: 28 }, { name: 'Links' }),
      B('Sign in', secondary),
    ], { width: '960', justify: 'space-between', padding: '16 0' }, { name: 'Nav bar' }),
  },
  {
    id: 'buttons', name: 'Button pair', make: () => S([
      B('Start free'),
      B('Book a demo', secondary),
    ], { gap: 10 }, { name: 'Actions' }),
  },
  {
    id: 'field', name: 'Form field', make: () => S([
      T('Work email', { color: '$ink', fontSize: '$sm', fontWeight: 500 }, { name: 'Label' }),
      el('input'),
      T('We only use this for receipts.', { fontSize: '$xs' }, { name: 'Hint' }),
    ], { direction: 'column', align: 'stretch', gap: 6, width: '320' }, { name: 'Field' }),
  },
  {
    id: 'stat', name: 'Stat', make: () => F([
      T('Median reply time', { fontSize: '$sm' }, { name: 'Label' }),
      H('3m 12s', { fontSize: '$3xl', fontFamily: '$mono', fontWeight: 500 }, { name: 'Value' }),
      T('↓ 41s from last week', { fontSize: '$xs', color: '$accent' }, { name: 'Delta' }),
    ], { width: '220', gap: 6, padding: '20' }, { name: 'Stat' }),
  },
  {
    id: 'quote', name: 'Testimonial', make: () => F([
      T('“We cut our onboarding call from forty minutes to twelve. The checklist does the talking now.”', { fontFamily: '$heading', fontSize: '$lg', color: '$ink', lineHeight: 1.4 }, { name: 'Quote' }),
      S([
        el('avatar', { text: 'RK' }),
        S([T('Rosa Kaminski', { color: '$ink', fontWeight: 600, fontSize: '$sm' }), T('Ops lead, Halden Freight', { fontSize: '$xs' })], { direction: 'column', gap: 2, align: 'flex-start' }),
      ], { gap: 12 }, { name: 'Person' }),
    ], { width: '420', gap: 20, padding: '28' }, { name: 'Testimonial' }),
  },
  {
    id: 'bubble', name: 'Chat bubble', make: () => F([
      T('Moved your 3pm to Thursday — Lena confirmed.', { color: '$ink', fontSize: '$sm' }),
    ], { width: 'auto', maxWidth: '280', padding: '10 14', radius: '4px 16px 16px 16px', borderWidth: 0, alignSelf: 'flex-start' }, { name: 'Bubble' }),
  },
  {
    id: 'feature', name: 'Feature row', make: () => S([
      el('icon', { icon: 'bookmark', style: { width: '22', height: '22', color: '$accent' } }),
      S([H('Sources stay attached', { fontSize: '$base', fontWeight: 600 }), T('Every quote keeps its page number, even after you rewrite it.', { fontSize: '$sm' })], { direction: 'column', gap: 4, align: 'flex-start', width: 'fill' }),
    ], { gap: 14, align: 'flex-start', width: '360' }, { name: 'Feature' }),
  },
];

// ───────────────────────────── Templates (full layouts) ─────────────────────────────

export interface Template { id: string; name: string; blurb: string; theme: string; artboard: Design['artboard']; make: () => UINode[] }

const at = (n: UINode, x: number, y: number) => ({ ...n, x, y });

export const TEMPLATES: Template[] = [
  {
    id: 'hero', name: 'Landing hero', blurb: 'Asymmetric hero with a product artefact.', theme: 'Editorial',
    artboard: { width: 1440, height: 900, background: '$bg' },
    make: () => [
      at(S([
        H('Fieldnote', { fontSize: '$xl', fontWeight: 600, letterSpacing: -0.03 }, { name: 'Brand' }),
        S([T('Product', { color: '$ink', fontSize: '$sm' }), T('Pricing', { color: '$ink', fontSize: '$sm' }), T('Journal', { color: '$ink', fontSize: '$sm' })], { gap: 32 }, { name: 'Links' }),
        B('Start a notebook', { ...secondary, borderColor: '$ink' }),
      ], { width: '1312', justify: 'space-between' }, { name: 'Nav', animations: [preset('Fade in', 0)] }), 64, 36),
      at(S([
        el('badge', { text: 'Used by 4,200 working researchers', animations: [preset('Fade up', 100)] }),
        H('Notes that remember where they came from.', { fontSize: '$6xl', fontWeight: 400, lineHeight: 1.02, letterSpacing: -0.035 }, { name: 'Headline', animations: [preset('Fade up', 180)] }),
        T('Fieldnote ties every highlight back to its page, so the argument you build next month still has its receipts.', { fontSize: '$lg', maxWidth: '540' }, { name: 'Lede', animations: [preset('Fade up', 260)] }),
        S([
          B('Start free — no card', { padding: '14 22', fontSize: '$base' }, { hover: { translateY: -1, background: '$ink' } }),
          B('See a sample notebook', { background: 'transparent', color: '$ink', padding: '14 4', fontSize: '$base' }, { name: 'Text link', hover: { color: '$accent' } }),
        ], { gap: 16 }, { name: 'Actions', animations: [preset('Fade up', 340)] }),
      ], { direction: 'column', align: 'flex-start', gap: 28, width: '700' }, { name: 'Hero copy' }), 64, 190),
      at(F([
        T('p. 214 — Ostrom, Governing the Commons', { fontFamily: '$mono', fontSize: '$xs', textTransform: 'uppercase', letterSpacing: 0.06 }, { name: 'Source' }),
        T('“Institutions are rarely either private or public — “the market” or “the state.”', { fontFamily: '$heading', fontSize: '$2xl', fontStyle: 'italic', color: '$ink', lineHeight: 1.3 }, { name: 'Quote' }),
        el('divider'),
        S([
          el('avatar', { text: 'JM' }),
          S([T('Jun Morales', { color: '$ink', fontWeight: 600, fontSize: '$sm' }), T('Linked to 3 arguments', { fontSize: '$xs' })], { direction: 'column', gap: 2, align: 'flex-start' }),
        ], { gap: 12 }, { name: 'Owner' }),
      ], { width: '470', gap: 20, padding: '32', shadow: '$md', rotate: 1.5 }, { name: 'Artefact card', animations: [preset('Blur in', 350), preset('Float (loop)', 1200)] }), 860, 200),
      at(F([
        el('badge', { text: 'Highlight', style: { background: '$accent', color: '$accent-ink' } }),
        T('“…rules-in-use rather than rules-on-paper.”', { color: '$ink', fontSize: '$sm' }),
      ], { width: '280', gap: 10, padding: '18', shadow: '$lg', rotate: -3 }, { name: 'Floating note', animations: [preset('Pop', 700)] }), 1080, 560),
    ],
  },
  {
    id: 'signin', name: 'Sign-in card', blurb: 'Focused auth card with real states.', theme: 'Soft Utility',
    artboard: { width: 1440, height: 900, background: '$bg' },
    make: () => [
      at(F([
        el('icon', { icon: 'lock', style: { width: '28', height: '28', color: '$accent' } }),
        S([
          H('Welcome back', { fontSize: '$3xl', letterSpacing: -0.025 }),
          T('Sign in to pick up where you left off.'),
        ], { direction: 'column', align: 'flex-start', gap: 6 }, { name: 'Intro' }),
        S([T('Email', { color: '$ink', fontSize: '$sm', fontWeight: 500 }, { name: 'Label' }), el('input', { placeholder: 'maya@halden.co' })], { direction: 'column', align: 'stretch', gap: 6 }, { name: 'Email field' }),
        S([T('Password', { color: '$ink', fontSize: '$sm', fontWeight: 500 }, { name: 'Label' }), el('input', { placeholder: '••••••••••' })], { direction: 'column', align: 'stretch', gap: 6 }, { name: 'Password field' }),
        B('Sign in', { alignSelf: 'stretch', padding: '12 18' }, { hover: { background: '$ink' }, animations: [preset('Press squish')] }),
        B('Continue with Google', { ...secondary, alignSelf: 'stretch', padding: '12 18' }, { hover: { background: '$bg' } }),
        T('New here? Create an account', { fontSize: '$sm', textAlign: 'center' }, { name: 'Footer' }),
      ], { width: '400', gap: 20, padding: '40', shadow: '$md', radius: '$lg' }, { name: 'Sign-in card', animations: [preset('Scale in', 80)] }), 520, 150),
    ],
  },
  {
    id: 'chat', name: 'Assistant chat (mobile)', blurb: 'A calm AI assistant thread that feels human.', theme: 'Warm Craft',
    artboard: { width: 390, height: 844, background: '$bg' },
    make: () => {
      const bubble = (text: string, me: boolean, delay: number) => F([
        T(text, { color: me ? '$accent-ink' : '$ink', fontSize: '$sm', lineHeight: 1.45 }),
      ], {
        width: 'auto', maxWidth: '280', padding: '10 14', borderWidth: 0, alignSelf: me ? 'flex-end' : 'flex-start',
        background: me ? '$accent' : '$surface', radius: me ? '16px 16px 4px 16px' : '4px 16px 16px 16px',
        shadow: me ? undefined : '$sm',
      }, { name: me ? 'User bubble' : 'Assistant bubble', animations: [preset('Fade up', delay, { duration: 500 })] });
      const dot = (d: number) => F([], { width: '6', height: '6', padding: '0', borderWidth: 0, radius: '$full', background: '$muted' }, { name: 'Dot', animations: [preset('Typing dot (loop)', d)] });
      return [
        at(F([
          S([
            el('avatar', { text: 'M', style: { background: '$ink', color: '$bg', fontFamily: '$heading', fontSize: '$lg' } }),
            S([H('Moss', { fontSize: '$base', fontWeight: 400 }), T('Usually replies in a few seconds', { fontSize: '$xs' })], { direction: 'column', gap: 0, align: 'flex-start', width: 'fill' }, { name: 'Who' }),
            el('icon', { icon: 'settings', style: { width: '20', height: '20', color: '$muted' } }),
          ], { width: 'fill', gap: 12, padding: '16 20', customCss: 'border-bottom: 1px solid $line' }, { name: 'Header' }),
          S([
            T('Today, 9:14', { fontSize: '$xs', alignSelf: 'center' }, { name: 'Timestamp' }),
            bubble('Morning! Your 10:30 with Priya moved to 11. Want me to push your focus block too?', false, 100),
            bubble('Yes, but keep it before lunch.', true, 500),
            bubble('Done — focus is now 11:45 to 12:30. I left the gym slot alone.', false, 900),
            F([dot(0), dot(150), dot(300)], { width: 'auto', direction: 'row', gap: 4, padding: '12 14', borderWidth: 0, radius: '4px 16px 16px 16px', alignSelf: 'flex-start', shadow: '$sm' }, { name: 'Typing', animations: [preset('Fade in', 1300)] }),
          ], { direction: 'column', align: 'stretch', justify: 'flex-end', gap: 10, padding: '20', height: 'fill', width: 'fill' }, { name: 'Thread' }),
          S([
            el('input', { placeholder: 'Message Moss…', style: { radius: '$full', padding: '12 16', background: '$surface' } }),
            F([el('icon', { icon: 'send', style: { width: '18', height: '18', color: '$accent-ink' } })], { width: '44', height: '44', padding: '0', borderWidth: 0, radius: '$full', background: '$accent', align: 'center', justify: 'center' }, { name: 'Send', hover: { scale: 1.06 }, animations: [preset('Press squish')] }),
          ], { width: 'fill', gap: 8, padding: '12 16 28', customCss: 'border-top: 1px solid $line' }, { name: 'Composer' }),
        ], { width: '390', height: '844', padding: '0', gap: 0, borderWidth: 0, radius: '0', background: '$bg' }, { name: 'Chat screen' }), 0, 0),
      ];
    },
  },
  {
    id: 'pricing', name: 'Pricing', blurb: 'Three tiers, the middle one leaning forward.', theme: 'Dark Studio',
    artboard: { width: 1440, height: 900, background: '$bg' },
    make: () => {
      const tier = (name: string, price: string, desc: string, items: string[], hot: boolean, delay: number) => {
        const ink = hot ? '$accent-ink' : '$ink';
        const sub = hot ? '$accent-ink' : '$muted';
        return F([
          T(name, { fontFamily: '$mono', fontSize: '$xs', textTransform: 'uppercase', letterSpacing: 0.08, color: sub }, { name: 'Plan' }),
          S([H(price, { fontSize: '$4xl', color: ink, letterSpacing: -0.03 }, { name: 'Price' }), T('/ seat / month', { fontSize: '$sm', color: sub })], { gap: 6, align: 'baseline' }, { name: 'Price row' }),
          T(desc, { fontSize: '$sm', color: sub }),
          el('divider', { style: { background: hot ? 'rgba(0,0,0,.15)' : '$line' } }),
          S(items.map((i) => S([el('icon', { icon: 'check', style: { width: '16', height: '16', color: hot ? ink : '$accent' } }), T(i, { fontSize: '$sm', color: ink })], { gap: 10 }, { name: 'Item' })), { direction: 'column', align: 'flex-start', gap: 10 }, { name: 'Includes' }),
          B(hot ? 'Start 14-day trial' : 'Choose ' + name, hot ? { background: '$ink', color: '$bg', alignSelf: 'stretch', padding: '12 18' } : { ...secondary, alignSelf: 'stretch', padding: '12 18' }, { hover: hot ? { background: '$surface', color: '$ink' } : { borderColor: '$muted' }, animations: [preset('Press squish')] }),
        ], { width: 'fill', gap: 18, padding: '28', background: hot ? '$accent' : '$surface', borderColor: hot ? '$accent' : '$line', shadow: hot ? '$lg' : undefined }, { name: name + ' tier', hover: { translateY: -4 }, animations: [preset('Fade up', delay)] });
      };
      return [
        at(S([
          H('Pay for the seats you actually use.', { fontSize: '$5xl', letterSpacing: -0.03, lineHeight: 1.05 }, { name: 'Headline' }),
          T('Billed monthly. Remove a seat and the next invoice shrinks — no call with sales.', { fontSize: '$lg', maxWidth: '560' }),
        ], { direction: 'column', align: 'flex-start', gap: 16, width: '900' }, { name: 'Intro', animations: [preset('Fade up', 0)] }), 120, 100),
        at(S([
          tier('Solo', '$0', 'For one person and their side project.', ['3 projects', 'Version history, 7 days', 'Community support'], false, 150),
          tier('Team', '$14', 'For teams who ship weekly.', ['Unlimited projects', 'Version history, 1 year', 'Review requests', 'Priority support'], true, 230),
          tier('Studio', '$32', 'For agencies juggling clients.', ['Client workspaces', 'SSO + audit log', 'Custom contracts'], false, 310),
        ], { width: '1200', gap: 20, align: 'stretch' }, { name: 'Tiers' }), 120, 330),
      ];
    },
  },
  {
    id: 'blank', name: 'Blank', blurb: 'Empty artboard.', theme: 'Editorial',
    artboard: { width: 1440, height: 900, background: '$bg' }, make: () => [],
  },
];

export const defaultMeta = (): Meta => ({
  intent: '',
  audience: '',
  personality: '',
  notes: '',
  responsive: 'Desktop-first. Collapse multi-column rows to a single column below 768px; keep type scale ratio but drop the base to 15px on mobile.',
  framework: 'react-tailwind',
  animLib: 'motion',
  includeJson: true,
  includeCss: true,
  includeRules: true,
  includeCheck: true,
});

export function designFromTemplate(id: string, themeName?: string): Design {
  const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0];
  const theme = THEMES.find((x) => x.name === (themeName ?? t.theme)) ?? THEMES[0];
  return {
    version: 1,
    name: t.name === 'Blank' ? 'Untitled design' : t.name,
    tokens: cloneTokens(theme.tokens),
    artboard: { ...t.artboard },
    nodes: t.make(),
    meta: defaultMeta(),
  };
}

export { mkAnim };
