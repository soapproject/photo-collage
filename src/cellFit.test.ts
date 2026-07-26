import { describe, expect, it } from 'vitest';
import {
  cellAtPoint,
  cellRatioOf,
  clampOffsets,
  coverPct,
  imgRatioOf,
  swapCellStates,
  swapCellsWithRefit,
} from './cellFit';
import type { CellState, LayoutCell, Photo } from './types';
import { DEFAULT_FILTER } from './types';

const photo = (w: number, h: number): Photo => ({
  id: 'p1',
  src: 'blob:thumb',
  fullSrc: 'blob:full',
  name: 'p1.jpg',
  naturalWidth: w,
  naturalHeight: h,
});

describe('coverPct', () => {
  it('leaves a photo that matches the cell exactly at 100%', () => {
    expect(coverPct(1, 1, 1)).toEqual({ w: 100, h: 100 });
  });

  it('overflows the wide axis when the photo is wider than the cell', () => {
    // 2:1 photo in a 1:1 cell → width doubles, height stays.
    expect(coverPct(1, 2, 1)).toEqual({ w: 200, h: 100 });
  });

  it('overflows the tall axis when the photo is taller than the cell', () => {
    // 1:2 photo (ratio 0.5) in a 1:1 cell → height doubles, width stays.
    expect(coverPct(1, 0.5, 1)).toEqual({ w: 100, h: 200 });
  });

  it('scales both axes by the zoom level', () => {
    expect(coverPct(2, 2, 1)).toEqual({ w: 400, h: 200 });
  });
});

describe('clampOffsets', () => {
  it('pins both axes to 0 when the photo exactly fits at scale 1', () => {
    expect(clampOffsets(1, 30, 30, 1, 1)).toEqual({ x: 0, y: 0 });
  });

  it('allows panning along the overflowing axis only', () => {
    // 2:1 photo in a 1:1 cell: width 200% → limitX = 50, limitY = 0.
    expect(clampOffsets(1, 30, 30, 2, 1)).toEqual({ x: 30, y: 0 });
    expect(clampOffsets(1, 80, 0, 2, 1)).toEqual({ x: 50, y: 0 });
    expect(clampOffsets(1, -80, 0, 2, 1)).toEqual({ x: -50, y: 0 });
  });

  it('clamps a wide-cell offset when the photo lands in a tall cell', () => {
    // Same photo (2:1), cell ratio 0.5 → w = 400%, limitX = 150.
    expect(clampOffsets(1, 200, 0, 2, 0.5)).toEqual({ x: 150, y: 0 });
  });

  it('allows both axes once zoomed in', () => {
    expect(clampOffsets(2, 40, 40, 1, 1)).toEqual({ x: 40, y: 40 });
    expect(clampOffsets(2, 90, 90, 1, 1)).toEqual({ x: 50, y: 50 });
  });
});

describe('cellRatioOf', () => {
  it('multiplies the cell shape by the canvas shape', () => {
    // Half-width full-height cell on a square canvas → 1:2.
    expect(cellRatioOf({ x: 0, y: 0, w: 50, h: 100 }, 1080, 1080)).toBeCloseTo(0.5);
    // Same cell on a 2:1 canvas → square.
    expect(cellRatioOf({ x: 0, y: 0, w: 50, h: 100 }, 2160, 1080)).toBeCloseTo(1);
  });
});

describe('imgRatioOf', () => {
  it('returns the photo aspect ratio', () => {
    expect(imgRatioOf(photo(1600, 900))).toBeCloseTo(16 / 9);
  });

  it('falls back to 1 with no photo, so an empty cell still has usable maths', () => {
    expect(imgRatioOf(null)).toBe(1);
    expect(imgRatioOf(photo(1600, 0))).toBe(1);
  });
});

const cellState = (over: Partial<CellState> = {}): CellState => ({
  photoId: null,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  rotate: 0,
  flipH: false,
  flipV: false,
  filter: { ...DEFAULT_FILTER },
  border: null,
  shadow: null,
  ...over,
});

