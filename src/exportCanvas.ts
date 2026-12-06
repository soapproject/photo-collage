import type { ShapeItem, TextItem, TextShadow } from './types';
import { gradientEndpoints, sortedStops, textPaintLayers } from './textStyle';
import type { TextFillSpec } from './textStyle';

function parseTransform(str: string): { rotate: number; flipH: boolean; flipV: boolean } {
  let rotate = 0;
  let flipH = false;
  let flipV = false;
  if (!str) return { rotate, flipH, flipV };
  const rotMatch = str.match(/rotate\(([-\d.]+)deg\)/);
  if (rotMatch) rotate = parseFloat(rotMatch[1]);
  const sxMatch = str.match(/scaleX\(([-\d.]+)\)/);
  if (sxMatch && parseFloat(sxMatch[1]) < 0) flipH = true;
  const syMatch = str.match(/scaleY\(([-\d.]+)\)/);
  if (syMatch && parseFloat(syMatch[1]) < 0) flipV = true;
  return { rotate, flipH, flipV };
}

function parseShadowColor(boxShadow: string): string {
  const rgbMatch = boxShadow.match(/(rgba?\([^)]+\))/);
  if (rgbMatch) return rgbMatch[1];
  const hexMatch = boxShadow.match(/#[0-9a-f]{3,8}/i);
  if (hexMatch) return hexMatch[0];
  return 'rgba(0,0,0,0.5)';
}

function parseShadowOffsets(boxShadow: string): { x: number; y: number; blur: number } {
  const stripped = boxShadow.replace(/rgba?\([^)]+\)/g, '').replace(/#[0-9a-f]{3,8}/gi, '');
  const nums = stripped.match(/-?\d+(?:\.\d+)?/g)?.map(parseFloat) ?? [];
  return { x: nums[0] ?? 0, y: nums[1] ?? 0, blur: nums[2] ?? 0 };
}

/** 每格實際要畫的圖:原圖、或動圖在某一刻的幀 */
export type CellImage = { source: CanvasImageSource; width: number; height: number };

/** 回傳 null = 用預覽 DOM 上的 <img> 本身 */
export type CellImageProvider = (cellIdx: number) => Promise<CellImage | null>;

export async function exportStageToPngDataUrl(
  stage: HTMLElement,
  texts: TextItem[],
  shapes: ShapeItem[],
  outputWidth: number,
  outputHeight: number,
  getCellImage?: CellImageProvider
): Promise<string> {
  const canvas = await renderStageToCanvas(stage, texts, shapes, outputWidth, outputHeight, getCellImage);
  return canvas.toDataURL('image/png');
}

/**
 * 把預覽 DOM 照「畫布像素」重畫到 canvas。PNG 匯出畫一次;GIF 匯出每個時間點各畫一次,
 * 透過 getCellImage 換上該時刻的幀。
 */
