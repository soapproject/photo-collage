import { describe, expect, it } from 'vitest';
import { ASPECT_RATIOS, ratioMatches } from './types';

const preset = (id: string) => {
  const r = ASPECT_RATIOS.find((a) => a.id === id)!;
  return r.w / r.h;
};

describe('ratioMatches', () => {
  it('matches an exact ratio', () => {
    expect(ratioMatches(1080 / 1080, preset('1:1'))).toBe(true);
    expect(ratioMatches(1080 / 720, preset('3:2'))).toBe(true);
  });

  it('matches a ratio the preset button rounded to whole pixels', () => {
    // 16:9 of 1080 is 607.5 → 608, which the old 0.001 tolerance rejected.
    expect(ratioMatches(1080 / 608, preset('16:9'))).toBe(true);
    expect(ratioMatches(608 / 1080, preset('9:16'))).toBe(true);
    // Same rounding on a small canvas, where the relative error is largest.
    expect(ratioMatches(114 / 64, preset('16:9'))).toBe(true);
  });

  it('does not match a neighbouring preset', () => {
    expect(ratioMatches(1080 / 608, preset('3:2'))).toBe(false);
    expect(ratioMatches(1080 / 720, preset('16:9'))).toBe(false);
    expect(ratioMatches(1080 / 810, preset('1:1'))).toBe(false);
  });
});
