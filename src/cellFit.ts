import type { LayoutCell, Photo } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Element size (% of cell) needed to cover-fill the cell at a given zoom.
 * The overflow axis expands per the image/cell aspect-ratio mismatch, so the
 * photo can be panned along that axis even at scale 1 (no zoom required).
 */
export function coverPct(
  scale: number,
  imgRatio: number,
  cellRatio: number
): { w: number; h: number } {
  if (imgRatio >= cellRatio) {
    return { w: 100 * scale * (imgRatio / cellRatio), h: 100 * scale };
  }
  return { w: 100 * scale, h: 100 * scale * (cellRatio / imgRatio) };
}

export function clampOffsets(
  scale: number,
  x: number,
  y: number,
  imgRatio: number,
  cellRatio: number
): { x: number; y: number } {
  const { w, h } = coverPct(scale, imgRatio, cellRatio);
  const limitX = Math.max(0, (w - 100) / 2);
  const limitY = Math.max(0, (h - 100) / 2);
  return { x: clamp(x, -limitX, limitX), y: clamp(y, -limitY, limitY) };
}

/** A cell's on-screen aspect ratio: its share of the canvas, times the canvas ratio. */
export function cellRatioOf(cell: LayoutCell, canvasW: number, canvasH: number): number {
  return (cell.w / cell.h) * (canvasW / canvasH);
}

/** 1 is the neutral fallback: an empty cell still needs a ratio for the maths above. */
export function imgRatioOf(photo: Photo | null): number {
  return photo && photo.naturalHeight > 0 ? photo.naturalWidth / photo.naturalHeight : 1;
}