export async function renderStageToCanvas(
  stage: HTMLElement,
  texts: TextItem[],
  shapes: ShapeItem[],
  outputWidth: number,
  outputHeight: number,
  getCellImage?: CellImageProvider
): Promise<HTMLCanvasElement> {
  const stageRect = stage.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(outputWidth);
  canvas.height = Math.round(outputHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d 不可用');
  const pixelRatio = outputWidth / stageRect.width;
  ctx.scale(pixelRatio, pixelRatio);

  const bg = getComputedStyle(stage).backgroundColor;
  if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, stageRect.width, stageRect.height);
  }

  const cells = Array.from(stage.querySelectorAll<HTMLElement>('.cell'));
  for (let cellIdx = 0; cellIdx < cells.length; cellIdx++) {
    const cell = cells[cellIdx];
    const r = cell.getBoundingClientRect();
    const x = r.left - stageRect.left;
    const y = r.top - stageRect.top;
    const w = r.width;
    const h = r.height;

    const cs = getComputedStyle(cell);
    const radius = Math.min(parseFloat(cs.borderTopLeftRadius || '0') || 0, w / 2, h / 2);

    const drawCellPath = () => {
      ctx.beginPath();
      if (radius > 0 && typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, w, h, radius);
      } else {
        ctx.rect(x, y, w, h);
      }
    };

    const shadowMatch = cs.boxShadow && cs.boxShadow !== 'none' ? cs.boxShadow : null;
    if (shadowMatch) {
      ctx.save();
      ctx.shadowColor = parseShadowColor(shadowMatch);
      const offs = parseShadowOffsets(shadowMatch);
      ctx.shadowOffsetX = offs.x;
      ctx.shadowOffsetY = offs.y;
      ctx.shadowBlur = offs.blur;
      ctx.fillStyle = '#ffffff';
      drawCellPath();
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    drawCellPath();
    ctx.clip();

    const cellBg = cs.backgroundColor;
    if (cellBg && cellBg !== 'rgba(0, 0, 0, 0)' && cellBg !== 'transparent') {
      ctx.fillStyle = cellBg;
      ctx.fillRect(x, y, w, h);
    }

    const img = cell.querySelector<HTMLImageElement>('img.cell-img');
    if (img && img.complete && img.naturalWidth > 0) {
      const override = getCellImage ? await getCellImage(cellIdx) : null;
      const drawSource: CanvasImageSource = override?.source ?? img;
      const ir = img.getBoundingClientRect();
      const dx = ir.left - stageRect.left;
      const dy = ir.top - stageRect.top;
      const dw = ir.width;
      const dh = ir.height;
      const nw = override?.width ?? img.naturalWidth;
      const nh = override?.height ?? img.naturalHeight;
      const naturalRatio = nw / nh;
      const boxRatio = dw / dh;

      let sx: number, sy: number, sw: number, sh: number;
      if (naturalRatio > boxRatio) {
        sh = nh;
        sw = nh * boxRatio;
        sx = (nw - sw) / 2;
        sy = 0;
      } else {
        sw = nw;
        sh = nw / boxRatio;
        sx = 0;
        sy = (nh - sh) / 2;
      }

      const transform = parseTransform(img.style.transform);
      const imgFilter = img.style.filter;

      ctx.save();
      const cx = dx + dw / 2;
      const cy = dy + dh / 2;
      ctx.translate(cx, cy);
      if (transform.rotate) ctx.rotate((transform.rotate * Math.PI) / 180);
      if (transform.flipH || transform.flipV) {
        ctx.scale(transform.flipH ? -1 : 1, transform.flipV ? -1 : 1);
      }
      ctx.translate(-cx, -cy);
      if (imgFilter && imgFilter !== 'none') {
        ctx.filter = imgFilter;
      }
      ctx.drawImage(drawSource, sx, sy, sw, sh, dx, dy, dw, dh);
      ctx.restore();
    }

    ctx.restore();

    const borderWidth = parseFloat(cs.borderTopWidth || '0') || 0;
    if (borderWidth > 0) {
      ctx.save();
      drawCellPath();
      ctx.strokeStyle = cs.borderTopColor;
      ctx.lineWidth = borderWidth;
      ctx.stroke();
      ctx.restore();
    }
  }

  for (const s of shapes) {
    drawShapeItem(ctx, s, stageRect.width, stageRect.height);
  }

  for (const t of texts) {
    drawTextItem(ctx, t, stageRect.width, stageRect.height);
  }

  return canvas;
}

