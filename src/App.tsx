import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { exportStageToPngDataUrl } from './exportCanvas';
import type { CellImage } from './exportCanvas';
import { probeAnimation } from './animation';
import { exportStageToGif, hasAnimatedCell } from './gifExport';
import type { GifProgress } from './gifExport';
import { Dropzone } from './components/Dropzone';
import { LayoutPicker } from './components/LayoutPicker';
import { PhotoCell } from './components/PhotoCell';
import { TextLayer } from './components/TextLayer';
import { TextPanel } from './components/TextPanel';
import { FilterPanel } from './components/FilterPanel';
import { CellStylePanel } from './components/CellStylePanel';
import { SizeInput } from './components/SizeInput';
import { ShapeLayer } from './components/ShapeLayer';
import { ShapePanel } from './components/ShapePanel';
import { grid } from './layouts';
import { cellAtPoint, imgRatioOf, swapCellsWithRefit } from './cellFit';
import {
  ASPECT_RATIOS,
  DEFAULT_FILTER,
  FONT_FAMILIES,
  defaultShapeFor,
  ratioMatches,
} from './types';
import { applyResize, type ResizeDir } from './resize';
import {
  DEFAULT_CANVAS_CONFIG,
  loadCanvasConfig,
  loadCustomGrid,
  loadLayout,
  loadShapeStyle,
  loadUseOriginalAlways,
  loadGifMaxMB,
  saveGifMaxMB,
  saveCanvasConfig,
  saveCustomGrid,
  saveLayout,
  saveShapeStyle,
  saveUseOriginalAlways,
} from './prefs';
import type { ShapeStyle } from './prefs';
import type {
  CanvasConfig,
  CellFilter,
  CellState,
  Layout,
  Photo,
  ShapeItem,
  ShapeKind,
  TextItem,
  TextStyleSpec,
} from './types';
import './styles.css';

const cloneLayout = (l: Layout): Layout => ({
  ...l,
  cells: l.cells.map((c) => ({ ...c })),
});

const PERSIST_DEBOUNCE_MS = 300;

