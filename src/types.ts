export type Photo = {
  id: string;
  src: string;       // thumbnail blob URL (used for display)
  fullSrc: string;   // full-resolution blob URL (used for export and selected cells)
  name: string;
  naturalWidth: number;
  naturalHeight: number;
  /** 多幀動圖(GIF / 動態 WebP / APNG)才有;每幀時長(ms,原始值) */
  animation?: { frameDurations: number[] };
};

export type LayoutCell = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Layout = {
  id: string;
  name: string;
  cells: LayoutCell[];
};

export type CellFilter = {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  blur: number;
  sepia: number;
  grayscale: number;
};

export const DEFAULT_FILTER: CellFilter = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  hue: 0,
  blur: 0,
  sepia: 0,
  grayscale: 0,
};

export const FILTER_PRESETS: { id: string; name: string; filter: CellFilter }[] = [
  { id: 'none', name: '原圖', filter: { ...DEFAULT_FILTER } },
  { id: 'bw', name: '黑白', filter: { ...DEFAULT_FILTER, grayscale: 1, contrast: 1.05 } },
  { id: 'vintage', name: '復古', filter: { ...DEFAULT_FILTER, sepia: 0.5, contrast: 1.05, saturation: 0.85 } },
  { id: 'cool', name: '冷調', filter: { ...DEFAULT_FILTER, hue: -15, saturation: 1.1 } },
  { id: 'warm', name: '暖調', filter: { ...DEFAULT_FILTER, hue: 15, saturation: 1.15, brightness: 1.05 } },
  { id: 'punch', name: '高對比', filter: { ...DEFAULT_FILTER, contrast: 1.3, saturation: 1.2 } },
  { id: 'soft', name: '柔和', filter: { ...DEFAULT_FILTER, contrast: 0.9, saturation: 0.9, brightness: 1.05 } },
  { id: 'fade', name: '褪色', filter: { ...DEFAULT_FILTER, contrast: 0.85, saturation: 0.7, brightness: 1.08 } },
];

export function filterToCss(f: CellFilter | null | undefined): string {
  if (!f) return 'none';
  const parts: string[] = [];
  if (f.brightness !== 1) parts.push(`brightness(${f.brightness})`);
  if (f.contrast !== 1) parts.push(`contrast(${f.contrast})`);
  if (f.saturation !== 1) parts.push(`saturate(${f.saturation})`);
  if (f.hue !== 0) parts.push(`hue-rotate(${f.hue}deg)`);
  if (f.blur > 0) parts.push(`blur(${f.blur}px)`);
  if (f.sepia > 0) parts.push(`sepia(${f.sepia})`);
  if (f.grayscale > 0) parts.push(`grayscale(${f.grayscale})`);
  return parts.length ? parts.join(' ') : 'none';
}

export type CellBorder = { color: string; width: number };
export type CellShadow = { color: string; x: number; y: number; blur: number };

export type CellState = {
  photoId: string | null;
  scale: number;
  offsetX: number;
  offsetY: number;
  rotate: number;
  flipH: boolean;
  flipV: boolean;
  filter: CellFilter;
  border: CellBorder | null;
  shadow: CellShadow | null;
};

export type AspectRatio = { id: string; w: number; h: number };

export const ASPECT_RATIOS: AspectRatio[] = [
  { id: '1:1', w: 1, h: 1 },
  { id: '4:3', w: 4, h: 3 },
  { id: '3:4', w: 3, h: 4 },
  { id: '16:9', w: 16, h: 9 },
  { id: '9:16', w: 9, h: 16 },
  { id: '3:2', w: 3, h: 2 },
  { id: '2:3', w: 2, h: 3 },
];

/**
 * Whether a canvas ratio counts as "this preset".
 *
 * The tolerance is relative because the preset buttons round to whole pixels:
 * 16:9 of 1080 lands on 608 (not 607.5), which is off by 0.0015 in ratio terms —
 * and by more on small canvases. 1% still leaves a wide margin between presets
 * (the closest pair, 3:2 and 16:9, differ by 18%).
 */
export function ratioMatches(actual: number, preset: number): boolean {
  return Math.abs(actual - preset) < preset * 0.01;
}

export type CanvasConfig = {
  width: number;
  height: number;
  gap: number;
  radius: number;
  bg: string;
};

export type TextAlign = 'left' | 'center' | 'right';

export type TextStroke = { color: string; width: number };
export type TextShadow = { color: string; x: number; y: number; blur: number };
export type TextBackground = { color: string; padding: number; radius: number };

/** Linear gradient fill. `angle` uses the CSS convention: 0 = to top, clockwise. */
export type TextGradient = {
  angle: number;
  stops: { color: string; at: number }[];
};

/** Fake-3D depth: the glyph is re-filled `depth` times along `angle`. */
export type TextExtrude = {
  color: string;
  depth: number;
  /** Degrees clockwise from east: 0 = right, 45 = down-right, 90 = down. */
  angle: number;
};

export type TextItem = {
  id: string;
  text: string;
  x: number;
  y: number;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  color: string;
  align: TextAlign;
  letterSpacing: number;
  lineHeight: number;
  rotation: number;
  opacity: number;
  /** Ordered inner-to-outer; empty means no outline. */
  strokes: TextStroke[];
  gradient: TextGradient | null;
  extrude: TextExtrude | null;
  shadow: TextShadow | null;
  background: TextBackground | null;
};

/**
 * The part of a TextItem a style preset controls.
 *
 * Deliberately excludes fontSize / align / rotation / opacity / x / y / text so
 * applying a preset never undoes the size, placement or angle the user set.
 */