describe('swapCellStates', () => {
  it('swaps the whole state, adjustments and decorations included', () => {
    const a = cellState({
      photoId: 'a',
      scale: 1.8,
      offsetX: 10,
      filter: { ...DEFAULT_FILTER, grayscale: 1 },
      border: { color: '#fff', width: 4 },
      shadow: { color: '#000', x: 2, y: 2, blur: 6 },
    });
    const b = cellState({ photoId: 'b' });
    const next = swapCellStates([a, b], 0, 1);
    expect(next[0]).toEqual(b);
    expect(next[1]).toEqual(a);
  });

  it('moves a photo into an empty cell and leaves the source empty', () => {
    const a = cellState({ photoId: 'a', scale: 2 });
    const empty = cellState();
    const next = swapCellStates([a, empty], 0, 1);
    expect(next[0].photoId).toBe(null);
    expect(next[1].photoId).toBe('a');
    expect(next[1].scale).toBe(2);
  });

  it('does not mutate the input array', () => {
    const states = [cellState({ photoId: 'a' }), cellState({ photoId: 'b' })];
    swapCellStates(states, 0, 1);
    expect(states[0].photoId).toBe('a');
  });

  it('returns the array untouched for a no-op or out-of-range swap', () => {
    const states = [cellState({ photoId: 'a' }), cellState({ photoId: 'b' })];
    expect(swapCellStates(states, 1, 1)).toBe(states);
    expect(swapCellStates(states, 0, 5)).toBe(states);
    expect(swapCellStates(states, -1, 0)).toBe(states);
  });
});

describe('swapCellsWithRefit', () => {
  // Cell 0 is wide (2:1), cell 1 is tall (1:2), stacked to fit the canvas.
  const cells: LayoutCell[] = [
    { x: 0, y: 0, w: 100, h: 50 },
    { x: 0, y: 50, w: 25, h: 50 },
  ];
  // Both photos are 2:1.
  const ratioFor = () => 2;

  it('clamps a pan offset that is illegal in the cell the photo lands in', () => {
    // In the wide cell a 2:1 photo exactly fits → its offsetX must end up 0.
    const states = [
      cellState({ photoId: 'a', offsetX: 0 }),
      cellState({ photoId: 'b', offsetX: 140 }),
    ];
    const next = swapCellsWithRefit(states, cells, 0, 1, 1080, 1080, ratioFor);
    expect(next[0].photoId).toBe('b');
    expect(next[0].offsetX).toBe(0);
    expect(next[1].photoId).toBe('a');
  });

  it('keeps an offset that is still legal after the swap', () => {
    // Tall cell (ratio 0.5) with a 2:1 photo → width 400%, limitX = 150.
    const states = [
      cellState({ photoId: 'a', offsetX: 100 }),
      cellState({ photoId: 'b', offsetX: 0 }),
    ];
    const next = swapCellsWithRefit(states, cells, 0, 1, 1080, 1080, ratioFor);
    expect(next[1].offsetX).toBe(100);
  });

  it('leaves empty cells alone', () => {
    const states = [cellState({ photoId: 'a', offsetX: 40 }), cellState()];
    const next = swapCellsWithRefit(states, cells, 0, 1, 1080, 1080, ratioFor);
    expect(next[0]).toEqual(cellState());
  });

  it('returns the array untouched for a no-op swap', () => {
    const states = [cellState({ photoId: 'a' }), cellState({ photoId: 'b' })];
    expect(swapCellsWithRefit(states, cells, 1, 1, 1080, 1080, ratioFor)).toBe(states);
  });
});

describe('cellAtPoint', () => {
  const quad: LayoutCell[] = [
    { x: 0, y: 0, w: 50, h: 50 },
    { x: 50, y: 0, w: 50, h: 50 },
    { x: 0, y: 50, w: 50, h: 50 },
    { x: 50, y: 50, w: 50, h: 50 },
  ];

  it('finds the cell containing the point', () => {
    expect(cellAtPoint(quad, 25, 25)).toBe(0);
    expect(cellAtPoint(quad, 75, 25)).toBe(1);
    expect(cellAtPoint(quad, 25, 75)).toBe(2);
    expect(cellAtPoint(quad, 75, 75)).toBe(3);
  });

  it('returns null outside the canvas', () => {
    expect(cellAtPoint(quad, -5, 25)).toBe(null);
    expect(cellAtPoint(quad, 25, 140)).toBe(null);
  });

  it('prefers the cell painted last, matching what the user sees on top', () => {
    const overlapping: LayoutCell[] = [
      { x: 0, y: 0, w: 100, h: 100 },
      { x: 20, y: 20, w: 30, h: 30 },
    ];
    expect(cellAtPoint(overlapping, 30, 30)).toBe(1);
    expect(cellAtPoint(overlapping, 80, 80)).toBe(0);
  });

  it('returns null for an empty layout', () => {
    expect(cellAtPoint([], 50, 50)).toBe(null);
  });

  it('resolves a point on a shared border to the later (later-painted) cell', () => {
    // (50, 25) sits exactly on the edge between cell 0 and cell 1; both
    // bounds checks are inclusive, so the back-to-front scan must pick 1.
    expect(cellAtPoint(quad, 50, 25)).toBe(1);
    // (25, 50) sits on the edge between cell 0 and cell 2 → picks 2.
    expect(cellAtPoint(quad, 25, 50)).toBe(2);
    // (50, 50) is the four-way corner shared by all cells → picks the last, 3.
    expect(cellAtPoint(quad, 50, 50)).toBe(3);
  });
});
