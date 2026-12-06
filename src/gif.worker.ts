/// <reference lib="webworker" />
/**
 * GIF 編碼 worker。
 *
 * - 調色盤是**全域**的(由主執行緒抽樣整條時間軸後請 worker 算一次):每幀各算一次的話,
 *   靜態區域會因為調色盤變動而閃爍。
 * - 量化前做 Bayer 4×4 有序抖色:抖點固定在像素位置上,不會隨幀跳動,又能壓下 256 色的色帶。
 * - 每幀回報目前位元組數,讓主執行緒在超過上限時提早中止這一輪。
 */
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import type { Palette } from 'gifenc';
import { orderedDither } from './gifDither';

export type GifWorkerIn =
  | { type: 'palette'; rgba: ArrayBuffer }
  | { type: 'start'; palette: Palette }
  | { type: 'frame'; rgba: ArrayBuffer; width: number; height: number; delay: number }
  | { type: 'finish' };

export type GifWorkerOut =
  | { type: 'palette'; palette: Palette }
  | { type: 'ack'; bytes: number }
  | { type: 'done'; data: ArrayBuffer };

let enc: ReturnType<typeof GIFEncoder> | null = null;
let palette: Palette | null = null;
let first = true;

const post = (msg: GifWorkerOut, transfer: Transferable[] = []) => self.postMessage(msg, transfer);

self.onmessage = (e: MessageEvent<GifWorkerIn>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'palette': {
      post({ type: 'palette', palette: quantize(new Uint8ClampedArray(msg.rgba), 256, { format: 'rgb565' }) });
      return;
    }
    case 'start': {
      enc = GIFEncoder();
      palette = msg.palette;
      first = true;
      return;
    }
    case 'frame': {
      if (!enc || !palette) throw new Error('gif worker: not started');
      const rgba = new Uint8ClampedArray(msg.rgba);
      orderedDither(rgba, msg.width, msg.height);
      const index = applyPalette(rgba, palette, 'rgb565');
      // 只有第一幀帶調色盤 → 寫成 global color table,後續幀共用
      enc.writeFrame(index, msg.width, msg.height, { palette: first ? palette : undefined, delay: msg.delay });
      first = false;
      post({ type: 'ack', bytes: enc.bytesView().length });
      return;
    }
    case 'finish': {
      if (!enc) throw new Error('gif worker: not started');
      enc.finish();
      const data = enc.bytesView().slice().buffer; // 複製成獨立 buffer 才能 transfer
      enc = null;
      post({ type: 'done', data }, [data]);
      return;
    }
  }
};
