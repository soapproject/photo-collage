/**
 * GIF 匯出流程:時間軸 → 逐幀合成 → worker 編碼 → 超過上限就縮解析度重壓。
 * 規格見 docs/superpowers/specs/2026-12-06-gif-export-design.md。
 */
import { FrameReader } from './animation';
import type { CellImage } from './exportCanvas';
import { renderStageToCanvas } from './exportCanvas';
import type { GifWorkerIn, GifWorkerOut } from './gif.worker';
import type { Palette } from 'gifenc';
import { buildTimeline, nextScale } from './gifTimeline';
import type { Photo, ShapeItem, TextItem } from './types';

/** 第一輪長邊上限:再大的 GIF 不實用又極慢 */
export const GIF_MAX_LONG_SIDE = 1920;
/** 縮到長邊小於這個還超標就放棄 */
export const GIF_MIN_LONG_SIDE = 200;
const MAX_ROUNDS = 6;
/** 抽樣試壓的幀數與最多輪數 */
const SAMPLE_FRAMES = 8;
const MAX_SAMPLE_ROUNDS = 4;
/** 全域調色盤:抽幾幀、用多大的縮圖來算 */
const PALETTE_FRAMES = 16;
const PALETTE_LONG_SIDE = 320;

export type GifProgress = {
  /** palette = 算調色盤;sample = 抽樣估算大小;encode = 正式壓 */
  phase: 'palette' | 'sample' | 'encode';
  round: number; frame: number; totalFrames: number; width: number; height: number };

export type GifResult = {
  data: Uint8Array;
  width: number;
  height: number;
  frames: number;
  totalMs: number;
  seamless: boolean;
};

export class GifTooLargeError extends Error {}

type Args = {
  stage: HTMLElement;
  texts: TextItem[];
  shapes: ShapeItem[];
  width: number;
  height: number;
  /** cellIdx → 該格的照片(沒有就 null) */
  cellPhotos: (Photo | null)[];
  limitBytes: number;
  onProgress?: (p: GifProgress) => void;
  signal?: AbortSignal;
};

/** 包一層 worker,一次只有一幀在途 */
class GifWorker {
  private worker = new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' });
  private pending: { resolve: (m: GifWorkerOut) => void; reject: (e: unknown) => void } | null = null;
  private terminated = false;

  constructor() {
    this.worker.onmessage = (e: MessageEvent<GifWorkerOut>) => {
      const p = this.pending;
      this.pending = null;
      p?.resolve(e.data);
    };
    this.worker.onerror = (e) => {
      const p = this.pending;
      this.pending = null;
      p?.reject(new Error('GIF 編碼失敗: ' + e.message));
    };
  }

  private request(msg: GifWorkerIn, transfer: Transferable[] = []): Promise<GifWorkerOut> {
    return new Promise((resolve, reject) => {
      // 已終止的 worker 不會回覆;不擋的話 await 會永遠卡住(取消剛好落在主執行緒合成時)
      if (this.terminated) {
        reject(new DOMException('已取消', 'AbortError'));
        return;
      }
      this.pending = { resolve, reject };
      this.worker.postMessage(msg, transfer);
    });
  }

  async palette(rgba: Uint8ClampedArray): Promise<Palette> {
    const buf = rgba.buffer as ArrayBuffer;
    const out = await this.request({ type: 'palette', rgba: buf }, [buf]);
    if (out.type !== 'palette') throw new Error('gif worker: unexpected reply');
    return out.palette;
  }

  start(palette: Palette) {
    if (this.terminated) throw new DOMException('已取消', 'AbortError');
    this.worker.postMessage({ type: 'start', palette } satisfies GifWorkerIn);
  }

  async frame(img: ImageData, delay: number): Promise<number> {
    const rgba = img.data.buffer as ArrayBuffer;
    const out = await this.request(
      { type: 'frame', rgba, width: img.width, height: img.height, delay },
      [rgba]
    );
    if (out.type !== 'ack') throw new Error('gif worker: unexpected reply');
    return out.bytes;
  }