function drawShapeItem(
  ctx: CanvasRenderingContext2D,
  item: ShapeItem,
  stageW: number,
  stageH: number
) {
  const x = (item.x / 100) * stageW;
  const y = (item.y / 100) * stageH;
  const w = (item.w / 100) * stageW;
  const h = (item.h / 100) * stageH;

  ctx.save();
  ctx.globalAlpha = item.opacity;
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.translate(cx, cy);
  ctx.rotate((item.rotation * Math.PI) / 180);
  ctx.translate(-cx, -cy);

  if (item.kind === 'rect') {
    ctx.beginPath();
    const r = Math.min(item.radius, w / 2, h / 2);
    if (typeof ctx.roundRect === 'function' && r > 0) {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.rect(x, y, w, h);
    }
    if (item.fill) {
      ctx.fillStyle = item.fill;
      ctx.fill();
    }
    if (item.stroke && item.strokeWidth > 0) {
      ctx.strokeStyle = item.stroke;
      ctx.lineWidth = item.strokeWidth;
      ctx.stroke();
    }
  } else if (item.kind === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
    if (item.fill) {
      ctx.fillStyle = item.fill;
      ctx.fill();
    }
    if (item.stroke && item.strokeWidth > 0) {
      ctx.strokeStyle = item.stroke;
      ctx.lineWidth = item.strokeWidth;
      ctx.stroke();
    }
  } else if (item.kind === 'line') {
    if (item.stroke && item.strokeWidth > 0) {
      ctx.strokeStyle = item.stroke;
      ctx.lineWidth = item.strokeWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y + h / 2);
      ctx.lineTo(x + w, y + h / 2);
      ctx.stroke();
    }
  } else if (item.kind === 'arrow') {
    if (item.stroke && item.strokeWidth > 0) {
      const sw = item.strokeWidth;
      const headLen = sw * 3.5;
      const headHalf = sw * 2;
      const midY = y + h / 2;
      const baseX = Math.max(x, x + w - headLen);
      ctx.fillStyle = item.stroke;
      ctx.beginPath();
      ctx.moveTo(x, midY - sw / 2);
      ctx.lineTo(baseX, midY - sw / 2);
      ctx.lineTo(baseX, midY - headHalf);
      ctx.lineTo(x + w, midY);
      ctx.lineTo(baseX, midY + headHalf);
      ctx.lineTo(baseX, midY + sw / 2);
      ctx.lineTo(x, midY + sw / 2);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawTextItem(
  ctx: CanvasRenderingContext2D,
  item: TextItem,
  stageW: number,
  stageH: number
) {
  const dx = (item.x / 100) * stageW;
  const dy = (item.y / 100) * stageH;
  const lines = item.text.split('\n');
  const fontStr = `${item.italic ? 'italic ' : ''}${item.fontWeight} ${item.fontSize}px ${item.fontFamily}`;

  ctx.save();
  ctx.font = fontStr;
  if ('letterSpacing' in ctx) {
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${item.letterSpacing}px`;
  }
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const lineHeight = item.fontSize * item.lineHeight;
  const lineWidths = lines.map((l) => ctx.measureText(l).width);
  const totalWidth = Math.max(0, ...lineWidths);
  const totalHeight = lines.length * lineHeight;

  ctx.globalAlpha = item.opacity;
  ctx.translate(dx + totalWidth / 2, dy + totalHeight / 2);
  ctx.rotate((item.rotation * Math.PI) / 180);
  ctx.translate(-totalWidth / 2, -totalHeight / 2);

  if (item.background) {
    const pad = item.background.padding;
    const r = item.background.radius;
    const bx = -pad;
    const by = -pad;
    const bw = totalWidth + pad * 2;
    const bh = totalHeight + pad * 2;
    ctx.fillStyle = item.background.color;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function' && r > 0) {
      ctx.roundRect(bx, by, bw, bh, r);
    } else {
      ctx.rect(bx, by, bw, bh);
    }
    ctx.fill();
  }

  const applyShadow = (s: TextShadow | null) => {
    if (!s) return;
    ctx.shadowColor = s.color;
    ctx.shadowOffsetX = s.x;
    ctx.shadowOffsetY = s.y;
    ctx.shadowBlur = s.blur;
  };
  const clearShadow = () => {
    ctx.shadowColor = 'transparent';
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.shadowBlur = 0;
  };

  // The context is translated so (0,0) is the top-left of the text content box,
  // which is also the box the DOM renderer uses for background-clip, so the
  // gradient lines up in both renderers.
  const fillStyleFor = (fill: TextFillSpec): string | CanvasGradient => {
    if (fill.kind === 'solid') return fill.color;
    const { x0, y0, x1, y1 } = gradientEndpoints(fill.gradient.angle, totalWidth, totalHeight);
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const s of sortedStops(fill.gradient)) {
      g.addColorStop(Math.min(1, Math.max(0, s.at)), s.color);
    }
    return g;
  };

  const lineX = (i: number) => {
    if (item.align === 'center') return (totalWidth - lineWidths[i]) / 2;
    if (item.align === 'right') return totalWidth - lineWidths[i];
    return 0;
  };

  for (const layer of textPaintLayers(item)) {
    lines.forEach((line, i) => {
      if (!line) return;
      const lx = lineX(i);
      const ly = i * lineHeight;

      if (layer.role === 'extrude') {
        ctx.fillStyle = layer.color;
        for (const o of layer.offsets) ctx.fillText(line, lx + o.x, ly + o.y);
        return;
      }

      if (layer.role === 'stroke') {
        applyShadow(layer.shadow);
        ctx.strokeStyle = layer.color;
        ctx.lineWidth = layer.width;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeText(line, lx, ly);
        clearShadow();
        return;
      }

      applyShadow(layer.shadow);
      ctx.fillStyle = fillStyleFor(layer.fill);
      ctx.fillText(line, lx, ly);
      clearShadow();
    });
  }

  ctx.restore();
}
