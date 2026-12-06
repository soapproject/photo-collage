/**
 * 動圖合成時間軸:把多個不同幀率 / 循環長度的動圖排到同一條時間軸上。
 * 規格見 docs/superpowers/specs/2026-12-06-gif-export-design.md。
 *
 * 全部以 10ms(GIF 的 1/100 秒精度)為單位運算,避免浮點誤差。
 */

/** LCM 超過這個長度就改用最長循環(短的在接縫會跳一下) */
export const MAX_LCM_MS = 15_000;
/** 兩個換幀點比這更近就合併(瀏覽器把 <20ms 的 GIF delay 當 100ms 播) */
export const MIN_DELAY_MS = 20;

/** Chromium 規則:≤10ms 的幀時長以 100ms 顯示;再取整到 10ms(最少 10ms) */
export function normalizeFrameDuration(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 10) return 100;
  return Math.max(10, Math.round(ms / 10) * 10);
}

export type AnimSource = {
  /** 每幀時長(ms,原始值;內部會正規化) */
  frameDurations: number[];
};

export type OutputFrame = {
  /** 此幀開始時間(ms) */
  t: number;
  /** 此幀停留時間(ms,10 的倍數) */
  delay: number;
  /** 每個來源此刻該顯示的幀 index,順序同輸入 */
  frameIndex: number[];
};

export type Timeline = {
  totalMs: number;
  /** true = 用了 LCM,每個來源都整圈收尾 */
  seamless: boolean;
  frames: OutputFrame[];
};

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const lcm = (a: number, b: number): number => (a / gcd(a, b)) * b;

export function loopLength(src: AnimSource): number {
  return src.frameDurations.reduce((s, d) => s + normalizeFrameDuration(d), 0);
}

/** 來源在時間 t(ms)該顯示第幾幀 */
export function frameAt(src: AnimSource, t: number): number {
  const durs = src.frameDurations.map(normalizeFrameDuration);
  const loop = durs.reduce((s, d) => s + d, 0);
  let local = ((t % loop) + loop) % loop;
  for (let i = 0; i < durs.length; i++) {
    if (local < durs[i]) return i;
    local -= durs[i];
  }
  return durs.length - 1;
}

export function buildTimeline(sources: AnimSource[]): Timeline {
  const animated = sources.filter((s) => s.frameDurations.length > 0);
  if (animated.length === 0) {
    return { totalMs: 0, seamless: true, frames: [] };
  }
  const loops = sources.map((s) => (s.frameDurations.length > 0 ? loopLength(s) : 0));
  const positive = loops.filter((l) => l > 0);
  // 以 10ms 為單位算 LCM,避免數字膨脹
  let lcmUnits = 1;
  let overflow = false;
  for (const l of positive) {
    lcmUnits = lcm(lcmUnits, l / 10);
    if (lcmUnits * 10 > MAX_LCM_MS) {
      overflow = true;
      break;
    }
  }
  const seamless = !overflow;
  const totalMs = seamless ? lcmUnits * 10 : Math.max(...positive);

  // 收集所有換幀時間點
  const events = new Set<number>([0]);
  sources.forEach((s) => {
    if (s.frameDurations.length === 0) return;
    const durs = s.frameDurations.map(normalizeFrameDuration);
    let t = 0;
    while (t < totalMs) {
      for (const d of durs) {
        if (t >= totalMs) break;
        events.add(t);
        t += d;
      }
    }
  });
  const sorted = [...events].sort((a, b) => a - b);

  // 合併太近的點:一組內時間取最早、畫面取組內最後一刻的狀態
  // (若取最早一刻的狀態,被併掉的換幀會延到下一個事件才出現,誤差可達一整幀)
  const groups: { t: number; sampleAt: number }[] = [];
  for (const t of sorted) {
    const last = groups[groups.length - 1];
    if (!last || t - last.t >= MIN_DELAY_MS) groups.push({ t, sampleAt: t });
    else last.sampleAt = t;
  }
  // 最後一組若離總長太近,併回前一組(總長處即下一圈的 0,狀態已由第一幀呈現)
  while (groups.length > 1 && totalMs - groups[groups.length - 1].t < MIN_DELAY_MS) {
    groups.pop();
  }

  const frames: OutputFrame[] = groups.map((g, i) => {
    const next = i + 1 < groups.length ? groups[i + 1].t : totalMs;
    return {
      t: g.t,
      delay: next - g.t,
      frameIndex: sources.map((s) => (s.frameDurations.length > 0 ? frameAt(s, g.sampleAt) : 0)),
    };
  });
  return { totalMs, seamless, frames };
}

/** 檔案大小控制:依「大小 ∝ 面積」估下一輪縮放 */
export function nextScale(scale: number, actualBytes: number, limitBytes: number): number {
  return scale * Math.sqrt(limitBytes / actualBytes) * 0.92;
}
