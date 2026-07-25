# 格子內容互換 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 讓使用者拖曳選中格子上的 ⇄ 把手到另一格，把兩格的內容（照片與其所有調整）整包互換，版面幾何不變。

**Architecture:** 格子的幾何（`layout.cells`）與內容（`cellStates`）是兩個索引對應的平行陣列，互換 = 交換 `cellStates` 的兩個元素。所有可測邏輯（cover 尺寸、位移夾限、互換、命中測試）抽到新的純函式模組 `src/cellFit.ts` 並用 vitest 覆蓋；`App.tsx` 只留 pointer 事件串接，`PhotoCell.tsx` 只留把手與視覺狀態。

**Tech Stack:** React 19 + TypeScript + Vite；測試用 vitest（`npm test`）；lint 用 eslint（`npm run lint`）；型別檢查用 `npx tsc -b`。

## Global Constraints

- 專案根目錄：`C:\Users\weiss\Desktop\ws\photo_gallery`
- 註解與 UI 文案用繁體中文；程式碼識別字用英文，與既有檔案一致。
- 註解只寫「為什麼」，不寫「做什麼」——跟 `src/types.ts`、`src/components/PhotoCell.tsx` 現有註解風格一致。
- 互換**只動 `cellStates`**，`layout.cells` 的 `x / y / w / h` 一律不得修改。
- 互換範圍是整包 `CellState`：`photoId`、`scale`、`offsetX`、`offsetY`、`rotate`、`flipH`、`flipV`、`filter`、`border`、`shadow`。
- 不新增任何 npm 相依套件。
- 每個 task 結束前都要能跑過 `npm test`、`npm run lint`、`npx tsc -b`。

---

### Task 1: 抽出 `src/cellFit.ts`（純重構，行為不變）

把 `PhotoCell.tsx` 內私有的 cover／夾限數學抽成可測模組，之後互換邏輯才能共用同一份夾限實作。

**Files:**
- Create: `src/cellFit.ts`
- Create: `src/cellFit.test.ts`
- Modify: `src/components/PhotoCell.tsx:30-51`（移除本地 `coverPct` / `clampOffsets`）、`:1-4`（改 import）、`:87-89`（改用 `imgRatioOf` / `cellRatioOf`）

**Interfaces:**
- Consumes: `LayoutCell`、`Photo`（皆來自 `src/types.ts`）
- Produces:
  - `coverPct(scale: number, imgRatio: number, cellRatio: number): { w: number; h: number }`
  - `clampOffsets(scale: number, x: number, y: number, imgRatio: number, cellRatio: number): { x: number; y: number }`
  - `cellRatioOf(cell: LayoutCell, canvasW: number, canvasH: number): number`
  - `imgRatioOf(photo: Photo | null): number`

- [ ] **Step 1: 寫失敗的測試**

Create `src/cellFit.test.ts`：

```ts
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
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `npm test -- cellFit`
Expected: FAIL — `Failed to resolve import "./cellFit"`

- [ ] **Step 3: 建立 `src/cellFit.ts`**

```ts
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
```

- [ ] **Step 4: 跑測試確認通過**

Run: `npm test -- cellFit`
Expected: PASS（4 + 4 + 1 + 2 個 assertion 群組全綠）

- [ ] **Step 5: 改 `PhotoCell.tsx` 用新模組**

在 `src/components/PhotoCell.tsx`：

1. 把第 1–4 行的 import 區塊改成（`filterToCss` 保留）：

```tsx
import { useEffect, useRef, useState } from 'react';
import { cellRatioOf, clampOffsets, coverPct, imgRatioOf } from '../cellFit';
import { filterToCss } from '../types';
import type { CellState, LayoutCell, Photo } from '../types';
import type { ResizeDir } from '../resize';
```

2. 刪掉第 30–51 行的本地 `coverPct` 與 `clampOffsets` 定義（連同它們上方的註解一起搬走了）。**保留** 第 28 行的 `const clamp = ...`，`scale` 的上下限仍在用它。

3. 第 87–89 行的比例計算改成呼叫新函式：

```tsx
  const imgRatio = imgRatioOf(photo);
  const cellRatio = cellRatioOf(cell, canvasW, canvasH);
