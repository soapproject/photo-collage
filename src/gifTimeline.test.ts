import { describe, expect, it } from 'vitest';
import {
  buildTimeline,
  frameAt,
  MAX_LCM_MS,
  nextScale,
  normalizeFrameDuration,
} from './gifTimeline';

describe('normalizeFrameDuration', () => {
  it('≤10ms 以 100ms 播(Chromium 規則)', () => {
    expect(normalizeFrameDuration(0)).toBe(100);
    expect(normalizeFrameDuration(10)).toBe(100);
    expect(normalizeFrameDuration(NaN)).toBe(100);
  });
  it('取整到 10ms', () => {
    expect(normalizeFrameDuration(33)).toBe(30);
    expect(normalizeFrameDuration(67)).toBe(70);
    expect(normalizeFrameDuration(20)).toBe(20);
  });
});

describe('frameAt', () => {
  const src = { frameDurations: [100, 200, 100] }; // 循環 400
  it('找出對應幀並循環', () => {
    expect(frameAt(src, 0)).toBe(0);
    expect(frameAt(src, 99)).toBe(0);
    expect(frameAt(src, 100)).toBe(1);
    expect(frameAt(src, 299)).toBe(1);
    expect(frameAt(src, 300)).toBe(2);
    expect(frameAt(src, 400)).toBe(0);
    expect(frameAt(src, 500)).toBe(1);
  });
});

describe('buildTimeline', () => {
  it('沒有動圖 → 空時間軸', () => {
    expect(buildTimeline([{ frameDurations: [] }]).frames).toEqual([]);
  });

  it('單一動圖 → 原樣輸出', () => {
    const tl = buildTimeline([{ frameDurations: [100, 100, 100] }]);
    expect(tl.totalMs).toBe(300);
    expect(tl.seamless).toBe(true);
    expect(tl.frames.map((f) => f.delay)).toEqual([100, 100, 100]);
    expect(tl.frames.map((f) => f.frameIndex[0])).toEqual([0, 1, 2]);
  });

  it('不同節奏 → LCM 總長,各自節奏不變', () => {
    // A: 3×100 = 300ms,B: 4×150 = 600ms,靜態 C
    const tl = buildTimeline([
      { frameDurations: [100, 100, 100] },
      { frameDurations: [150, 150, 150, 150] },
      { frameDurations: [] },
    ]);
    expect(tl.totalMs).toBe(600);
    expect(tl.seamless).toBe(true);
    expect(tl.frames.map((f) => f.t)).toEqual([0, 100, 150, 200, 300, 400, 450, 500]);
    expect(tl.frames.reduce((s, f) => s + f.delay, 0)).toBe(600);
    // A 在每個時間點的幀
    expect(tl.frames.map((f) => f.frameIndex[0])).toEqual([0, 1, 1, 2, 0, 1, 1, 2]);
    expect(tl.frames.map((f) => f.frameIndex[1])).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(tl.frames.every((f) => f.frameIndex[2] === 0)).toBe(true);
  });

  it('每個來源在 LCM 總長內播的時間與原檔一致', () => {
    const a = { frameDurations: [60, 60, 60, 60, 60, 60] }; // 360
    const b = { frameDurations: [100, 100, 100] }; // 300
    const tl = buildTimeline([a, b]);
    expect(tl.totalMs).toBe(1800); // lcm(360,300)
    // 換幀點最近相距 20ms,不會被合併 → 任一時間 t 都與來源完全一致
    for (const f of tl.frames) {
      for (let dt = 0; dt < f.delay; dt += 10) {
        expect(f.frameIndex[0]).toBe(frameAt(a, f.t + dt));
        expect(f.frameIndex[1]).toBe(frameAt(b, f.t + dt));
      }
    }
  });

  it('有合併時,任一來源的換幀誤差 < 20ms', () => {
    const a = { frameDurations: [70, 70, 70, 70, 70, 70, 70] }; // 490
    const b = { frameDurations: [100, 100, 100] }; // 300
    const tl = buildTimeline([a, b]);
    expect(tl.totalMs).toBe(14_700); // lcm(490,300)
    for (const f of tl.frames) {
      for (let dt = 0; dt < f.delay; dt += 10) {
        const t = f.t + dt;
        // 輸出顯示的幀,必須是來源在 [t-10, t+10] 內某一刻的幀
        for (const [i, src] of [a, b].entries()) {
          const near = [-10, 0, 10].map((o) => frameAt(src, t + o));
          expect(near).toContain(f.frameIndex[i]);
        }
      }
    }
  });

  it('LCM 太長 → 改用最長循環', () => {
    const tl = buildTimeline([
      { frameDurations: [1000, 1010] }, // 2010
      { frameDurations: [1030, 1000] }, // 2030
    ]);
    expect(tl.seamless).toBe(false);
    expect(tl.totalMs).toBe(2030);
    expect(tl.totalMs).toBeLessThanOrEqual(MAX_LCM_MS);
  });

  it('太近的換幀點會合併,所有 delay ≥ 20ms', () => {
    const tl = buildTimeline([
      { frameDurations: [100, 100] },
      { frameDurations: [110, 90] },
    ]);
    expect(tl.frames.every((f) => f.delay >= 20)).toBe(true);
    expect(tl.frames.reduce((s, f) => s + f.delay, 0)).toBe(tl.totalMs);
  });
});

describe('nextScale', () => {
  it('超標時縮小,且依面積估算', () => {
    const s = nextScale(1, 40, 10);
    expect(s).toBeCloseTo(0.46, 2);
  });
});
