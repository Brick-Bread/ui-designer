export type NodeType =
  | 'frame' | 'stack' | 'text' | 'heading' | 'button' | 'input'
  | 'image' | 'divider' | 'badge' | 'avatar' | 'icon' | 'toggle';

export const CONTAINER_TYPES: NodeType[] = ['frame', 'stack'];
export const TEXT_TYPES: NodeType[] = ['text', 'heading', 'button', 'badge', 'avatar'];
export const TYPO_TYPES: NodeType[] = ['text', 'heading', 'button', 'badge', 'avatar', 'input'];

export type Align = 'flex-start' | 'center' | 'flex-end' | 'stretch' | 'baseline';
export type Justify = 'flex-start' | 'center' | 'flex-end' | 'space-between' | 'space-around' | 'space-evenly';

/**
 * Values that start with "$" are token references:
 *  colors  -> $accent, also inside gradients: "linear-gradient($bg, $surface)"
 *  fonts   -> $heading | $body | $mono
 *  sizes   -> $xs .. $6xl (type scale)
 *  radius  -> $sm | $md | $lg | $full
 *  shadow  -> $sm | $md | $lg
 * Dimensions: "auto" | "fill" | "320" (px) | any CSS length ("50%", "20rem").
 */
export interface NodeStyle {
  width?: string;
  height?: string;
  minHeight?: string;
  maxWidth?: string;
  alignSelf?: 'auto' | Align;
  /** Container layout: flexbox (default) or free/absolute (children placed by their x/y, like Figma). */
  layout?: 'flex' | 'absolute';
  direction?: 'row' | 'column';
  gap?: number;
  align?: Align;
  justify?: Justify;
  wrap?: boolean;
  padding?: string;
  overflow?: 'visible' | 'hidden';
  background?: string;
  color?: string;
  borderWidth?: number;
  borderStyle?: 'solid' | 'dashed' | 'dotted' | 'none';
  borderColor?: string;
  radius?: string;
  shadow?: string;
  opacity?: number;
  backdropBlur?: number;
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: number;
  lineHeight?: number;
  letterSpacing?: number; // em
  textAlign?: 'left' | 'center' | 'right';
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  fontStyle?: 'normal' | 'italic';
  rotate?: number;
  zIndex?: number;
  customCss?: string;
}

export interface HoverStyle {
  background?: string;
  color?: string;
  borderColor?: string;
  shadow?: string;
  translateY?: number;
  scale?: number;
}

export interface Keyframe {
  offset: number; // 0..100
  opacity?: number;
  x?: number;
  y?: number;
  scale?: number;
  rotate?: number;
  blur?: number;
}

export type Trigger = 'enter' | 'hover' | 'press' | 'loop' | 'scroll';

export interface Anim {
  id: string;
  name: string;
  trigger: Trigger;
  keyframes: Keyframe[];
  duration: number;
  delay: number;
  easing: string;
  iterations: number; // 0 = infinite
  direction: 'normal' | 'reverse' | 'alternate' | 'alternate-reverse';
}

export interface UINode {
  id: string;
  type: NodeType;
  name: string;
  x: number;
  y: number;
  text?: string;
  /** Rich inline text (sanitized spans with inline styles), e.g. from imported sites. Takes precedence over text when rendering. */
  html?: string;
  src?: string;
  icon?: string;
  placeholder?: string;
  checked?: boolean;
  style: NodeStyle;
  hover?: HoverStyle;
  animations: Anim[];
  children: UINode[];
  hidden?: boolean;
  locked?: boolean;
  /** Imported reference screenshot: never exported to the prompt/CSS. */
  reference?: boolean;
}

export interface ColorToken { name: string; value: string }

export interface Tokens {
  colors: ColorToken[];
  fonts: { heading: string; body: string; mono: string };
  typeBase: number;
  typeRatio: number;
  spaceUnit: number;
  radii: Record<string, number>;
  shadows: Record<string, string>;
  motion: { fast: number; base: number; slow: number; easing: string };
}

export type Framework = 'react-tailwind' | 'nextjs-tailwind' | 'react-css' | 'html' | 'vue' | 'svelte';
export type AnimLib = 'css' | 'motion' | 'gsap';

export interface Meta {
  intent: string;
  audience: string;
  personality: string;
  notes: string;
  responsive: string;
  framework: Framework;
  animLib: AnimLib;
  includeJson: boolean;
  includeCss: boolean;
  includeRules: boolean;
  includeCheck: boolean;
}

export interface FontFace {
  family: string;
  /** data: URL of the font file (embedded so the editor can render it) */
  src: string;
  /** original URL, for the prompt/CSS export */
  url: string;
  weight?: string;
  style?: string;
  unicodeRange?: string;
}

export interface Design {
  version: 1;
  /** Embedded web fonts (imported sites) */
  fonts?: FontFace[];
  name: string;
  tokens: Tokens;
  artboard: { width: number; height: number; background: string };
  nodes: UINode[];
  meta: Meta;
}
