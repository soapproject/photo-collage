/** Bayer 4×4 有序抖色(就地修改 RGBA)。抖點只跟像素座標有關,動圖裡靜態區域不會閃。 */

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** 抖動幅度(每通道 ±SPREAD/2):約等於 256 色調色盤在 RGB 空間的格距 */
export const DITHER_SPREAD = 28;

export function orderedDither(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  spread = DITHER_SPREAD
): void {
  const offsets = BAYER4.map((v) => ((v + 0.5) / 16 - 0.5) * spread);
  for (let y = 0; y < height; y++) {
    const row = (y & 3) * 4;
    let i = y * width * 4;
    for (let x = 0; x < width; x++, i += 4) {
      const o = offsets[row + (x & 3)];
      // Uint8ClampedArray 自動夾在 0–255
      rgba[i] += o;
      rgba[i + 1] += o;
      rgba[i + 2] += o;
    }
  }
}
