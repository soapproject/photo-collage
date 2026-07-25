# 設計：格子內容互換

日期：2026-07-26
狀態：已核准（待寫實作計畫）

## 問題

照片上傳後會依序自動填入格子。使用者常在填完之後才發現順序不理想（例如左上那格的照片放右上比較好看），目前唯一的補救方式是把兩格都清空再重新指定照片——清空同時也會丟掉該格已經調好的縮放、位移、濾鏡與邊框。

需要一個直接把兩格內容對調的操作。

## 現況

格子的**幾何**與**內容**是兩個平行陣列，索引一一對應（`src/App.tsx`）：

- `layout.cells: LayoutCell[]` —— 每格的 `x / y / w / h`（畫布百分比）
- `cellStates: CellState[]` —— 每格的 `photoId`、`scale`、`offsetX/Y`、`rotate`、`flipH/V`、`filter`、`border`、`shadow`

因為兩者分離，「互換內容」就是交換 `cellStates` 的兩個元素，`layout.cells` 完全不動。

## 目標行為（已與使用者確認）

**選中格子上的 ⇄ 把手拖到另一格放開，兩格內容整包互換，版面不變。**

- 互換範圍是**整包 `CellState`**：照片、縮放、位移、旋轉、翻轉、濾鏡、邊框、陰影全部跟著走。所見即所得地搬過去。
- 格子的位置與大小（`layout.cells`）完全不變。
- 與空格互換即是「搬移」：照片移到空格，原格變空。這走同一條程式路徑，不做特例。

## 方案

### 1. 互動：⇄ 拖曳把手

沿用現有 `✥ 移動格子` 把手的模式（`PhotoCell.tsx` 的 `cell-move-btn`，`selected && ...` 才渲染）。

- 選中的格子多渲染一個 `⇄` 把手，class `cell-swap-btn`，緊鄰 `✥`。
- **有照片與空格都要顯示**（空格顯示才能把照片搬進空格）。對照：`✥` 目前是 `selected` 就顯示，`cell-controls` 才要求 `selected && photo`。⇄ 跟 `✥` 一樣只看 `selected`。
- `onPointerDown` 要 `stopPropagation()` + `preventDefault()`，避免觸發格子本身的照片平移與選取邏輯。

拖曳過程（實作在 `App.tsx`，與 `startCellMove` / `startResize` 同樣的 window 監聽模式）：

- 以 `stageRef` 的 `getBoundingClientRect()` 把游標座標換算成畫布百分比。
- 命中測試：**反向**掃 `layout.cells`（由後往前），取第一個滿足 `px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h` 的索引。反向掃是為了與 DOM 疊放順序一致——格子重疊時，視覺上在最上層的（陣列較後者）優先。
- 拖曳中的視覺回饋：目標格加 `is-swap-target`（高亮外框），來源格加 `is-swap-source`（半透明），`document.body.style.cursor = 'grabbing'`。
- 放開時：
  - 命中的索引存在且 ≠ 來源 → 執行互換，並把選取設為 `[目標索引]`（注意力跟著照片走）。
  - 命中 `null`（拖到畫布外）或命中自己 → 取消，不改任何狀態。

### 2. 狀態：`swapCells(i, j)`

`cellStates` 的兩個元素整包對調，`layout` 不動。

因為兩格的長寬比可能不同，A 的 `offsetX/Y` 直接搬到 B 可能超出 B 的可平移範圍，導致照片邊緣露出底色。所以**互換後對兩格各自用新格的比例重新夾限一次 offset**。

夾限需要的數學目前鎖在 `PhotoCell.tsx`（`coverPct` 與 `clampOffsets`，第 33–51 行），是模組私有的。

**抽出共用模組 `src/cellFit.ts`：**

```ts
export function coverPct(scale: number, imgRatio: number, cellRatio: number): { w: number; h: number }
export function clampOffsets(
  scale: number, x: number, y: number, imgRatio: number, cellRatio: number
): { x: number; y: number }
export function cellRatioOf(cell: LayoutCell, canvasW: number, canvasH: number): number  // (cell.w / cell.h) * (canvasW / canvasH)
export function imgRatioOf(photo: Photo | null): number  // 無圖或高度為 0 時回 1
export function swapCellStates(states: CellState[], i: number, j: number): CellState[]  // 純函式，i === j 或索引越界時原樣返回
```

- `PhotoCell.tsx` 移除本地定義，改 import。行為不變。
- `App.tsx` 的 `swapCells(i, j)` handler：先呼叫純函式 `swapCellStates` 對調，再對兩格各自算出新的 `imgRatio`（照片來自 `photoMap`）與 `cellRatio`（來自 `layout.cells[idx]` 與 `config.width/height`），用 `clampOffsets` 修正 `offsetX/Y`。
- 這樣夾限只有一份實作，不會在 UI 與互換兩處漂移。

### 3. Undo / Redo

不需額外處理。`App.tsx` 的 history 已在監看 `cellStates`（`bumpHistory` 的相依陣列含 `cellStates`），互換一次就是一筆可復原的歷史。

### 4. 樣式

`src/styles.css` 新增：

- `.cell-swap-btn` —— 比照 `.cell-move-btn` 的尺寸與定位，往旁邊偏移一個按鈕寬。
- `.cell.is-swap-target` —— 高亮外框（與 `.is-drop-hover` 區別開，用不同色）。
- `.cell.is-swap-source` —— 降低不透明度。

## 邊界情況

- **兩格都是空的**：互換兩個 `DEFAULT_CELL`，畫面無變化。無害，不特別擋。
- **格子重疊**：命中測試取最上層（陣列較後者）。
- **拖曳中格子數量改變**：不可能——拖曳期間沒有其他 UI 可操作。
- **旋轉 90°/270° 的照片**：夾限沿用現有的未旋轉座標近似，與現況一致，不在本次範圍。

## 驗證

自動化測試 `src/cellFit.test.ts`（vitest，`npm test`，與現有 `aspect.test.ts` / `textStyle.test.ts` 同風格）：

- `clampOffsets`：橫圖進直格、直圖進橫格、`scale = 1` 無縮放時的每軸上限。
- `swapCellStates`：整包對調（含 `filter`/`border`/`shadow` 全部跟著走）、與空格互換、`i === j` 時原樣返回、索引越界時原樣返回。

拖曳命中測試不寫自動化測試（與既有的 resize / move 拖曳一致），改手動在 dev server 驗證：

1. 4 格版型填滿照片，其中一格調過縮放＋濾鏡＋邊框。
2. 拖 ⇄ 到另一格 → 兩格內容整包對調，格子大小位置不變。
3. 拖 ⇄ 到空格 → 照片搬過去，原格變空。
4. 拖到畫布外放開 → 無變化。
5. 長寬比差很多的兩格互換 → 照片仍填滿，邊緣不露底色。
6. Ctrl+Z 可復原互換。
7. 匯出 PNG 與預覽一致。