export type TextStyleSpec = Pick<
  TextItem,
  | 'fontFamily'
  | 'fontWeight'
  | 'italic'
  | 'letterSpacing'
  | 'color'
  | 'gradient'
  | 'strokes'
  | 'shadow'
  | 'extrude'
  | 'background'
>;

export type FontGroup = '系統' | '展示' | '手寫';

export type FontFamilyDef = {
  id: string;
  label: string;
  stack: string;
  group: FontGroup;
  /** Bundled faces only cover Latin unless noted, so the CJK fallback matters. */
  bundled?: boolean;
};

/** Appended to every bundled Latin face so Chinese text still renders. */
const CJK_FALLBACK = '"jf open huninn", "Microsoft JhengHei", sans-serif';

export const FONT_FAMILIES: FontFamilyDef[] = [
  { id: 'sans', label: '系統 Sans', group: '系統', stack: 'system-ui, "Segoe UI", "Microsoft JhengHei UI", sans-serif' },
  { id: 'serif', label: '系統 Serif', group: '系統', stack: 'Cambria, "Times New Roman", "PMingLiU", serif' },
  { id: 'mono', label: '等寬', group: '系統', stack: 'Consolas, "Courier New", monospace' },
  { id: 'jhenghei', label: '微軟正黑體', group: '系統', stack: '"Microsoft JhengHei", "Microsoft JhengHei UI", sans-serif' },
  { id: 'mingliu', label: '新細明體', group: '系統', stack: '"PMingLiU", "MingLiU", "Noto Serif CJK TC", serif' },
  { id: 'kai', label: '標楷體', group: '系統', stack: '"DFKai-SB", "BiauKai", "Kaiti TC", serif' },
  { id: 'segoe', label: 'Segoe UI', group: '系統', stack: '"Segoe UI Variable", "Segoe UI", sans-serif' },
  { id: 'georgia', label: 'Georgia', group: '系統', stack: 'Georgia, serif' },
  { id: 'impact', label: 'Impact', group: '系統', stack: 'Impact, "Arial Black", sans-serif' },
  { id: 'verdana', label: 'Verdana', group: '系統', stack: 'Verdana, Geneva, sans-serif' },
  { id: 'trebuchet', label: 'Trebuchet MS', group: '系統', stack: '"Trebuchet MS", sans-serif' },

  { id: 'huninn', label: '粉圓體', group: '展示', bundled: true, stack: `"jf open huninn", "Microsoft JhengHei", sans-serif` },
  { id: 'anton', label: 'Anton 特粗', group: '展示', bundled: true, stack: `Anton, ${CJK_FALLBACK}` },
  { id: 'bebas', label: 'Bebas 窄體', group: '展示', bundled: true, stack: `"Bebas Neue", ${CJK_FALLBACK}` },
  { id: 'alfaslab', label: 'Alfa Slab 粗襯線', group: '展示', bundled: true, stack: `"Alfa Slab One", ${CJK_FALLBACK}` },
  { id: 'bungee', label: 'Bungee 招牌體', group: '展示', bundled: true, stack: `Bungee, ${CJK_FALLBACK}` },
  { id: 'righteous', label: 'Righteous 復古', group: '展示', bundled: true, stack: `Righteous, ${CJK_FALLBACK}` },

  { id: 'lobster', label: 'Lobster 手寫', group: '手寫', bundled: true, stack: `Lobster, ${CJK_FALLBACK}` },
  { id: 'pacifico', label: 'Pacifico 圓筆', group: '手寫', bundled: true, stack: `Pacifico, ${CJK_FALLBACK}` },
  { id: 'caveat', label: 'Caveat 隨筆', group: '手寫', bundled: true, stack: `Caveat, ${CJK_FALLBACK}` },
  { id: 'comic', label: 'Comic Sans MS', group: '手寫', stack: '"Comic Sans MS", cursive' },
];

export const FONT_GROUPS: FontGroup[] = ['系統', '展示', '手寫'];

const fontByLabel = new Map(FONT_FAMILIES.map((f) => [f.id, f.stack]));
export const fontStack = (id: string): string => fontByLabel.get(id) ?? FONT_FAMILIES[0].stack;

export const FONT_WEIGHTS = [300, 400, 500, 600, 700, 800, 900];

export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'arrow';

export type ShapeItem = {
  id: string;
  kind: ShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  radius: number;
};

export function defaultShapeFor(kind: ShapeKind): Omit<ShapeItem, 'id'> {
  switch (kind) {
    case 'rect':
      return {
        kind, x: 30, y: 35, w: 30, h: 20, rotation: 0, opacity: 1,
        fill: '#6b8afd', stroke: '#0e0f12', strokeWidth: 0, radius: 8,
      };
    case 'ellipse':
      return {
        kind, x: 30, y: 30, w: 30, h: 30, rotation: 0, opacity: 1,
        fill: '#9b6bfd', stroke: '#0e0f12', strokeWidth: 0, radius: 0,
      };
    case 'line':
      return {
        kind, x: 25, y: 48, w: 40, h: 6, rotation: 0, opacity: 1,
        fill: null, stroke: '#0e0f12', strokeWidth: 6, radius: 0,
      };
    case 'arrow':
      return {
        kind, x: 25, y: 47, w: 40, h: 8, rotation: 0, opacity: 1,
        fill: null, stroke: '#0e0f12', strokeWidth: 8, radius: 0,
      };
  }
}