  async finish(): Promise<Uint8Array> {
    const out = await this.request({ type: 'finish' });
    if (out.type !== 'done') throw new Error('gif worker: unexpected reply');
    return new Uint8Array(out.data);
  }

  terminate() {
    this.terminated = true;
    this.worker.terminate();
    this.pending?.reject(new DOMException('已取消', 'AbortError'));
    this.pending = null;
  }
}

export function hasAnimatedCell(cellPhotos: (Photo | null)[]): boolean {
  return cellPhotos.some((p) => !!p?.animation);
}

export async function exportStageToGif(args: Args): Promise<GifResult> {
  const { stage, texts, shapes, width, height, cellPhotos, limitBytes, onProgress, signal } = args;
  const throwIfAborted = () => {
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
  };

  // 每張動圖(依 photo id 去重)一條來源
  const animPhotos: Photo[] = [];
  for (const p of cellPhotos) {
    if (p?.animation && !animPhotos.some((a) => a.id === p.id)) animPhotos.push(p);
  }
  if (animPhotos.length === 0) throw new Error('畫布上沒有動圖');
  const timeline = buildTimeline(animPhotos.map((p) => p.animation!));

  const readers = new Map<string, FrameReader>();
  const stills = new Map<string, CellImage>();
  // 目前這一輪的 worker;放在物件裡,讓取消回呼與 finally 都拿得到(也避開 TS 的閉包窄化)
  const active: { worker: GifWorker | null } = { worker: null };
  const onAbort = () => active.worker?.terminate();
  signal?.addEventListener('abort', onAbort);
  try {
    for (const p of animPhotos) readers.set(p.id, await FrameReader.open(p.fullSrc ?? p.src));
    // 靜態格用原圖(與 PNG 匯出相同)
    for (const p of cellPhotos) {
      if (!p || p.animation || stills.has(p.id)) continue;
      const img = new Image();
      img.src = p.fullSrc ?? p.src;
      await img.decode();
      stills.set(p.id, { source: img, width: img.naturalWidth, height: img.naturalHeight });
    }

    const renderFrame = async (frameNo: number, w: number, h: number): Promise<ImageData> => {
      const f = timeline.frames[frameNo];
      const canvas = await renderStageToCanvas(stage, texts, shapes, w, h, async (cellIdx) => {
        const p = cellPhotos[cellIdx];
        if (!p) return null;
        const reader = readers.get(p.id);
        if (reader) {
          const k = animPhotos.findIndex((a) => a.id === p.id);
          const vf = await reader.frame(f.frameIndex[k]);
          return { source: vf, width: vf.displayWidth, height: vf.displayHeight };
        }
        return stills.get(p.id) ?? null;
      });
      return canvas.getContext('2d')!.getImageData(0, 0, w, h);
    };

    /**
     * 壓一組幀。stopOverBytes 有給時,一超過就中止並依比例推估「整條時間軸」的大小。
     * 回傳 data = 完整檔(只有 frameNos 是整條時間軸且沒中止時才有意義)。
     */
    const encode = async (
      frameNos: number[],
      w: number,
      h: number,
      round: number,
      phase: GifProgress['phase'],
      stopOverBytes?: number
    ): Promise<{ data: Uint8Array | null; estimate: number }> => {
      const worker = new GifWorker();
      active.worker = worker;
      worker.start(palette);
      try {
        let bytes = 0;
        for (let i = 0; i < frameNos.length; i++) {
          throwIfAborted();
          onProgress?.({ phase, round, frame: i + 1, totalFrames: frameNos.length, width: w, height: h });
          const img = await renderFrame(frameNos[i], w, h);
          throwIfAborted();
          bytes = await worker.frame(img, timeline.frames[frameNos[i]].delay);
          if (stopOverBytes != null && bytes > stopOverBytes && i + 1 < frameNos.length) {
            return { data: null, estimate: (bytes * timeline.frames.length) / (i + 1) };
          }
        }
        const data = await worker.finish();
        return { data, estimate: (data.length * timeline.frames.length) / frameNos.length };
      } finally {
        worker.terminate();
        active.worker = null;
      }
    };

    // 全域調色盤:從整條時間軸均勻抽幀(縮圖)一起量化,所有幀共用
    const total = timeline.frames.length;
    const palette = await (async () => {
      const ps = Math.min(1, PALETTE_LONG_SIDE / Math.max(width, height));
      const pw = Math.max(1, Math.round(width * ps));
      const ph = Math.max(1, Math.round(height * ps));
      const n = Math.min(PALETTE_FRAMES, total);
      const all = new Uint8ClampedArray(pw * ph * 4 * n);
      for (let i = 0; i < n; i++) {
        throwIfAborted();
        const img = await renderFrame(Math.floor(((i + 0.5) * total) / n), pw, ph);
        throwIfAborted();
        all.set(img.data, i * pw * ph * 4);
      }
      throwIfAborted();
      const worker = new GifWorker();
      active.worker = worker;
      try {
        onProgress?.({ phase: 'palette', round: 0, frame: n, totalFrames: n, width: pw, height: ph });
        return await worker.palette(all);
      } finally {
        worker.terminate();
        active.worker = null;
      }
    })();

    function scale0() {
      return Math.min(1, GIF_MAX_LONG_SIDE / Math.max(width, height));
    }
    const dims = (s: number) => ({
      w: Math.max(1, Math.round(width * s)),
      h: Math.max(1, Math.round(height * s)),
    });
    // 最小縮放:長邊剛好 GIF_MIN_LONG_SIDE。估算跳到更小時先夾在這裡試一次,真的還超標才放棄
    const minScale = Math.min(scale0(), GIF_MIN_LONG_SIDE / Math.max(width, height));
    /** 下一個縮放;已經在最小值還超標 → null(放棄) */
    const shrink = (s: number, estimate: number): number | null => {
      if (s <= minScale + 1e-9) return null;
      return Math.max(minScale, nextScale(s, estimate, limitBytes));
    };

    let scale: number | null = scale0();
    let round = 0;

    // 1) 抽樣試壓:均勻取幾幀估總大小,先把縮放調到位,避免整輪壓完才發現超標
    if (total > SAMPLE_FRAMES * 2) {
      const sample = Array.from({ length: SAMPLE_FRAMES }, (_, i) =>
        Math.floor(((i + 0.5) * total) / SAMPLE_FRAMES)
      );
      for (let k = 0; k < MAX_SAMPLE_ROUNDS && scale != null; k++) {
        const { w, h } = dims(scale);
        const { estimate } = await encode(sample, w, h, ++round, 'sample');
        if (estimate <= limitBytes) break;
        scale = shrink(scale, estimate);
      }
    }

    // 2) 正式壓整條時間軸;估錯而超標就再縮一次重壓
    for (let k = 0; k < MAX_ROUNDS && scale != null; k++) {
      const { w, h } = dims(scale);
      const all = Array.from({ length: total }, (_, i) => i);
      const { data, estimate } = await encode(all, w, h, ++round, 'encode', limitBytes);
      if (data && data.length <= limitBytes) {
        return {
          data,
          width: w,
          height: h,
          frames: total,
          totalMs: timeline.totalMs,
          seamless: timeline.seamless,
        };
      }
      scale = shrink(scale, estimate);
    }
    throw new GifTooLargeError('內容太長或太花,縮小解析度後仍超過上限。請提高上限,或減少動圖。');
  } finally {
    signal?.removeEventListener('abort', onAbort);
    active.worker?.terminate();
    for (const r of readers.values()) r.close();
  }
}
