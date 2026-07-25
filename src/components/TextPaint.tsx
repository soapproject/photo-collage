import { extrudeToCss, gradientToCss, shadowToCss, textPaintLayers } from '../textStyle';
import type { TextPaintInput } from '../textStyle';

/**
 * DOM adapter for the paint-layer spec in textStyle.ts. Shared by the canvas
 * text layers and the style-preset thumbnails, so a thumbnail can never drift
 * from what the tool actually produces.
 *
 * Each layer is an absolutely-positioned copy of the same text, stacked in
 * document order (later = on top), over a transparent copy in normal flow that
 * gives the box its natural size. Three CSS limitations force this shape rather
 * than styling one element:
 *   - `-webkit-text-stroke` accepts only one stroke, so multi-stroke needs one
 *     element per ring;
 *   - `background-clip: text` would clip the stroke away too, so a gradient
 *     fill has to be its own topmost layer;
 *   - a `text-shadow` set on that gradient layer can be swallowed by the
 *     clipped background, so it is emitted as an extra layer underneath.
 *
 * Every layer inherits its typography from the parent, which is what keeps the
 * copies in register.
 */
export function TextPaint({ item }: { item: TextPaintInput }) {
  const body = item.text || ' ';

  const overlay: React.CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    pointerEvents: 'none',
  };

  const nodes: React.ReactNode[] = [];

  textPaintLayers(item).forEach((layer, i) => {
    if (layer.role === 'extrude') {
      nodes.push(
        <span
          key={`x${i}`}
          style={{
            ...overlay,
            color: 'transparent',
            textShadow: extrudeToCss(layer.offsets, layer.color),
          }}
        >
          {body}
        </span>
      );
      return;
    }

    if (layer.role === 'stroke') {
      nodes.push(
        <span
          key={`s${i}`}
          style={{
            ...overlay,
            color: 'transparent',
            WebkitTextStroke: `${layer.width}px ${layer.color}`,
            paintOrder: 'stroke fill',
            textShadow: shadowToCss(layer.shadow),
          }}
        >
          {body}
        </span>
      );
      return;
    }

    if (layer.fill.kind === 'gradient') {
      if (layer.shadow) {
        nodes.push(
          <span
            key={`fs${i}`}
            style={{ ...overlay, color: 'transparent', textShadow: shadowToCss(layer.shadow) }}
          >
            {body}
          </span>
        );
      }
      nodes.push(
        <span
          key={`f${i}`}
          style={{
            ...overlay,
            color: 'transparent',
            backgroundImage: gradientToCss(layer.fill.gradient),
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
          }}
        >
          {body}
        </span>
      );
      return;
    }

    nodes.push(
      <span
        key={`f${i}`}
        style={{ ...overlay, color: layer.fill.color, textShadow: shadowToCss(layer.shadow) }}
      >
        {body}
      </span>
    );
  });

  return (
    <span style={{ position: 'relative', display: 'block' }}>
      <span style={{ color: 'transparent', display: 'block' }}>{body}</span>
      {nodes}
    </span>
  );
}
