import type { TextExtrude, TextGradient, TextItem, TextShadow, TextStyleSpec } from './types';

/**
 * Everything the painter needs. Narrower than TextItem so preset thumbnails can
 * be painted from a TextStyleSpec plus a sample string, with no fake id/x/y.
 */
export type TextPaintInput = Pick<
  TextItem,
  'text' | 'color' | 'gradient' | 'strokes' | 'extrude' | 'shadow'
>;

/**
 * Renderer-agnostic description of how one text item is painted.
 *
 * Both renderers (DOM in TextLayer.tsx, Canvas 2D in exportCanvas.ts) consume
 * this list instead of reading TextItem directly, so the paint order lives in
 * exactly one place. The list is ordered back-to-front:
 *
 *     background bar -> extrude -> strokes (outer to inner) -> fill
 *
 * The drop shadow is not a layer of its own: it is attached to the outermost
 * painted layer (the widest stroke, or the fill when there is no stroke) so the
 * shadow follows the stroked silhouette rather than the bare glyph.
 */
export type TextFillSpec =
  | { kind: 'solid'; color: string }
  | { kind: 'gradient'; gradient: TextGradient };

export type TextPaintLayer =
  | { role: 'extrude'; color: string; offsets: { x: number; y: number }[] }
  | { role: 'stroke'; color: string; width: number; shadow: TextShadow | null }
  | { role: 'fill'; fill: TextFillSpec; shadow: TextShadow | null };

/** Hard cap so a large depth cannot turn into thousands of draw calls. */
export const MAX_EXTRUDE_STEPS = 60;

/**
 * Offsets for the extrude passes, far-to-near.
 * angle is degrees clockwise from east: 0 = right, 45 = down-right, 90 = down.
 */
export function extrudeOffsets(e: TextExtrude): { x: number; y: number }[] {
  const steps = Math.min(Math.max(Math.round(e.depth), 0), MAX_EXTRUDE_STEPS);
  const rad = (e.angle * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const out: { x: number; y: number }[] = [];
  for (let i = steps; i >= 1; i--) out.push({ x: ux * i, y: uy * i });
  return out;
}

export function textPaintLayers(item: TextPaintInput): TextPaintLayer[] {
  const layers: TextPaintLayer[] = [];

  if (item.extrude && item.extrude.depth > 0) {
    layers.push({
      role: 'extrude',
      color: item.extrude.color,
      offsets: extrudeOffsets(item.extrude),
    });
  }

  // item.strokes is ordered inner-to-outer; paint outer first so the inner
  // ones and the fill cover its inner half.
  const outerFirst = item.strokes.filter((s) => s.width > 0).reverse();
  outerFirst.forEach((s, i) => {
    layers.push({
      role: 'stroke',
      color: s.color,
      width: s.width,
      shadow: i === 0 ? item.shadow : null,
    });
  });

  layers.push({
    role: 'fill',
    fill: item.gradient
      ? { kind: 'gradient', gradient: item.gradient }
      : { kind: 'solid', color: item.color },
    shadow: outerFirst.length === 0 ? item.shadow : null,
  });

  return layers;
}

/**
 * Endpoints of a CSS-compatible linear gradient line for a w x h box.
 *
 * Follows the CSS `linear-gradient(<angle>)` convention: 0deg points to the top
 * of the box and the angle increases clockwise, so 90deg points right. Screen
 * coordinates (y grows downward) are returned, ready for createLinearGradient.
 */
export function gradientEndpoints(
  angle: number,
  w: number,
  h: number
): { x0: number; y0: number; x1: number; y1: number } {
  const rad = ((((angle % 360) + 360) % 360) * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const len = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
  const cx = w / 2;
  const cy = h / 2;
  return {
    x0: cx - (dx * len) / 2,
    y0: cy - (dy * len) / 2,
    x1: cx + (dx * len) / 2,
    y1: cy + (dy * len) / 2,
  };
}

export function sortedStops(g: TextGradient): { color: string; at: number }[] {
  return [...g.stops].sort((a, b) => a.at - b.at);
}

export function gradientToCss(g: TextGradient): string {
  const stops = sortedStops(g)
    .map((s) => `${s.color} ${(s.at * 100).toFixed(2)}%`)
    .join(', ');
  return `linear-gradient(${g.angle}deg, ${stops})`;
}

export function shadowToCss(s: TextShadow | null): string | undefined {
  if (!s) return undefined;
  return `${s.x}px ${s.y}px ${s.blur}px ${s.color}`;
}

/** The font size presets are authored against; see scaleTextStyle. */
export const PRESET_REFERENCE_FONT_SIZE = 64;

/**
 * Scale every length in a style by `k`.
 *
 * Preset thumbnails are drawn far smaller than the canvas text, and stroke
 * width, extrude depth, shadow blur and padding are all absolute pixels — left
 * unscaled, a 22px outline authored for 64px text would swallow a 26px preview
 * whole. Colours, angles and gradient stops are ratios and stay untouched.
 */
export function scaleTextStyle(style: TextStyleSpec, k: number): TextStyleSpec {
  return {
    ...style,
    letterSpacing: style.letterSpacing * k,
    strokes: style.strokes.map((s) => ({ ...s, width: s.width * k })),
    extrude: style.extrude ? { ...style.extrude, depth: style.extrude.depth * k } : null,
    shadow: style.shadow
      ? {
          ...style.shadow,
          x: style.shadow.x * k,
          y: style.shadow.y * k,
          blur: style.shadow.blur * k,
        }
      : null,
    background: style.background
      ? {
          ...style.background,
          padding: style.background.padding * k,
          radius: style.background.radius * k,
        }
      : null,
  };
}

/** Extrude rendered in the DOM as a stack of zero-blur text-shadows. */
export function extrudeToCss(offsets: { x: number; y: number }[], color: string): string {
  return offsets
    .map((o) => `${o.x.toFixed(2)}px ${o.y.toFixed(2)}px 0 ${color}`)
    .join(', ');
}
