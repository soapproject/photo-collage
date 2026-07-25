import { describe, expect, it } from 'vitest';
import { cellRatioOf, clampOffsets, coverPct, imgRatioOf } from './cellFit';
import type { Photo } from './types';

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