/** Persists `value` once it settles — sliders and cell drags fire on every pixel. */
function usePersisted<T>(value: T, save: (v: T) => void) {
  useEffect(() => {
    const t = setTimeout(() => save(value), PERSIST_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [value, save]);
}

function CustomGridRow({ onApply }: { onApply: (cols: number, rows: number) => void }) {
  const [cols, setCols] = useState(() => String(loadCustomGrid().cols));
  const [rows, setRows] = useState(() => String(loadCustomGrid().rows));
  const apply = () => {
    const c = Math.max(1, Math.min(12, parseInt(cols, 10) || 1));
    const r = Math.max(1, Math.min(12, parseInt(rows, 10) || 1));
    saveCustomGrid({ cols: c, rows: r });
    onApply(c, r);
  };
  return (
    <div className="custom-grid-row">
      <span>自訂</span>
      <input
        type="number"
        className="num-input num-input-tiny"
        min={1}
        max={12}
        value={cols}
        onChange={(e) => setCols(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && apply()}
        title="欄"
      />
      <span className="custom-grid-x">×</span>
      <input
        type="number"
        className="num-input num-input-tiny"
        min={1}
        max={12}
        value={rows}
        onChange={(e) => setRows(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && apply()}
        title="列"
      />
      <button className="btn" onClick={apply}>套用</button>
    </div>
  );
}

const DEFAULT_CELL: CellState = {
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
};

type EditableState = {
  photos: Photo[];
  layout: Layout;
  cellStates: CellState[];
  texts: TextItem[];
  shapes: ShapeItem[];
  config: CanvasConfig;
};

const HISTORY_LIMIT = 100;
const HISTORY_DEBOUNCE_MS = 400;

const statesDiffer = (a: EditableState, b: EditableState) =>
  a.photos !== b.photos ||
  a.layout !== b.layout ||
  a.cellStates !== b.cellStates ||
  a.texts !== b.texts ||
  a.shapes !== b.shapes ||
  a.config !== b.config;

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

const THUMB_MAX = 800;

async function loadPhoto(file: File): Promise<Photo> {
  const fullSrc = URL.createObjectURL(file);
  const img = new Image();
  img.src = fullSrc;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Failed to load ${file.name}`));
  });
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  let src = fullSrc;
  const longest = Math.max(nw, nh);
  // 動圖不做 JPEG 縮圖,否則預覽只剩第一幀
  const animation = (await probeAnimation(file)) ?? undefined;
  if (longest > THUMB_MAX && !animation) {
    const scale = THUMB_MAX / longest;
    const tw = Math.max(1, Math.round(nw * scale));
    const th = Math.max(1, Math.round(nh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, tw, th);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85)
      );
      if (blob) src = URL.createObjectURL(blob);
    }
  }
  return {
    id: newId(),
    src,
    fullSrc,
    name: file.name,
    naturalWidth: nw,
    naturalHeight: nh,
    animation,
  };
}

/** 存檔:Tauri 走存檔對話框,瀏覽器(dev)走下載 */
async function saveDataUrl(dataUrl: string, filename: string, command: 'save_png' | 'save_gif') {
  if ('__TAURI_INTERNALS__' in window) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<boolean>(command, { dataUrl, defaultName: filename });
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
  return true;
}

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

export default function App() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [layout, setLayout] = useState<Layout>(loadLayout);
  const [cellStates, setCellStates] = useState<CellState[]>(() =>
    layout.cells.map(() => ({ ...DEFAULT_CELL }))
  );
  const [selected, setSelected] = useState<number[]>([]);
  // 互換拖曳進行中：from = 來源格，over = 目前游標下的目標格（null = 沒有有效目標）
  const [swapDrag, setSwapDrag] = useState<{ from: number; over: number | null } | null>(null);
  const primary: number | null = selected.length === 1 ? selected[0] : null;
  const [config, setConfig] = useState<CanvasConfig>(loadCanvasConfig);
  usePersisted(config, saveCanvasConfig);
  usePersisted(layout, saveLayout);
  const [exporting, setExporting] = useState(false);
  const [gifMaxMB, setGifMaxMB] = useState(loadGifMaxMB);
  usePersisted(gifMaxMB, saveGifMaxMB);
  const [gifProgress, setGifProgress] = useState<GifProgress | null>(null);
  // GIF 匯出會逐幀讀取預覽 DOM,期間必須鎖住所有編輯操作(含快捷鍵)
  const [gifBusy, setGifBusy] = useState(false);
  const [gifLimitDraft, setGifLimitDraft] = useState(String(gifMaxMB));
  const [exportNote, setExportNote] = useState<string | null>(null);
  const gifAbortRef = useRef<AbortController | null>(null);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [useOriginalAlways, setUseOriginalAlways] = useState(loadUseOriginalAlways);
  usePersisted(useOriginalAlways, saveUseOriginalAlways);
  const [stageZoom, setStageZoom] = useState(1);
  const [texts, setTexts] = useState<TextItem[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [shapes, setShapes] = useState<ShapeItem[]>([]);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });
  const stageRef = useRef<HTMLDivElement>(null);
  const stageAreaRef = useRef<HTMLDivElement>(null);
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 8;

  const zoomBy = useCallback((factor: number, anchorClientX?: number, anchorClientY?: number) => {
    const el = stageAreaRef.current;
    if (!el) {
      setStageZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z * factor)));
      return;
    }
    const wrapBefore = el.querySelector('.stage-wrap')?.getBoundingClientRect();
    const areaRect = el.getBoundingClientRect();
    const cx = anchorClientX ?? areaRect.left + areaRect.width / 2;
    const cy = anchorClientY ?? areaRect.top + areaRect.height / 2;
    const fx = wrapBefore ? (cx - wrapBefore.left) / wrapBefore.width : 0.5;
    const fy = wrapBefore ? (cy - wrapBefore.top) / wrapBefore.height : 0.5;
    setStageZoom((z) => {
      const newZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z * factor));
      if (newZ === z) return z;
      requestAnimationFrame(() => {
        const node = stageAreaRef.current;
        if (!node) return;
        const wrapAfter = node.querySelector('.stage-wrap')?.getBoundingClientRect();
        if (!wrapAfter) return;
        const desiredLeft = cx - fx * wrapAfter.width;
        const desiredTop = cy - fy * wrapAfter.height;
        node.scrollLeft += wrapAfter.left - desiredLeft;
        node.scrollTop += wrapAfter.top - desiredTop;
      });
      return newZ;
    });
  }, []);

  const setZoom = useCallback((next: number) => {
    setStageZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next)));
  }, []);

  useEffect(() => {
    const el = stageAreaRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      const onPhotoCell =
        !!target?.closest && !!target.closest('.cell.has-photo') && !e.ctrlKey && !e.metaKey;
      if (onPhotoCell) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      zoomBy(factor, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => el.removeEventListener('wheel', onWheel, { capture: true } as EventListenerOptions);
  }, [zoomBy]);

  useEffect(() => {
    const el = stageAreaRef.current;
    if (!el) return;
    let spaceDown = false;
    let pan: { startX: number; startY: number; sl: number; st: number; pointerId: number } | null = null;

    const isFormFocused = () => {
      const tag = document.activeElement?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA';
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !spaceDown && !isFormFocused()) {
        spaceDown = true;
        el.classList.add('is-panning');
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceDown = false;
        el.classList.remove('is-panning', 'is-panning-active');
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const isMiddle = e.button === 1;
      if (!(spaceDown || isMiddle)) return;
      e.preventDefault();
      e.stopPropagation();
      pan = {
        startX: e.clientX,
        startY: e.clientY,
        sl: el.scrollLeft,
        st: el.scrollTop,
        pointerId: e.pointerId,
      };
      el.setPointerCapture?.(e.pointerId);
      el.classList.add('is-panning-active');
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!pan || pan.pointerId !== e.pointerId) return;
      el.scrollLeft = pan.sl - (e.clientX - pan.startX);
      el.scrollTop = pan.st - (e.clientY - pan.startY);
    };
    const endPan = (e: PointerEvent) => {
      if (pan?.pointerId === e.pointerId) {
        el.releasePointerCapture?.(e.pointerId);
        pan = null;
        el.classList.remove('is-panning-active');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    el.addEventListener('pointerdown', onPointerDown, { capture: true });
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', endPan);
    el.addEventListener('pointercancel', endPan);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      el.removeEventListener('pointerdown', onPointerDown, { capture: true } as EventListenerOptions);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', endPan);
      el.removeEventListener('pointercancel', endPan);
    };
  }, []);
  const clipboardRef = useRef<
    | { kind: 'text'; item: TextItem }
    | { kind: 'shape'; item: ShapeItem }
    | null
  >(null);
  const lastShapeStyleRef = useRef<ShapeStyle>(loadShapeStyle());
  // 互換拖曳結束時置 true,讓緊接著在 .stage-area 上發生的那次 click(放開在灰邊)
  // 消耗掉這個旗標、不清空選取——pointerdown 的 preventDefault 擋不掉相容性 click。
  const swapJustEndedRef = useRef(false);
  // 放開的位置若不在 .stage-area 底下(側欄、工具列、視窗外),上面那次 click
  // 永遠不會發生,旗標會卡住吃掉使用者下一次真正的「點空白處取消選取」。
  // 旗標只會在 pointerup/pointercancel 收尾時置 true,所以下一次 pointerdown
  // 必定屬於全新的互動,在 capture 階段(搶在 React 的 handler 前)清掉它是安全的。
  useEffect(() => {
    const onPointerDown = () => {
      swapJustEndedRef.current = false;
    };
    window.addEventListener('pointerdown', onPointerDown, { capture: true });
    return () => window.removeEventListener('pointerdown', onPointerDown, { capture: true });
  }, []);
  // startCellSwap 的 pointerup/pointercancel handler 是拖曳開始那次 render 就
  // 凍結的 closure,裡面直接讀到的 cellStates / layout.cells 是那次 render 的
  // 舊陣列。拖曳途中 Ctrl+Z 能讓陣列變短,swapCells 收尾時要驗證 selected 的索引
  // 對「現在」這一刻仍然有效,得靠這個 ref 拿最新長度,不能信任 closure 裡的舊值。
  const liveCellCountRef = useRef({ cellStates: cellStates.length, layoutCells: layout.cells.length });
  useEffect(() => {
    liveCellCountRef.current = { cellStates: cellStates.length, layoutCells: layout.cells.length };
  }, [cellStates.length, layout.cells.length]);

  const historyRef = useRef<{
    past: EditableState[];
    future: EditableState[];
    current: EditableState;
  }>({
    past: [],
    future: [],
    current: { photos: [], layout, cellStates, texts: [], shapes: [], config },
  });
  const [historyFlags, setHistoryFlags] = useState({ canUndo: false, canRedo: false });
  const bumpHistory = useCallback(() => {
    setHistoryFlags({
      canUndo: historyRef.current.past.length > 0,
      canRedo: historyRef.current.future.length > 0,
    });
  }, []);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const current: EditableState = { photos, layout, cellStates, texts, shapes, config };
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const prev = historyRef.current.current;
      if (statesDiffer(prev, current)) {
        historyRef.current.past.push(prev);
        if (historyRef.current.past.length > HISTORY_LIMIT) historyRef.current.past.shift();
        historyRef.current.future = [];
        historyRef.current.current = current;
        bumpHistory();
      }
    }, HISTORY_DEBOUNCE_MS);
  }, [photos, layout, cellStates, texts, shapes, config, bumpHistory]);

  const applyState = (s: EditableState) => {
    historyRef.current.current = s;
    setPhotos(s.photos);
    setLayout(s.layout);
    setCellStates(s.cellStates);
    setTexts(s.texts);
    setShapes(s.shapes);
    setConfig(s.config);
    setSelected([]);
    setSelectedTextId(null);
    setSelectedShapeId(null);
  };

  const flushPendingHistory = () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const current: EditableState = { photos, layout, cellStates, texts, shapes, config };
    const prev = historyRef.current.current;
    if (statesDiffer(prev, current)) {
      historyRef.current.past.push(prev);
      if (historyRef.current.past.length > HISTORY_LIMIT) historyRef.current.past.shift();
      historyRef.current.future = [];
      historyRef.current.current = current;
    }
  };

  const undo = useCallback(() => {
    flushPendingHistory();
    if (!historyRef.current.past.length) return;
    const prev = historyRef.current.past.pop()!;
    historyRef.current.future.push(historyRef.current.current);
    applyState(prev);
    bumpHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos, layout, cellStates, texts, shapes, config]);

  const redo = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (!historyRef.current.future.length) return;
    const next = historyRef.current.future.pop()!;
    historyRef.current.past.push(historyRef.current.current);
    applyState(next);
    bumpHistory();
  }, [bumpHistory]);

  const { canUndo, canRedo } = historyFlags;

  const pasteFromClipboard = useCallback(() => {
    const src = clipboardRef.current;
    if (!src) return;
    const id = newId();
    if (src.kind === 'text') {
      const copy: TextItem = {
        ...src.item,
        id,
        x: Math.min(95, src.item.x + 3),
        y: Math.min(95, src.item.y + 3),
      };
      setTexts((ts) => [...ts, copy]);
      setSelectedTextId(id);
      setSelected([]);
      setSelectedShapeId(null);
      clipboardRef.current = { kind: 'text', item: copy };
    } else {
      const copy: ShapeItem = {
        ...src.item,
        id,
        x: Math.min(100 - src.item.w, src.item.x + 3),
        y: Math.min(100 - src.item.h, src.item.y + 3),
      };
      setShapes((ss) => [...ss, copy]);
      setSelectedShapeId(id);
      setSelected([]);
      setSelectedTextId(null);
      clipboardRef.current = { kind: 'shape', item: copy };
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === 'c' || e.key === 'C')) {
        if (selectedTextId) {
          const src = texts.find((t) => t.id === selectedTextId);
          if (src) {
            clipboardRef.current = { kind: 'text', item: src };
            e.preventDefault();
          }
        } else if (selectedShapeId) {
          const src = shapes.find((s) => s.id === selectedShapeId);
          if (src) {
            clipboardRef.current = { kind: 'shape', item: src };
            e.preventDefault();
          }
        }
        return;
      }
      if (mod && (e.key === 'v' || e.key === 'V') && clipboardRef.current) {
        e.preventDefault();
        pasteFromClipboard();
        return;
      }
      if (mod && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        undo();
      } else if (mod && ((e.shiftKey && (e.key === 'z' || e.key === 'Z')) || e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, selectedTextId, texts, selectedShapeId, shapes, pasteFromClipboard]);

  const loadPhotosSequential = useCallback(async (files: File[]): Promise<Photo[]> => {
    setImportProgress({ done: 0, total: files.length });
    const loaded: Photo[] = [];
    for (let i = 0; i < files.length; i++) {
      try {
        const photo = await loadPhoto(files[i]);
        loaded.push(photo);
      } catch (err) {
        console.error('loadPhoto failed', err);
      }
      setImportProgress({ done: i + 1, total: files.length });
    }
    setImportProgress(null);
    return loaded;
  }, []);

  const addPhotosAndFill = useCallback(
    async (files: File[]) => {
      const imgs = files.filter((f) => f.type.startsWith('image/'));
      if (!imgs.length) return;
      const loaded = await loadPhotosSequential(imgs);
      setPhotos((prev) => [...prev, ...loaded]);
      setCellStates((cs) => {
        const queue = [...loaded];
        return cs.map((c) => {
          if (c.photoId) return c;
          const p = queue.shift();
          return p ? { ...DEFAULT_CELL, photoId: p.id } : c;
        });
      });
    },
    [loadPhotosSequential]
  );

  const selectLayout = (l: Layout) => {
    const cloned = cloneLayout(l);
    setLayout(cloned);
    setSelected([]);
    setCellStates(() => {
      const queue = [...photos];
      return cloned.cells.map(() => {
        const p = queue.shift();
        return p ? { ...DEFAULT_CELL, photoId: p.id } : { ...DEFAULT_CELL };
      });
    });
  };

  const startCellMove = (idx: number, e: React.PointerEvent) => {
    if (!stageRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const stageRect = stageRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startCell = { ...layout.cells[idx] };
    const onMove = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / stageRect.width) * 100;
      const dy = ((ev.clientY - startY) / stageRect.height) * 100;
      const newX = Math.max(0, Math.min(100 - startCell.w, startCell.x + dx));
      const newY = Math.max(0, Math.min(100 - startCell.h, startCell.y + dy));
      setLayout((prev) => ({
        ...prev,
        cells: prev.cells.map((c, i) => (i === idx ? { ...c, x: newX, y: newY } : c)),
      }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    // eslint-disable-next-line react-hooks/immutability -- imperative drag-cursor feedback in a pointer handler
    document.body.style.cursor = 'grabbing';
  };

  const startResize = (idx: number, dir: ResizeDir, e: React.PointerEvent) => {
    if (!stageRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const stageRect = stageRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startCells = layout.cells.map((c) => ({ ...c }));
    const isHorizontal = dir === 'l' || dir === 'r';
    const onMove = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / stageRect.width) * 100;
      const dy = ((ev.clientY - startY) / stageRect.height) * 100;
      const delta = isHorizontal ? dx : dy;
      const newCells = applyResize(startCells, idx, dir, delta);
      setLayout((prev) => ({ ...prev, cells: newCells }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    // eslint-disable-next-line react-hooks/immutability -- imperative resize-cursor feedback in a pointer handler
    document.body.style.cursor = isHorizontal ? 'ew-resize' : 'ns-resize';
  };

  const updateCell = (idx: number, patch: Partial<CellState>) => {
    setCellStates((cs) => cs.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const updateCellFilter = (idx: number, patch: Partial<CellFilter>) => {
    setCellStates((cs) =>
      cs.map((c, i) => (i === idx ? { ...c, filter: { ...c.filter, ...patch } } : c))
    );
  };

  const setCellFilter = (idx: number, filter: CellFilter) => {
    setCellStates((cs) => cs.map((c, i) => (i === idx ? { ...c, filter } : c)));
  };

  const applyCustomGrid = (cols: number, rows: number) => {
    const cells = grid(cols, rows);
    const cloned: Layout = { id: `grid-${cols}x${rows}`, name: `${cols} × ${rows} 格`, cells };
    setLayout(cloned);
    setSelected([]);
    setCellStates(() => {
      const queue = [...photos];
      return cloned.cells.map(() => {
        const p = queue.shift();
        return p ? { ...DEFAULT_CELL, photoId: p.id } : { ...DEFAULT_CELL };
      });
    });
  };

  const addCell = () => {
    setLayout((l) => ({
      ...l,
      cells: [...l.cells, { x: 35, y: 35, w: 30, h: 30 }],
    }));
    setCellStates((cs) => [...cs, { ...DEFAULT_CELL }]);
    setSelected([layout.cells.length]);
  };

  const removeCell = (idx: number) => {
    setLayout((l) => ({ ...l, cells: l.cells.filter((_, i) => i !== idx) }));
    setCellStates((cs) => cs.filter((_, i) => i !== idx));
    setSelected([]);
  };

  const distributeRow = (idx: number) => {
    const me = layout.cells[idx];
    const rowIdxs = layout.cells
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => Math.abs(c.y - me.y) < 0.5 && Math.abs(c.h - me.h) < 0.5)
      .map(({ i }) => i)
      .sort((a, b) => layout.cells[a].x - layout.cells[b].x);
    if (rowIdxs.length < 2) return;
    const minX = Math.min(...rowIdxs.map((i) => layout.cells[i].x));
    const maxX = Math.max(...rowIdxs.map((i) => layout.cells[i].x + layout.cells[i].w));
    const eachW = (maxX - minX) / rowIdxs.length;
    setLayout((l) => {
      const cells = l.cells.slice();
      rowIdxs.forEach((i, k) => {
        cells[i] = { ...cells[i], x: minX + k * eachW, w: eachW };
      });
      return { ...l, cells };
    });
  };

  const distributeCol = (idx: number) => {
    const me = layout.cells[idx];
    const colIdxs = layout.cells
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => Math.abs(c.x - me.x) < 0.5 && Math.abs(c.w - me.w) < 0.5)
      .map(({ i }) => i)
      .sort((a, b) => layout.cells[a].y - layout.cells[b].y);
    if (colIdxs.length < 2) return;
    const minY = Math.min(...colIdxs.map((i) => layout.cells[i].y));
    const maxY = Math.max(...colIdxs.map((i) => layout.cells[i].y + layout.cells[i].h));
    const eachH = (maxY - minY) / colIdxs.length;
    setLayout((l) => {
      const cells = l.cells.slice();
      colIdxs.forEach((i, k) => {
        cells[i] = { ...cells[i], y: minY + k * eachH, h: eachH };
      });
      return { ...l, cells };
    });
  };

  const splitCell = (idx: number, dir: 'h' | 'v') => {
    setLayout((l) => {
      const cells = l.cells.slice();
      const c = cells[idx];
      const a = dir === 'h' ? { ...c, w: c.w / 2 } : { ...c, h: c.h / 2 };
      const b =
        dir === 'h'
          ? { ...c, x: c.x + c.w / 2, w: c.w / 2 }
          : { ...c, y: c.y + c.h / 2, h: c.h / 2 };
      cells[idx] = a;
      cells.splice(idx + 1, 0, b);
      return { ...l, cells };
    });
    setCellStates((cs) => {
      const next = cs.slice();
      next.splice(idx + 1, 0, { ...DEFAULT_CELL });
      return next;
    });
  };

  const clearCell = (idx: number) => {
    setCellStates((cs) => cs.map((c, i) => (i === idx ? { ...DEFAULT_CELL } : c)));
  };

  const dropFilesIntoCell = async (idx: number, files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return;
    const loaded = await loadPhotosSequential(imgs);
    if (!loaded.length) return;
    setPhotos((prev) => [...prev, ...loaded]);
    setCellStates((cs) => {
      const next = cs.slice();
      next[idx] = { ...DEFAULT_CELL, photoId: loaded[0].id };
      let cursor = idx + 1;
      for (let i = 1; i < loaded.length && cursor < next.length; i++) {
        while (cursor < next.length && next[cursor].photoId) cursor++;
        if (cursor < next.length) {
          next[cursor] = { ...DEFAULT_CELL, photoId: loaded[i].id };
          cursor++;
        }
      }
      return next;
    });
    setSelected([idx]);
  };

  const requestPhotoForCell = (idx: number) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = true;
    input.onchange = () => {
      const files = input.files ? Array.from(input.files) : [];
      dropFilesIntoCell(idx, files);
    };
    input.click();
  };

  const photoMap = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);

  // swapCells / startCellSwap 定義在 photoMap 之後，沒有跟其他拖曳起手式
  // （startCellMove / startResize）放在一起，是因為它們要用到 photoMap，
  // 而 React Compiler 的 preserve-manual-memoization 規則不允許往前引用它。
  // 搬回去會直接撞 lint，別再搬。
  const swapCells = (i: number, j: number) => {
    setCellStates((cs) =>
      swapCellsWithRefit(cs, layout.cells, i, j, config.width, config.height, (photoId) =>
        imgRatioOf(photoMap.get(photoId!) ?? null)
      )
    );
    // 選取跟著照片走：使用者剛把內容丟到目標格，注意力也在那裡。
    // over 是拖曳開始時凍結的幾何算出來的索引，拖曳途中 Ctrl+Z 可能讓格子變少，
    // 這裡要靠 liveCellCountRef 讀「現在」的長度重新驗證 j，不能用這個 closure
    // 裡的 cellStates / layout.cells——它們是拖曳開始那次 render 的舊值，驗證不出
    // 陣列已經變短，無效就維持原本選取不動。
    const live = liveCellCountRef.current;
    if (j >= 0 && j < live.cellStates && j < live.layoutCells) {
      setSelected([j]);
    }
  };

  const startCellSwap = (idx: number, e: React.PointerEvent) => {
    const stage = stageRef.current;
    if (!stage) return;
    e.preventDefault();
    e.stopPropagation();
    // 拖曳期間版面不會變，先固定一份幾何供命中測試使用。
    const cells = layout.cells.map((c) => ({ ...c }));
    const pointerId = e.pointerId;
    let over: number | null = null;
    setSwapDrag({ from: idx, over: null });
    // 提交路徑（onUp）跟取消路徑（onCancel）共用同一份收尾，避免兩邊各自
    // 移除監聽器而漏刪、或漏還原游標——狀態要不要變只由呼叫端決定。
    const teardown = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      document.body.style.cursor = '';
      setSwapDrag(null);
      swapJustEndedRef.current = true;
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const rect = stage.getBoundingClientRect();
      const px = ((ev.clientX - rect.left) / rect.width) * 100;
      const py = ((ev.clientY - rect.top) / rect.height) * 100;
      const hit = cellAtPoint(cells, px, py);
      over = hit === idx ? null : hit;
      setSwapDrag({ from: idx, over });
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      teardown();
      if (over != null) swapCells(idx, over);
    };
    // pointer 串流被打斷（alt-tab、系統對話框搶走 capture、觸控手勢接管）時只會
    // 收到 pointercancel、收不到 pointerup——沒有這個監聽器，swapDrag 會卡死，
    // 下一次任意 pointerup 都會誤觸這次沒完成的互換。
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      teardown();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    // eslint-disable-next-line react-hooks/immutability -- imperative drag-cursor feedback in a pointer handler
    document.body.style.cursor = 'grabbing';
  };

  const snapTargets = useMemo(() => {
    const xs = new Set<number>([0, 50, 100]);
    const ys = new Set<number>([0, 50, 100]);
    layout.cells.forEach((c) => {
      xs.add(c.x);
      xs.add(c.x + c.w / 2);
      xs.add(c.x + c.w);
      ys.add(c.y);
      ys.add(c.y + c.h / 2);
      ys.add(c.y + c.h);
    });
    return { xs: Array.from(xs), ys: Array.from(ys) };
  }, [layout]);

  const addText = (style?: TextStyleSpec) => {
    const id = newId();
    const item: TextItem = {
      id,
      text: '雙擊編輯',
      x: 10,
      y: 10,
      fontFamily: FONT_FAMILIES[3].stack,
      fontSize: 64,
      fontWeight: 700,
      italic: false,
      color: '#ffffff',
      align: 'left',
      letterSpacing: 0,
      lineHeight: 1.2,
      rotation: 0,
      opacity: 1,
      strokes: [],
      gradient: null,
      extrude: null,
      shadow: { color: 'rgba(0,0,0,0.5)', x: 0, y: 4, blur: 10 },
      background: null,
      ...style,
    };
    setTexts((ts) => [...ts, item]);
    setSelectedTextId(id);
    setSelected([]);
  };

  /**
   * A preset applies to the selected text, or creates one when nothing is
   * selected — so the thumbnail wall doubles as the "add text" entry point.
   */
  const applyTextPreset = (style: TextStyleSpec) => {
    if (selectedTextId && texts.some((t) => t.id === selectedTextId)) {
      updateText(selectedTextId, { ...style });
    } else {
      addText(style);
    }
  };

  const updateText = (id: string, patch: Partial<TextItem>) => {
    setTexts((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const removeText = (id: string) => {
    setTexts((ts) => ts.filter((t) => t.id !== id));
    if (selectedTextId === id) setSelectedTextId(null);
  };

  const addShape = (kind: ShapeKind) => {
    const id = newId();
    const base = defaultShapeFor(kind);
    const last = lastShapeStyleRef.current;
    const item: ShapeItem = {
      id,
      ...base,
      fill: kind === 'line' || kind === 'arrow' ? null : last.fill,
      stroke: last.stroke,
      strokeWidth: last.strokeWidth,
      radius: kind === 'rect' ? last.radius : base.radius,
    };
    setShapes((ss) => [...ss, item]);
    setSelectedShapeId(id);
    setSelected([]);
    setSelectedTextId(null);
  };

  const updateShape = (id: string, patch: Partial<ShapeItem>) => {
    setShapes((ss) => ss.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    if (patch.fill !== undefined) lastShapeStyleRef.current.fill = patch.fill;
    if (patch.stroke !== undefined) lastShapeStyleRef.current.stroke = patch.stroke;
    if (patch.strokeWidth !== undefined)
      lastShapeStyleRef.current.strokeWidth = patch.strokeWidth;
    if (patch.radius !== undefined) lastShapeStyleRef.current.radius = patch.radius;
    saveShapeStyle(lastShapeStyleRef.current);
  };

  const removeShape = (id: string) => {
    setShapes((ss) => ss.filter((s) => s.id !== id));
    if (selectedShapeId === id) setSelectedShapeId(null);
  };

  const bringShapeToFront = (id: string) => {
    setShapes((ss) => {
      const idx = ss.findIndex((s) => s.id === id);
      if (idx < 0) return ss;
      const next = ss.slice();
      const [item] = next.splice(idx, 1);
      next.push(item);
      return next;
    });
  };

  const sendShapeToBack = (id: string) => {
    setShapes((ss) => {
      const idx = ss.findIndex((s) => s.id === id);
      if (idx < 0) return ss;
      const next = ss.slice();
      const [item] = next.splice(idx, 1);
      next.unshift(item);
      return next;
    });
  };

  const bringTextToFront = (id: string) => {
    setTexts((ts) => {
      const idx = ts.findIndex((t) => t.id === id);
      if (idx < 0) return ts;
      const next = ts.slice();
      const [item] = next.splice(idx, 1);
      next.push(item);
      return next;
    });
  };

  const sendTextToBack = (id: string) => {
    setTexts((ts) => {
      const idx = ts.findIndex((t) => t.id === id);
      if (idx < 0) return ts;
      const next = ts.slice();
      const [item] = next.splice(idx, 1);
      next.unshift(item);
      return next;
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (selectedTextId) {
        e.preventDefault();
        removeText(selectedTextId);
      } else if (selectedShapeId) {
        e.preventDefault();
        removeShape(selectedShapeId);
      } else if (selected.length > 0) {
        e.preventDefault();
        const targets = new Set(selected);
        setCellStates((cs) =>
          cs.map((c, i) => (targets.has(i) ? { ...DEFAULT_CELL } : c))
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTextId, selectedShapeId, selected]);

  const exportPng = async () => {
    if (!stageRef.current) return;
    setExporting(true);
    try {
      const loadCellFullImage = async (idx: number): Promise<CellImage | null> => {
        const cs = cellStates[idx];
        if (!cs?.photoId) return null;
        const photo = photoMap.get(cs.photoId);
        if (!photo) return null;
        const fullSrc = photo.fullSrc ?? photo.src;
        if (fullSrc === photo.src) return null;
        const fullImg = new Image();
        fullImg.src = fullSrc;
        await new Promise<void>((resolve, reject) => {
          fullImg.onload = () => resolve();
          fullImg.onerror = () => reject(new Error('failed to load full image'));
        });
        return { source: fullImg, width: fullImg.naturalWidth, height: fullImg.naturalHeight };
      };
      const dataUrl = await exportStageToPngDataUrl(
        stageRef.current,
        texts,
        shapes,
        config.width,
        config.height,
        loadCellFullImage
      );
      await saveDataUrl(dataUrl, `collage-${Date.now()}.png`, 'save_png');
    } catch (err) {
      console.error(err);
      alert('匯出失敗: ' + (err as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const cellPhotos = useMemo(
    () => cellStates.map((c) => (c.photoId ? photoMap.get(c.photoId) ?? null : null)),
    [cellStates, photoMap]
  );
  const hasAnimated = hasAnimatedCell(cellPhotos);

  const exportGif = async () => {
    if (!stageRef.current) return;
    const ctrl = new AbortController();
    gifAbortRef.current = ctrl;
    setGifBusy(true);
    setExporting(true);
    setExportNote(null);
    try {
      const result = await exportStageToGif({
        stage: stageRef.current,
        texts,
        shapes,
        width: config.width,
        height: config.height,
        cellPhotos,
        limitBytes: gifMaxMB * 1024 * 1024,
        onProgress: setGifProgress,
        signal: ctrl.signal,
      });
      const blob = new Blob([result.data as BlobPart], { type: 'image/gif' });
      const mb = (blob.size / 1024 / 1024).toFixed(1);
      const summary = `${result.width}×${result.height} · ${mb} MB · ${result.frames} 幀 · ${(
        result.totalMs / 1000
      ).toFixed(1)} 秒${result.seamless ? '' : '(接縫處會跳一下)'}`;
      if (import.meta.env.DEV) {
        // 給自動化測試讀:匯出的實際位元組與摘要
        (window as unknown as Record<string, unknown>).__photoCollageLastGif = { blob, ...result, summary };
      }
      const saved = await saveDataUrl(
        await blobToDataUrl(blob),
        `collage-${Date.now()}.gif`,
        'save_gif'
      );
      if (saved) setExportNote(`已匯出 GIF:${summary}`);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setExportNote('已取消 GIF 匯出');
      } else {
        console.error(err);
        alert('GIF 匯出失敗: ' + (err as Error).message);
      }
    } finally {
      gifAbortRef.current = null;
      setGifBusy(false);
      setGifProgress(null);
      setExporting(false);
    }
  };

  // 匯出 GIF 期間攔下所有按鍵(capture 階段,搶在各快捷鍵 handler 前);Esc = 取消
  useEffect(() => {
    if (!gifBusy) return;
    const block = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') gifAbortRef.current?.abort();
    };
    window.addEventListener('keydown', block, { capture: true });
    return () => window.removeEventListener('keydown', block, { capture: true });
  }, [gifBusy]);

  const commitGifLimit = () => {
    const v = Number(gifLimitDraft);
    if (Number.isFinite(v) && v >= 1 && v <= 200) {
      setGifMaxMB(v);
      setGifLimitDraft(String(v));
    } else {
      setGifLimitDraft(String(gifMaxMB));
    }
  };

  const onStageDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if ((e.target as HTMLElement | null)?.closest('.cell')) return;
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (files.length) addPhotosAndFill(files);
  };

  return (
    <div className="app">
      {gifBusy && (
        // 蓋住整個 app:匯出逐幀讀 DOM,期間任何拖曳 / 縮放 / 改版型都會讓幀不一致
        <div className="export-blocker">
          <div className="export-blocker-panel import-progress">
            <span className="import-spinner" />
            {!gifProgress || gifProgress.phase === 'palette'
              ? 'GIF 準備調色盤…'
              : `GIF ${gifProgress.phase === 'sample' ? '估算大小' : '壓縮'} · ${gifProgress.width}×${
                  gifProgress.height
                } · 幀 ${gifProgress.frame} / ${gifProgress.totalFrames}`}
            <button className="btn-link" onClick={() => gifAbortRef.current?.abort()}>
              取消 (Esc)
            </button>
          </div>
        </div>
      )}
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" />
          拼貼相片
          <span className="brand-version">v{__APP_VERSION__}</span>
        </div>
        {importProgress && (
          <div className="import-progress">
            <span className="import-spinner" />
            處理照片 {importProgress.done} / {importProgress.total}
          </div>
        )}
        {exportNote && !gifBusy && (
          <div className="import-progress">
            {exportNote}
            <button className="btn-link" onClick={() => setExportNote(null)} title="關閉">
              ✕
            </button>
          </div>
        )}
        <div className="topbar-spacer" />
        <button
          className="btn btn-icon"
          onClick={undo}
          disabled={!canUndo}
          title="復原 (Ctrl+Z)"
        >
          ↶
        </button>
        <button
          className="btn btn-icon"
          onClick={redo}
          disabled={!canRedo}
          title="重做 (Ctrl+Y)"
        >
          ↷
        </button>
        <div className="zoom-controls">
          <button className="btn btn-icon" onClick={() => zoomBy(1 / 1.2)} title="縮小 (滾輪)">−</button>
          <button className="btn btn-zoom" onClick={() => setZoom(1)} title="重設縮放">
            {Math.round(stageZoom * 100)}%
          </button>
          <button className="btn btn-icon" onClick={() => zoomBy(1.2)} title="放大 (滾輪)">+</button>
        </div>
        <button
          className="btn btn-primary"
          onClick={exportPng}
          disabled={
            exporting ||
            (!cellStates.some((c) => c.photoId) && texts.length === 0 && shapes.length === 0)
          }
        >
          {exporting && !gifBusy ? '匯出中…' : '⤓ 匯出 PNG'}
        </button>
        {hasAnimated && (
          <>
            <label className="gif-limit" title="GIF 超過這個大小會自動縮小解析度(不跳幀)">
              上限
              <input
                type="number"
                min={1}
                max={200}
                step={1}
                value={gifLimitDraft}
                onChange={(e) => setGifLimitDraft(e.target.value)}
                onBlur={commitGifLimit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
              />
              MB
            </label>
            <button className="btn btn-primary" onClick={exportGif} disabled={exporting}>
              {gifBusy ? 'GIF 匯出中…' : '⤓ 匯出 GIF'}
            </button>
          </>
        )}
      </header>

      <div className="main">
        <aside className="sidebar">
          <section className="panel">
            <div className="panel-head">
              <h3>版型</h3>
            </div>
            <LayoutPicker selectedId={layout.id} onSelect={selectLayout} />
            <CustomGridRow onApply={applyCustomGrid} />
            <div className="text-actions">
              <button className="btn" onClick={addCell}>＋ 加格子</button>
              <button
                className="btn btn-danger"
                onClick={() => primary != null && removeCell(primary)}
                disabled={primary == null}
              >
                － 刪選中
              </button>
            </div>
            <div className="text-actions">
              <button
                className="btn"
                onClick={() => primary != null && splitCell(primary, 'h')}
                disabled={primary == null}
                title="把選中格子切左右兩半"
              >
                ↔ 左右切
              </button>
              <button
                className="btn"
                onClick={() => primary != null && splitCell(primary, 'v')}
                disabled={primary == null}
                title="把選中格子切上下兩半"
              >
                ↕ 上下切
              </button>
            </div>
            <div className="text-actions">
              <button
                className="btn"
                onClick={() => primary != null && distributeRow(primary)}
                disabled={primary == null}
                title="把同一橫排的格子設成等寬"
              >
                ⇿ 平均橫排
              </button>
              <button
                className="btn"
                onClick={() => primary != null && distributeCol(primary)}
                disabled={primary == null}
                title="把同一直列的格子設成等高"
              >
                ⇕ 平均直列
              </button>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h3>效果</h3>
              {primary != null && cellStates[primary]?.photoId && (
                <span className="panel-tag">第 {primary + 1} 格</span>
              )}
            </div>
            <FilterPanel
              filter={
                primary != null && cellStates[primary]?.photoId
                  ? cellStates[primary].filter
                  : null
              }
              photo={
                primary != null && cellStates[primary]?.photoId
                  ? photoMap.get(cellStates[primary].photoId!) ?? null
                  : null
              }
              onChange={(patch) => primary != null && updateCellFilter(primary, patch)}
              onReset={() =>
                primary != null && setCellFilter(primary, { ...DEFAULT_FILTER })
              }
              onApplyPreset={(f) => primary != null && setCellFilter(primary, f)}
            />
          </section>

          <section className="panel">
            <div className="panel-head">
              <h3>邊框 / 陰影</h3>
              {primary != null && <span className="panel-tag">第 {primary + 1} 格</span>}
            </div>
            <CellStylePanel
              state={primary != null ? cellStates[primary] ?? null : null}
              onChange={(patch) => primary != null && updateCell(primary, patch)}
            />
          </section>

          <section className="panel">
            <div className="panel-head">
              <h3>文字</h3>
            </div>
            <TextPanel
              items={texts}
              selectedId={selectedTextId}
              onAdd={() => addText()}
              onApplyPreset={applyTextPreset}
              onSelect={(id) => {
                setSelectedTextId(id);
                setSelected([]);
                setSelectedShapeId(null);
              }}
              onChange={updateText}
              onRemove={removeText}
              onBringToFront={bringTextToFront}
              onSendToBack={sendTextToBack}
            />
          </section>

          <section className="panel">
            <div className="panel-head">
              <h3>圖形</h3>
            </div>
            <ShapePanel
              items={shapes}
              selectedId={selectedShapeId}
              onAdd={addShape}
              onSelect={(id) => {
                setSelectedShapeId(id);
                setSelected([]);
                setSelectedTextId(null);
              }}
              onChange={updateShape}
              onRemove={removeShape}
              onBringToFront={bringShapeToFront}
              onSendToBack={sendShapeToBack}
            />
          </section>

          <section className="panel">
            <div className="panel-head">
              <h3>畫布</h3>
              <span className="panel-tag">
                {config.width} × {config.height} px
              </span>
            </div>
            <div className="form-row">
              <label>比例</label>
              <div className="aspect-row">
                {ASPECT_RATIOS.map((r) => {
                  const active = ratioMatches(config.width / config.height, r.w / r.h);
                  return (
                    <button
                      key={r.id}
                      className={`chip ${active ? 'is-active' : ''}`}
                      onClick={() =>
                        setConfig((c) => {
                          const max = Math.max(c.width, c.height);
                          return r.w >= r.h
                            ? { ...c, width: max, height: Math.round((max * r.h) / r.w) }
                            : { ...c, height: max, width: Math.round((max * r.w) / r.h) };
                        })
                      }
                    >
                      {r.id}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="form-row">
              <label>寬</label>
              <SizeInput
                value={config.width}
                min={64}
                max={8000}
                onCommit={(v) => setConfig((c) => ({ ...c, width: v }))}
              />
              <span className="form-val">px</span>
            </div>
            <div className="form-row">
              <label>高</label>
              <SizeInput
                value={config.height}
                min={64}
                max={8000}
                onCommit={(v) => setConfig((c) => ({ ...c, height: v }))}
              />
              <span className="form-val">px</span>
            </div>
            <div className="form-row">
              <label>對調</label>
              <button
                className="btn"
                onClick={() =>
                  setConfig((c) => ({ ...c, width: c.height, height: c.width }))
                }
                style={{ gridColumn: '2 / -1' }}
              >
                ⇆ 寬高互換
              </button>
            </div>
            <div className="form-row">
              <label>重設</label>
              <button
                className="btn"
                onClick={() => setConfig({ ...DEFAULT_CANVAS_CONFIG })}
                style={{ gridColumn: '2 / -1' }}
              >
                ↺ 回到預設畫布
              </button>
            </div>
            <div className="form-row">
              <label>顯示</label>
              <label className="checkbox-row" style={{ gridColumn: '2 / -1' }}>
                <input
                  type="checkbox"
                  checked={useOriginalAlways}
                  onChange={(e) => setUseOriginalAlways(e.target.checked)}
                />
                <span>全部顯示原圖(吃 RAM)</span>
              </label>
            </div>
            <div className="form-row">
              <label>間距</label>
              <input
                type="range"
                min={0}
                max={40}
                value={config.gap}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, gap: parseInt(e.target.value) }))
                }
              />
              <span className="form-val">{config.gap}px</span>
            </div>
            <div className="form-row">
              <label>圓角</label>
              <input
                type="range"
                min={0}
                max={40}
                value={config.radius}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, radius: parseInt(e.target.value) }))
                }
              />
              <span className="form-val">{config.radius}px</span>
            </div>
            <div className="form-row">
              <label>背景</label>
              <input
                type="color"
                value={config.bg}
                onChange={(e) => setConfig((c) => ({ ...c, bg: e.target.value }))}
              />
              <div className="bg-presets">
                {['#ffffff', '#0f0f10', '#f4f1ea', '#ffd9e6', '#cfe9ff'].map((c) => (
                  <button
                    key={c}
                    className="bg-swatch"
                    style={{ background: c }}
                    onClick={() => setConfig((cfg) => ({ ...cfg, bg: c }))}
                  />
                ))}
              </div>
            </div>
          </section>

          <p className="hint">
            提示 · 點選格子,拖曳平移、滾輪縮放。空格按 + 加入照片。
            拖曳格子邊緣可調整版面比例。Ctrl+點選可多選格子,Delete 一次清空照片。
            滾輪縮放整個 stage;Space+拖曳或中鍵拖曳平移。
          </p>
        </aside>

        <main
          ref={stageAreaRef}
          className="stage-area"
          onDragOver={(e) => e.preventDefault()}
          onDrop={onStageDrop}
          onClick={(e) => {
            // pointerdown 的 preventDefault 擋不掉相容性 click；放開 ⇄ 在灰邊
            // 時這裡會收到一次 target === currentTarget 的 click，得吃掉它，
            // 否則使用者瞄準格子沒中，來源格反而被取消選取。
            if (swapJustEndedRef.current) {
              swapJustEndedRef.current = false;
              return;
            }
            if (e.target === e.currentTarget) {
              setSelected([]);
              setSelectedTextId(null);
              setSelectedShapeId(null);
            }
          }}
        >
          {photos.length === 0 && texts.length === 0 && shapes.length === 0 ? (
            <Dropzone onFiles={addPhotosAndFill} />
          ) : (
            <div
              className="stage-wrap"
              style={
                {
                  aspectRatio: `${config.width} / ${config.height}`,
                  '--aspect-w': config.width,
                  '--aspect-h': config.height,
                  '--zoom': stageZoom,
                } as React.CSSProperties
              }
            >
              <div
                ref={stageRef}
                className="stage"
                style={{ background: config.bg, padding: config.gap / 2 }}
              >
                {layout.cells.map((cell, i) => {
                  const cs = cellStates[i] ?? { ...DEFAULT_CELL };
                  const photo = cs.photoId ? photoMap.get(cs.photoId) ?? null : null;
                  return (
                    <PhotoCell
                      key={`${layout.id}-${i}`}
                      cell={cell}
                      state={cs}
                      photo={photo}
                      selected={selected.includes(i)}
                      radius={config.radius}
                      gap={config.gap}
                      onSelect={(additive) => {
                        setSelected((prev) =>
                          additive
                            ? prev.includes(i)
                              ? prev.filter((j) => j !== i)
                              : [...prev, i]
                            : [i]
                        );
                        setSelectedTextId(null);
                        setSelectedShapeId(null);
                      }}
                      onChange={(patch) => updateCell(i, patch)}
                      onClear={() => clearCell(i)}
                      onAddPhoto={() => requestPhotoForCell(i)}
                      onResizeStart={(dir, e) => startResize(i, dir, e)}
                      onMoveStart={(e) => startCellMove(i, e)}
                      onSwapStart={(e) => startCellSwap(i, e)}
                      onDropFiles={(files) => dropFilesIntoCell(i, files)}
                      canvasW={config.width}
                      canvasH={config.height}
                      useFullSrc={useOriginalAlways || primary === i}
                      swapSource={swapDrag?.from === i}
                      swapTarget={swapDrag?.over === i}
                    />
                  );
                })}
                {shapes.map((s) => (
                  <ShapeLayer
                    key={s.id}
                    item={s}
                    selected={selectedShapeId === s.id}
                    stageRef={stageRef}
                    onSelect={() => {
                      setSelectedShapeId(s.id);
                      setSelected([]);
                      setSelectedTextId(null);
                    }}
                    onChange={(patch) => updateShape(s.id, patch)}
                  />
                ))}
                {texts.map((t) => (
                  <TextLayer
                    key={t.id}
                    item={t}
                    selected={selectedTextId === t.id}
                    stageRef={stageRef}
                    snapTargets={snapTargets}
                    onSelect={() => {
                      setSelectedTextId(t.id);
                      setSelected([]);
                      setSelectedShapeId(null);
                    }}
                    onChange={(patch) => updateText(t.id, patch)}
                    onSnapChange={setSnapGuides}
                  />
                ))}
                {snapGuides.x !== null && (
                  <div className="snap-guide snap-guide-v" style={{ left: `${snapGuides.x}%` }} />
                )}
                {snapGuides.y !== null && (
                  <div className="snap-guide snap-guide-h" style={{ top: `${snapGuides.y}%` }} />
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
