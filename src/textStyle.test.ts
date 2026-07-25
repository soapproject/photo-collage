import { describe, expect, it } from 'vitest';
import { extrudeOffsets, gradientEndpoints, scaleTextStyle, textPaintLayers } from './textStyle';
import type { TextItem, TextStyleSpec } from './types';

const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('gradientEndpoints', () => {
  // The DOM renderer states the angle to CSS and the canvas renderer converts it
  // to two points. If this conversion drifts, gradients silently come out
  // mirrored or rotated in the exported PNG only — pin all four cardinals.
  it('0deg runs bottom to top', () => {
    const { x0, y0, x1, y1 } = gradientEndpoints(0, 100, 40);
    near(x0, 50);
    near(y0, 40);
    near(x1, 50);
    near(y1, 0);
  });

  it('90deg runs left to right', () => {
    const { x0, y0, x1, y1 } = gradientEndpoints(90, 100, 40);
    near(x0, 0);
    near(y0, 20);
    near(x1, 100);
    near(y1, 20);
  });

  it('180deg runs top to bottom', () => {
    const { x0, y0, x1, y1 } = gradientEndpoints(180, 100, 40);
    near(x0, 50);
    near(y0, 0);
    near(x1, 50);
    near(y1, 40);
  });

  it('270deg runs right to left', () => {
    const { x0, y0, x1, y1 } = gradientEndpoints(270, 100, 40);
    near(x0, 100);
    near(y0, 20);
    near(x1, 0);
    near(y1, 20);
  });

  it('normalises angles outside 0-360', () => {
    expect(gradientEndpoints(450, 100, 40)).toEqual(gradientEndpoints(90, 100, 40));
    expect(gradientEndpoints(-90, 100, 40)).toEqual(gradientEndpoints(270, 100, 40));
  });

  it('45deg gradient line covers the whole box', () => {
    // CSS defines the gradient line length as |w·sinA| + |h·cosA|.
    const { x0, y0, x1, y1 } = gradientEndpoints(45, 100, 40);
    const len = Math.hypot(x1 - x0, y1 - y0);
    near(len, Math.abs(100 * Math.SQRT1_2) + Math.abs(40 * Math.SQRT1_2));
  });
});

describe('extrudeOffsets', () => {
  it('steps away from the glyph, far pass first', () => {
    const offs = extrudeOffsets({ color: '#000', depth: 3, angle: 0 });
    expect(offs.map((o) => Math.round(o.x))).toEqual([3, 2, 1]);
    offs.forEach((o) => near(o.y, 0));
  });

  it('angle 90 pushes downward', () => {
    const [first] = extrudeOffsets({ color: '#000', depth: 2, angle: 90 });
    near(first.x, 0);
    near(first.y, 2);
  });

  it('caps the number of passes', () => {
    expect(extrudeOffsets({ color: '#000', depth: 5000, angle: 0 })).toHaveLength(60);
  });
});

const item = (over: Partial<TextItem>): TextItem =>
  ({
    id: 't',
    text: 'x',
    x: 0,
    y: 0,
    fontFamily: 'sans-serif',
    fontSize: 64,
    fontWeight: 700,
    italic: false,
    color: '#fff',
    align: 'left',
    letterSpacing: 0,
    lineHeight: 1.2,
    rotation: 0,
    opacity: 1,
    strokes: [],
    gradient: null,
    extrude: null,
    shadow: null,
    background: null,
    ...over,
  }) as TextItem;

describe('textPaintLayers', () => {
  it('paints back to front: extrude, strokes outer-first, then fill', () => {
    const layers = textPaintLayers(
      item({
        extrude: { color: '#000', depth: 4, angle: 45 },
        strokes: [
          { color: '#inner', width: 4 },
          { color: '#outer', width: 10 },
        ],
      })
    );
    expect(layers.map((l) => l.role)).toEqual(['extrude', 'stroke', 'stroke', 'fill']);
    expect(layers[1]).toMatchObject({ width: 10 });
    expect(layers[2]).toMatchObject({ width: 4 });
  });

  it('attaches the shadow to the outermost stroke, not the fill', () => {
    const shadow = { color: '#000', x: 0, y: 4, blur: 8 };
    const layers = textPaintLayers(
      item({ shadow, strokes: [{ color: '#a', width: 2 }, { color: '#b', width: 6 }] })
    );
    expect(layers[0]).toMatchObject({ width: 6, shadow });
    expect(layers[1].role === 'stroke' && layers[1].shadow).toBeNull();
    expect(layers[2].role === 'fill' && layers[2].shadow).toBeNull();
  });

  it('falls back to shadowing the fill when there is no stroke', () => {
    const shadow = { color: '#000', x: 0, y: 4, blur: 8 };
    const [fill] = textPaintLayers(item({ shadow }));
    expect(fill).toMatchObject({ role: 'fill', shadow });
  });

  it('drops zero-width strokes instead of emitting empty layers', () => {
    const layers = textPaintLayers(item({ strokes: [{ color: '#a', width: 0 }] }));
    expect(layers.map((l) => l.role)).toEqual(['fill']);
  });

  it('prefers the gradient over the solid colour', () => {
    const gradient = { angle: 90, stops: [{ color: '#a', at: 0 }, { color: '#b', at: 1 }] };
    const [fill] = textPaintLayers(item({ color: '#fff', gradient }));
    expect(fill).toMatchObject({ role: 'fill', fill: { kind: 'gradient', gradient } });
  });
});

describe('scaleTextStyle', () => {
  const style: TextStyleSpec = {
    fontFamily: 'sans-serif',
    fontWeight: 700,
    italic: false,
    letterSpacing: 10,
    color: '#fff',
    gradient: { angle: 90, stops: [{ color: '#a', at: 0.25 }] },
    strokes: [{ color: '#a', width: 20 }],
    shadow: { color: '#000', x: 4, y: 8, blur: 16 },
    extrude: { color: '#000', depth: 12, angle: 45 },
    background: { color: '#000', padding: 14, radius: 6 },
  };

  it('scales every length', () => {
    const s = scaleTextStyle(style, 0.5);
    expect(s.letterSpacing).toBe(5);
    expect(s.strokes[0].width).toBe(10);
    expect(s.shadow).toEqual({ color: '#000', x: 2, y: 4, blur: 8 });
    expect(s.extrude).toMatchObject({ depth: 6 });
    expect(s.background).toMatchObject({ padding: 7, radius: 3 });
  });

  it('leaves angles, colours and gradient stops alone', () => {
    const s = scaleTextStyle(style, 0.5);
    expect(s.gradient).toEqual(style.gradient);
    expect(s.extrude!.angle).toBe(45);
    expect(s.strokes[0].color).toBe('#a');
  });
});
