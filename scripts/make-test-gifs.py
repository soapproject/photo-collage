"""產生 GIF 匯出自測素材(不同幀率 / 循環長度,每幀畫面一色 + 大號幀編號,方便自動檢查)。

用法: python scripts/make-test-gifs.py <輸出資料夾>
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)

def font(size):
    for name in ("arialbd.ttf", "arial.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()

def make(name, size, colors, ms):
    frames = render(size, colors)
    frames[0].save(out / name, save_all=True, append_images=frames[1:], duration=ms, loop=0, disposal=1)

def render(size, colors):
    frames = []
    for i, c in enumerate(colors):
        im = Image.new("RGB", size, c)
        d = ImageDraw.Draw(im)
        d.text((size[0] // 2, size[1] // 2), str(i), fill="white", font=font(size[1] // 2), anchor="mm")
        frames.append(im)
    return frames

# A: 3 幀 × 100ms = 300ms;B: 4 幀 × 150ms = 600ms → 合成 LCM 600ms
make("a_3f_100ms.gif", (300, 300), [(220, 40, 40), (40, 180, 40), (40, 60, 220)], 100)
make("b_4f_150ms.gif", (300, 300), [(240, 200, 0), (200, 0, 200), (0, 200, 200), (120, 120, 120)], 150)
# C: 大張(>800px,原本會被縮成 JPEG 縮圖而不動),6 幀 × 60ms = 360ms → 與 A、B 合成 LCM 1800ms
make("c_big_6f_60ms.gif", (1000, 800), [(255, 128, 0), (0, 128, 255), (128, 255, 0), (255, 0, 128), (60, 60, 60), (200, 200, 200)], 60)
# 動態 WebP(5 幀 × 200ms = 1000ms)與 APNG(2 幀 × 250ms = 500ms):確認非 GIF 動圖也走同一條路
wf = render((300, 300), [(250, 80, 80), (80, 250, 80), (80, 80, 250), (250, 250, 80), (80, 250, 250)])
wf[0].save(out / "d_anim_5f_200ms.webp", save_all=True, append_images=wf[1:], duration=200, loop=0, lossless=True)
pf = render((300, 300), [(30, 30, 30), (230, 230, 230)])
pf[0].save(out / "e_apng_2f_250ms.png", save_all=True, append_images=pf[1:], duration=250, loop=0)

# 靜態照片:平滑漸層(檢驗 256 色量化色帶)
w, h = 1200, 900
g = Image.new("RGB", (w, h))
px = g.load()
for y in range(h):
    for x in range(w):
        px[x, y] = (int(255 * x / w), int(255 * y / h), 160)
g.save(out / "still_gradient.png")
print("ok", sorted(p.name for p in out.iterdir()))
