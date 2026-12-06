import { describe, expect, it } from 'vitest';
import { orderedDither } from './gifDither';

const solid = (w: number, h: number, v: number) => new Uint8ClampedArray(w * h * 4).fill(v);

describe('orderedDither', () => {
  it('同一位置永遠同樣的抖動(動圖裡靜態區不閃)', () => {
    const a = solid(8, 8, 128);
    const b = solid(8, 8, 128);
    orderedDither(a, 8, 8);
    orderedDither(b, 8, 8);
    expect(a).toEqual(b);
  });

  it('4×4 週期,平均值大致不變', () => {
    const w = 8;
    const px = solid(w, w, 128);
    orderedDither(px, w, w);
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += px[i];
    expect(sum / (w * w)).toBeCloseTo(128, 0);
    // (x, y) 與 (x+4, y+4) 相同
    const at = (x: number, y: number) => px[(y * w + x) * 4];
    expect(at(1, 2)).toBe(at(5, 6));
  });

  it('不動 alpha', () => {
    const px = solid(4, 4, 200);
    orderedDither(px, 4, 4);
    for (let i = 3; i < px.length; i += 4) expect(px[i]).toBe(200);
  });
});