```

其餘呼叫點（wheel、滑桿、拖曳、±按鈕）簽章不變，不需修改。

- [ ] **Step 6: 驗證重構沒改行為**

Run: `npm test && npm run lint && npx tsc -b`
Expected: 三個都通過，且 lint 沒有 `clamp is defined but never used` 之類的警告。

- [ ] **Step 7: Commit**

```bash
git add src/cellFit.ts src/cellFit.test.ts src/components/PhotoCell.tsx
git commit -m "refactor: 抽出 cellFit 模組（cover 尺寸與位移夾限）"
```

---

### Task 2: 互換的純函式（含互換後重新夾限）

**Files:**
- Modify: `src/cellFit.ts`（新增兩個匯出）
- Modify: `src/cellFit.test.ts`（新增兩個 describe 區塊）

**Interfaces:**
- Consumes: Task 1 的 `clampOffsets`、`cellRatioOf`；`CellState`、`LayoutCell`（來自 `src/types.ts`）
- Produces:
  - `swapCellStates(states: CellState[], i: number, j: number): CellState[]`
  - `swapCellsWithRefit(states: CellState[], cells: LayoutCell[], i: number, j: number, canvasW: number, canvasH: number, imgRatioFor: (photoId: string | null) => number): CellState[]`

- [ ] **Step 1: 寫失敗的測試**

在 `src/cellFit.test.ts` 最上方的 import 加入新函式與型別：

```ts
import {
  cellRatioOf,
  clampOffsets,
  coverPct,
  imgRatioOf,
  swapCellStates,
  swapCellsWithRefit,
} from './cellFit';
import type { CellState, LayoutCell, Photo } from './types';
import { DEFAULT_FILTER } from './types';
```

在檔案末尾加上：

```ts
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
  // Cell 0 is wide (2:1), cell 1 is tall (1:2), on a square canvas.
  const cells: LayoutCell[] = [
    { x: 0, y: 0, w: 100, h: 50 },
    { x: 0, y: 50, w: 50, h: 100 },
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
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `npm test -- cellFit`
Expected: FAIL — `swapCellStates is not a function` / `swapCellsWithRefit is not a function`

- [ ] **Step 3: 實作**

在 `src/cellFit.ts` 末尾加上（並把 import 改為 `import type { CellState, LayoutCell, Photo } from './types';`）：

```ts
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
```

- [ ] **Step 4: 跑測試確認通過**

Run: `npm test -- cellFit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/cellFit.ts src/cellFit.test.ts
git commit -m "feat: 格子內容互換的純函式（含互換後位移夾限）"
```

---

### Task 3: 命中測試 `cellAtPoint`

拖曳放開時要知道游標落在哪一格。用幾何而不是 `elementFromPoint`，因為文字／圖形圖層蓋在格子上方時，DOM 命中會傳回圖層而不是底下的格子。

**Files:**
- Modify: `src/cellFit.ts`
- Modify: `src/cellFit.test.ts`

**Interfaces:**
- Produces: `cellAtPoint(cells: LayoutCell[], px: number, py: number): number | null`（`px`/`py` 是畫布百分比座標）

- [ ] **Step 1: 寫失敗的測試**

`src/cellFit.test.ts` 的 import 加入 `cellAtPoint`，並在檔尾加上：

```ts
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
});
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `npm test -- cellFit`
Expected: FAIL — `cellAtPoint is not a function`

- [ ] **Step 3: 實作**

在 `src/cellFit.ts` 末尾加上：

```ts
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
```

- [ ] **Step 4: 跑測試確認通過**

Run: `npm test -- cellFit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/cellFit.ts src/cellFit.test.ts
git commit -m "feat: 依畫布百分比座標找格子的命中測試"
```

---

### Task 4: ⇄ 把手、拖曳視覺狀態與 `App` 串接

`PhotoCell` 的新 prop 是必填的，所以 UI 與 App 串接必須同一筆完成，否則中間狀態的 `tsc` 是紅的。

**Files:**
- Modify: `src/components/PhotoCell.tsx`（Props、className、把手按鈕）
- Modify: `src/styles.css`（`.cell-move-btn` 區塊之後，約第 497 行）
- Modify: `src/App.tsx` — import 區（第 13 行附近）、state 宣告（第 186 行附近）、`startCellMove` 之後（第 562 行附近）、`<PhotoCell>` 的 props（第 1309–1337 行）

**Interfaces:**
- Consumes: `swapCellsWithRefit`、`cellAtPoint`、`imgRatioOf`（Task 1–3）
- Produces: `PhotoCell` 新增三個 props —
  - `onSwapStart: (e: React.PointerEvent) => void`
  - `swapSource?: boolean`
  - `swapTarget?: boolean`

- [ ] **Step 1: `PhotoCell` 的 Props 加三個欄位**

在 `src/components/PhotoCell.tsx` 的 `type Props` 裡，`onMoveStart` 下面加：

```tsx
  onSwapStart: (e: React.PointerEvent) => void;
```

並在 `useFullSrc?: boolean;` 下面加：

```tsx
  swapSource?: boolean;
  swapTarget?: boolean;
```

同步把這三個名字加進函式的解構參數清單（`onMoveStart,` 後面加 `onSwapStart,`；`useFullSrc,` 後面加 `swapSource,` 與 `swapTarget,`）。

- [ ] **Step 2: className 加上拖曳狀態**

把根 `<div>` 的 `className` 改成：

```tsx
      className={`cell ${selected ? 'is-selected' : ''} ${photo ? 'has-photo' : 'empty'} ${
        dropHover ? 'is-drop-hover' : ''
      } ${swapSource ? 'is-swap-source' : ''} ${swapTarget ? 'is-swap-target' : ''}`}
```

- [ ] **Step 3: 加入 ⇄ 把手**

在現有 `cell-move-btn` 的 `{selected && (...)}` 區塊**之後**，緊接著加上：

```tsx
      {selected && (
        <button
          type="button"
          className="cell-swap-btn"
          onPointerDown={(e) => {
            e.stopPropagation();
            onSwapStart(e);
          }}
          title="拖到另一格互換內容"
        >
          ⇄
        </button>
      )}
```

條件只看 `selected`（不看 `photo`），空格也要顯示把手才能把照片搬進空格。

- [ ] **Step 4: 加 CSS**

在 `src/styles.css` 的 `.cell-move-btn:active { ... }` 之後、`/* edge resize handles */` 之前插入：

```css
/* swap handle (next to the move handle) */
.cell-swap-btn {
  position: absolute;
  top: 6px;
  left: 38px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: rgba(15, 16, 20, 0.85);
  backdrop-filter: blur(6px);
  border: 1px solid var(--border-strong);
  color: var(--text);
  font-size: 14px;
  line-height: 1;
  cursor: grab;
  z-index: 5;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.cell-swap-btn:hover {
  background: rgba(155, 107, 253, 0.6);
  color: white;
}
.cell-swap-btn:active {
  cursor: grabbing;
}

/* swap drag feedback — purple, to read apart from blue selection and dashed file-drop */
.cell.is-swap-source {
  opacity: 0.45;
}
.cell.is-swap-target {
  outline: 3px solid var(--accent-2);
  outline-offset: -3px;
  background: rgba(155, 107, 253, 0.22);
}
```

此時 `npx tsc -b` 會擋（`App.tsx` 缺必填的 `onSwapStart`），這是預期的——繼續下一步補上。

- [ ] **Step 5: `App.tsx` 加 import**

在 `src/App.tsx` 的 `import { grid } from './layouts';` 下面加：

```tsx
import { cellAtPoint, imgRatioOf, swapCellsWithRefit } from './cellFit';
```

- [ ] **Step 6: 加拖曳狀態**

在 `const [selected, setSelected] = useState<number[]>([]);`（約第 186 行）下面加：

```tsx
  // 互換拖曳進行中：from = 來源格，over = 目前游標下的目標格（null = 沒有有效目標）
  const [swapDrag, setSwapDrag] = useState<{ from: number; over: number | null } | null>(null);
```

- [ ] **Step 7: 加 `swapCells` 與 `startCellSwap`**

在 `startCellMove` 函式（結束於約第 562 行）之後、`startResize` 之前插入：

```tsx
  const swapCells = (i: number, j: number) => {
    setCellStates((cs) =>
      swapCellsWithRefit(cs, layout.cells, i, j, config.width, config.height, (photoId) =>
        imgRatioOf(photoId ? photoMap.get(photoId) ?? null : null)
      )
    );
    // 選取跟著照片走：使用者剛把內容丟到目標格，注意力也在那裡。
    setSelected([j]);
  };

  const startCellSwap = (idx: number, e: React.PointerEvent) => {
    const stage = stageRef.current;
    if (!stage) return;
    e.preventDefault();
    e.stopPropagation();
    // 拖曳期間版面不會變，先固定一份幾何供命中測試使用。
    const cells = layout.cells.map((c) => ({ ...c }));
    let over: number | null = null;
    setSwapDrag({ from: idx, over: null });
    const onMove = (ev: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      const px = ((ev.clientX - rect.left) / rect.width) * 100;
      const py = ((ev.clientY - rect.top) / rect.height) * 100;
      const hit = cellAtPoint(cells, px, py);
      over = hit === idx ? null : hit;
      setSwapDrag({ from: idx, over });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      setSwapDrag(null);
      if (over != null) swapCells(idx, over);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    // eslint-disable-next-line react-hooks/immutability -- imperative drag-cursor feedback in a pointer handler
    document.body.style.cursor = 'grabbing';
  };
```

`swapCells` 必須定義在 `startCellSwap` **之前**（兩者都是 `const` 箭頭函式，順序錯了會在執行時撞上 TDZ）。

- [ ] **Step 8: 把 props 傳進 `<PhotoCell>`**

在 `onMoveStart={(e) => startCellMove(i, e)}`（約第 1332 行）下面加：

```tsx
                      onSwapStart={(e) => startCellSwap(i, e)}
```

在 `useFullSrc={...}`（約第 1336 行）下面加：

```tsx
                      swapSource={swapDrag?.from === i}
                      swapTarget={swapDrag?.over === i}
```

- [ ] **Step 9: 型別檢查、lint、測試全綠**

Run: `npm test && npm run lint && npx tsc -b`
Expected: 三個全部通過（Step 4 之後的型別錯誤此時應消失）

- [ ] **Step 10: Commit**

```bash
git add src/components/PhotoCell.tsx src/styles.css src/App.tsx
git commit -m "feat: 拖曳 ⇄ 把手互換兩格內容"
```

---

### Task 5: 手動驗收與版本號

拖曳互動沒有自動化測試（與既有的 resize / move 拖曳一致），必須實機走一輪。

**Files:**
- Modify: `package.json:4`（`"version": "0.1.9"` → `"0.1.10"`）
- Modify: `src-tauri/tauri.conf.json:4`（`"version": "0.1.9"` → `"0.1.10"`）
- Modify: `README.md`（「### 版型」功能清單補一行）

- [ ] **Step 1: 啟動 dev server**

Run: `npm run dev`
在瀏覽器開出現的網址。

- [ ] **Step 2: 逐項驗收**

1. 選 4 格版型，拖 4 張照片進去填滿。
2. 挑一格：放大到約 1.8x、套「黑白」濾鏡、加白色邊框。
3. 點選那一格 → 左上應出現 `✥` 與 `⇄` 兩個把手，不重疊。
4. 按住 `⇄` 拖到另一格：來源格變半透明、游標下的目標格出現紫色實線外框。
5. 放開 → 兩格內容整包對調（照片、縮放、黑白、白邊框都跟著走），**格子的位置與大小不變**。
6. 清空其中一格（`✕`），再把有照片的格子 `⇄` 拖到空格 → 照片搬過去，來源格變空。
7. 拖 `⇄` 到畫布外放開 → 什麼都沒發生。
8. 拖 `⇄` 放回自己那一格 → 什麼都沒發生，也不該有紫色外框。
9. 用「自訂格線」做一個長寬比差很大的版型（例如 1×3），在其中兩格互換 → 照片仍填滿格子，邊緣不露出背景色。
10. 按 `Ctrl+Z` → 互換被復原；`Ctrl+Y`（或 `Ctrl+Shift+Z`）→ 互換重做。
11. 匯出 PNG → 匯出結果與畫面預覽一致。

任何一項不符就停下來修，修完重跑本 task 的 Step 2。

- [ ] **Step 3: 更新版本號與 README**

1. `package.json` 第 4 行：`"version": "0.1.9"` → `"version": "0.1.10"`
2. `src-tauri/tauri.conf.json` 第 4 行：同樣改成 `"0.1.10"`（兩處必須一致，安裝檔版本取自這裡）
3. `README.md` 的「### 版型」清單（約第 22 行「**自由版型編輯**」那一行之後）加一行：

```markdown
- **格子內容互換** — 選中格子拖曳 ⇄ 把手到另一格,兩格照片與其縮放 / 濾鏡 / 邊框整包對調(版面不變)
```

README 內文用半形逗號 `,` 而非全形，跟既有行一致。

- [ ] **Step 4: 最終驗證**

Run: `npm test && npm run lint && npm run build`
Expected: 全部通過（`npm run build` 會跑 `tsc -b` 加 vite build）

- [ ] **Step 5: Commit**

```bash
git add package.json src-tauri/tauri.conf.json README.md
git commit -m "v0.1.10: 格子內容互換"
```

---

## 附錄：命中測試的座標假設

`.stage` 沒有 border，且全域 `* { box-sizing: border-box }`（`src/index.css`）。絕對定位子元素的 containing block 是 padding box，而無 border 時 padding box 的原點與 `getBoundingClientRect()` 的原點重合、寬高也相同。所以 `layout.cells` 的百分比座標與 `(clientX - rect.left) / rect.width * 100` 是同一個座標系，不需要為 `.stage` 的 `padding: gap/2` 做補償。

格子視覺上還多縮排了 `gap/2` px（`PhotoCell` 的 `left: calc(x% + gap/2px)`），命中測試忽略這一點——等於格線縫隙算給最近的格子，對拖放來說是想要的行為。
