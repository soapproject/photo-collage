import { fontStack } from './types';
import type { TextStyleSpec } from './types';

export type TextPreset = {
  id: string;
  label: string;
  /** Shown on the thumbnail. Latin-only faces get Latin sample text so the
   *  thumbnail shows the real face instead of the CJK fallback. */
  sample: string;
  style: TextStyleSpec;
};

/** Fills in the neutral defaults so each preset only states what it changes. */
const S = (o: Partial<TextStyleSpec> & { fontFamily: string }): TextStyleSpec => ({
  fontWeight: 700,
  italic: false,
  letterSpacing: 0,
  color: '#ffffff',
  gradient: null,
  strokes: [],
  shadow: null,
  extrude: null,
  background: null,
  ...o,
});

const softShadow = { color: 'rgba(0,0,0,0.45)', x: 0, y: 4, blur: 10 };
const glow = (color: string, blur = 22) => ({ color, x: 0, y: 0, blur });

export const TEXT_PRESETS: TextPreset[] = [
  // --- 基本 ---
  {
    id: 'plain-white',
    label: '純白',
    sample: '藝術字',
    style: S({ fontFamily: fontStack('jhenghei'), shadow: softShadow }),
  },
  {
    id: 'plain-black',
    label: '純黑',
    sample: '藝術字',
    style: S({ fontFamily: fontStack('jhenghei'), color: '#16181d' }),
  },
  {
    id: 'outline',
    label: '黑框白字',
    sample: '藝術字',
    style: S({
      fontFamily: fontStack('huninn'),
      strokes: [{ color: '#16181d', width: 8 }],
      shadow: softShadow,
    }),
  },
  {
    id: 'hollow',
    label: '空心字',
    sample: '藝術字',
    style: S({
      fontFamily: fontStack('huninn'),
      color: 'rgba(0,0,0,0)',
      strokes: [{ color: '#ffffff', width: 3 }],
      shadow: softShadow,
    }),
  },

  // --- 貼紙 / 漫畫 ---
  {
    id: 'sticker',
    label: '貼紙',
    sample: '藝術字',
    style: S({
      fontFamily: fontStack('huninn'),
      color: '#ffffff',
      strokes: [
        { color: '#ffffff', width: 6 },
        { color: '#16181d', width: 11 },
      ],
      shadow: { color: 'rgba(0,0,0,0.35)', x: 0, y: 6, blur: 10 },
    }),
  },
  {
    id: 'comic',
    label: '漫畫',
    sample: 'POW!',
    style: S({
      fontFamily: fontStack('bungee'),
      color: '#ffd23f',
      strokes: [{ color: '#16181d', width: 10 }],
      extrude: { color: '#c1121f', depth: 8, angle: 45 },
    }),
  },
  {
    id: 'stamp',
    label: '印章',
    sample: '藝術字',
    style: S({
      fontFamily: fontStack('huninn'),
      color: '#ffffff',
      letterSpacing: 4,
      background: { color: '#c1121f', padding: 14, radius: 4 },
    }),
  },
  {
    id: 'bar-dark',
    label: '黑底條',
    sample: '藝術字',
    style: S({
      fontFamily: fontStack('jhenghei'),
      letterSpacing: 2,
      background: { color: 'rgba(14,15,18,0.82)', padding: 14, radius: 6 },
    }),
  },

  // --- 漸層 ---
  {
    id: 'gold',
    label: '金箔',
    sample: 'GOLD',
    style: S({
      fontFamily: fontStack('anton'),
      gradient: {
        angle: 160,
        stops: [
          { color: '#fff4c2', at: 0 },
          { color: '#e0a72b', at: 0.45 },
          { color: '#8a5a10', at: 1 },
        ],
      },
      strokes: [{ color: '#4a2f08', width: 4 }],
      shadow: softShadow,
    }),
  },
  {
    id: 'sunset',
    label: '夕陽',
    sample: 'SUNSET',
    style: S({
      fontFamily: fontStack('anton'),
      gradient: {
        angle: 180,
        stops: [
          { color: '#ffd166', at: 0 },
          { color: '#f4795b', at: 0.55 },
          { color: '#c9459b', at: 1 },
        ],
      },
      shadow: softShadow,
    }),
  },
  {
    id: 'ocean',
    label: '海洋',
    sample: 'OCEAN',
    style: S({
      fontFamily: fontStack('bebas'),
      letterSpacing: 4,
      gradient: {
        angle: 180,
        stops: [
          { color: '#8ef0e6', at: 0 },
          { color: '#3aa0e0', at: 0.5 },
          { color: '#1f4a9c', at: 1 },
        ],
      },
      shadow: softShadow,
    }),
  },
  {
    id: 'fire',
    label: '烈焰',
    sample: 'FIRE',
    style: S({
      fontFamily: fontStack('anton'),
      gradient: {
        angle: 0,
        stops: [
          { color: '#c1121f', at: 0 },
          { color: '#f4791f', at: 0.5 },
          { color: '#ffe066', at: 1 },
        ],
      },
      strokes: [{ color: '#3d0a0a', width: 5 }],
    }),
  },
  {
    id: 'candy',
    label: '糖果',
    sample: 'Candy',
    style: S({
      fontFamily: fontStack('pacifico'),
      gradient: {
        angle: 200,
        stops: [
          { color: '#ffd3e8', at: 0 },
          { color: '#ff7ab8', at: 0.5 },
          { color: '#9b6bfd', at: 1 },
        ],
      },
      strokes: [{ color: '#ffffff', width: 8 }],
      shadow: { color: 'rgba(155,107,253,0.45)', x: 0, y: 6, blur: 14 },
    }),
  },
  {
    id: 'mint',
    label: '薄荷',
    sample: '藝術字',
    style: S({
      fontFamily: fontStack('huninn'),
      gradient: {
        angle: 160,
        stops: [
          { color: '#e8fff6', at: 0 },
          { color: '#4fd1a5', at: 1 },
        ],
      },
      strokes: [{ color: '#0f5c46', width: 4 }],
    }),
  },

  // --- 發光 ---
  {
    id: 'neon-cyan',
    label: '青霓虹',
    sample: 'NEON',
    style: S({
      fontFamily: fontStack('righteous'),
      color: '#eafeff',
      strokes: [{ color: '#22d3ee', width: 3 }],
      shadow: glow('#22d3ee', 26),
    }),
  },
  {
    id: 'neon-pink',
    label: '粉霓虹',
    sample: 'NEON',
    style: S({
      fontFamily: fontStack('righteous'),
      color: '#fff0fa',
      strokes: [{ color: '#ff4fa3', width: 3 }],
      shadow: glow('#ff2d95', 26),
    }),
  },
  {
    id: 'cyber',
    label: '賽博',
    sample: 'CYBER',
    style: S({
      fontFamily: fontStack('bebas'),
      letterSpacing: 6,
      gradient: {
        angle: 90,
        stops: [
          { color: '#22d3ee', at: 0 },
          { color: '#c026d3', at: 1 },
        ],
      },
      shadow: glow('#7c3aed', 20),
    }),
  },
  {
    id: 'soft-glow',
    label: '柔光',
    sample: '藝術字',
    style: S({
      fontFamily: fontStack('huninn'),
      shadow: glow('rgba(255,255,255,0.85)', 18),
    }),
  },

  // --- 立體 ---
  {
    id: 'retro-3d',
    label: '復古立體',
    sample: 'RETRO',
    style: S({
      fontFamily: fontStack('alfaslab'),
      color: '#fff2d8',
      extrude: { color: '#8c2f2f', depth: 12, angle: 45 },
      strokes: [{ color: '#3d1414', width: 4 }],
    }),
  },
  {
    id: 'block-3d',
    label: '厚塊',
    sample: 'BLOCK',
    style: S({
      fontFamily: fontStack('anton'),
      color: '#6b8afd',
      extrude: { color: '#1f2a52', depth: 16, angle: 90 },
    }),
  },
  {
    id: 'paper-cut',
    label: '剪紙',
    sample: '藝術字',
    style: S({
      fontFamily: fontStack('huninn'),
      color: '#ffffff',
      extrude: { color: 'rgba(0,0,0,0.28)', depth: 6, angle: 135 },
      strokes: [{ color: '#16181d', width: 6 }],
    }),
  },

  // --- 手寫 / 簡約 ---
  {
    id: 'script',
    label: '花體',
    sample: 'Lovely',
    style: S({
      fontFamily: fontStack('lobster'),
      color: '#ffffff',
      shadow: softShadow,
    }),
  },
  {
    id: 'chalk',
    label: '手寫',
    sample: 'Notes',
    style: S({
      fontFamily: fontStack('caveat'),
      color: '#f5f5f0',
      shadow: { color: 'rgba(0,0,0,0.3)', x: 0, y: 2, blur: 4 },
    }),
  },
  {
    id: 'minimal',
    label: '極簡寬距',
    sample: 'MINIMAL',
    style: S({
      fontFamily: fontStack('bebas'),
      letterSpacing: 12,
      color: '#ffffff',
      shadow: softShadow,
    }),
  },
  {
    id: 'subtitle',
    label: '電影字幕',
    sample: '藝術字',
    style: S({
      fontFamily: fontStack('sans'),
      fontWeight: 600,
      color: '#ffffff',
      strokes: [{ color: 'rgba(0,0,0,0.9)', width: 3 }],
      shadow: { color: 'rgba(0,0,0,0.6)', x: 0, y: 2, blur: 6 },
    }),
  },
];
