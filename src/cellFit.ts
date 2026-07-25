import type { CellState, LayoutCell, Photo } from './types';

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

/** Identity return on a no-op keeps React state untouched, so no needless re-render. */
export function swapCellStates(states: CellState[], i: number, j: number): CellState[] {
  if (i === j) return states;
  if (i < 0 || j < 0 || i >= states.length || j >= states.length) return states;
  const next = states.slice();
  next[i] = states[j];
  next[j] = states[i];
  return next;
}

/**
 * Swap two cells, then re-clamp each photo's pan offset to the frame it landed in.
 * The two frames can differ in aspect ratio, so an offset that was legal in the old
 * cell may pan the photo off its new frame and expose the canvas background.
 */
export function swapCellsWithRefit(
  states: CellState[],
  cells: LayoutCell[],
  i: number,
  j: number,
  canvasW: number,
  canvasH: number,
  imgRatioFor: (photoId: string | null) => number
): CellState[] {
  const swapped = swapCellStates(states, i, j);
  if (swapped === states) return states;
  const refit = (idx: number): CellState => {
    const s = swapped[idx];
    const cell = cells[idx];
    if (!s.photoId || !cell) return s;
    const { x, y } = clampOffsets(
      s.scale,
      s.offsetX,
      s.offsetY,
      imgRatioFor(s.photoId),
      cellRatioOf(cell, canvasW, canvasH)
    );
    return x === s.offsetX && y === s.offsetY ? s : { ...s, offsetX: x, offsetY: y };
  };
  swapped[i] = refit(i);
  swapped[j] = refit(j);
  return swapped;
}

/**
 * The cell containing a point, in canvas-percentage coordinates.
 * Scans back-to-front so overlapping cells resolve the way they paint:
 * later cells render on top, so they win the hit.
 */
export function cellAtPoint(cells: LayoutCell[], px: number, py: number): number | null {
  for (let i = cells.length - 1; i >= 0; i--) {
    const c = cells[i];
    if (px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h) return i;
  }
  return null;
}
