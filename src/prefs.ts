import { LAYOUTS } from './layouts';
import type { CanvasConfig, Layout, LayoutCell } from './types';

/**
 * Sticky UI preferences — the left-panel knobs a user would otherwise redial
 * every session. Deliberately excludes anything tied to the photos currently
 * loaded (per-cell filters, borders, shadows), since blob URLs die on reload.
 */

const storageKey = (name: string) => `photo-gallery.${name}.v1`;

function load<T>(name: string, revive: (raw: unknown) => T | null, fallback: T): T {
  try {
    const raw = localStorage.getItem(storageKey(name));
    if (!raw) return fallback;
    return revive(JSON.parse(raw)) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(name: string, value: unknown): void {
  try {
    localStorage.setItem(storageKey(name), JSON.stringify(value));
  } catch {
    // Storage full or blocked (private mode) — persistence is a nicety, not a requirement.
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  if (!isNum(v)) return fallback;
  return Math.max(min, Math.min(max, Math.round(v)));
};

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/* ── 畫布 ─────────────────────────────────────────────── */

export const DEFAULT_CANVAS_CONFIG: CanvasConfig = {
  width: 1080,
  height: 1080,
  gap: 8,
  radius: 6,
  bg: '#ffffff',
};

export function loadCanvasConfig(): CanvasConfig {
  return load(
    'canvas',
    (raw) => {
      const p = asRecord(raw);
      if (!p) return null;
      return {
        width: clampInt(p.width, 64, 8000, DEFAULT_CANVAS_CONFIG.width),
        height: clampInt(p.height, 64, 8000, DEFAULT_CANVAS_CONFIG.height),
        gap: clampInt(p.gap, 0, 40, DEFAULT_CANVAS_CONFIG.gap),
        radius: clampInt(p.radius, 0, 40, DEFAULT_CANVAS_CONFIG.radius),
        bg: isStr(p.bg) ? p.bg : DEFAULT_CANVAS_CONFIG.bg,
      };
    },
    { ...DEFAULT_CANVAS_CONFIG }
  );
}

export const saveCanvasConfig = (config: CanvasConfig): void => save('canvas', config);

/* ── 版型 ─────────────────────────────────────────────── */

/** 2 × 2 格 — what the app opened with before layouts were remembered. */
const DEFAULT_LAYOUT = LAYOUTS[5];
const MAX_CELLS = 400;

const cloneLayout = (l: Layout): Layout => ({ ...l, cells: l.cells.map((c) => ({ ...c })) });

export function loadLayout(): Layout {
  return load(
    'layout',
    (raw) => {
      const l = asRecord(raw);
      if (!l || !isStr(l.id) || !Array.isArray(l.cells)) return null;
      if (!l.cells.length || l.cells.length > MAX_CELLS) return null;
      const cells: LayoutCell[] = [];
      for (const raw of l.cells) {
        const c = asRecord(raw);
        if (!c || !isNum(c.x) || !isNum(c.y) || !isNum(c.w) || !isNum(c.h)) return null;
        cells.push({ x: c.x, y: c.y, w: c.w, h: c.h });
      }
      return { id: l.id, name: isStr(l.name) ? l.name : l.id, cells };
    },
    cloneLayout(DEFAULT_LAYOUT)
  );
}

export const saveLayout = (layout: Layout): void => save('layout', layout);

/* ── 自訂格線 ─────────────────────────────────────────── */

export type CustomGrid = { cols: number; rows: number };

export const DEFAULT_CUSTOM_GRID: CustomGrid = { cols: 3, rows: 3 };

export function loadCustomGrid(): CustomGrid {
  return load(
    'custom-grid',
    (raw) => {
      const g = asRecord(raw);
      if (!g) return null;
      return {
        cols: clampInt(g.cols, 1, 12, DEFAULT_CUSTOM_GRID.cols),
        rows: clampInt(g.rows, 1, 12, DEFAULT_CUSTOM_GRID.rows),
      };
    },
    { ...DEFAULT_CUSTOM_GRID }
  );
}

export const saveCustomGrid = (grid: CustomGrid): void => save('custom-grid', grid);

/* ── 顯示原圖 ─────────────────────────────────────────── */

export function loadUseOriginalAlways(): boolean {
  return load('use-original', (raw) => (typeof raw === 'boolean' ? raw : null), false);
}

export const saveUseOriginalAlways = (on: boolean): void => save('use-original', on);

/* ── 圖形樣式(沿用上次) ───────────────────────────────── */

export type ShapeStyle = {
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  radius: number;
};

export const DEFAULT_SHAPE_STYLE: ShapeStyle = {
  fill: '#6b8afd',
  stroke: '#0e0f12',
  strokeWidth: 6,
  radius: 8,
};

export function loadShapeStyle(): ShapeStyle {
  return load(
    'shape-style',
    (raw) => {
      const s = asRecord(raw);
      if (!s) return null;
      return {
        fill: isStr(s.fill) ? s.fill : null,
        stroke: isStr(s.stroke) ? s.stroke : null,
        strokeWidth: clampInt(s.strokeWidth, 0, 40, DEFAULT_SHAPE_STYLE.strokeWidth),
        radius: clampInt(s.radius, 0, 50, DEFAULT_SHAPE_STYLE.radius),
      };
    },
    { ...DEFAULT_SHAPE_STYLE }
  );
}

export const saveShapeStyle = (style: ShapeStyle): void => save('shape-style', style);

/* ── GIF 匯出上限(MB) ──────────────────────────────── */

export const DEFAULT_GIF_MAX_MB = 10;

export function loadGifMaxMB(): number {
  return load('gif-max-mb', (raw) => (isNum(raw) && raw >= 1 && raw <= 200 ? raw : null), DEFAULT_GIF_MAX_MB);
}

export const saveGifMaxMB = (mb: number): void => save('gif-max-mb', mb);
