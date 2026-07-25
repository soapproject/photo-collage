import { FONT_FAMILIES, FONT_GROUPS, FONT_WEIGHTS } from '../types';
import type { TextAlign, TextItem, TextStyleSpec } from '../types';
import { TEXT_PRESETS } from '../textPresets';
import type { TextPreset } from '../textPresets';
import { PRESET_REFERENCE_FONT_SIZE, scaleTextStyle } from '../textStyle';
import { TextPaint } from './TextPaint';
import { SizeInput } from './SizeInput';

type Props = {
  items: TextItem[];
  selectedId: string | null;
  onAdd: () => void;
  onApplyPreset: (style: TextStyleSpec) => void;
  onSelect: (id: string) => void;
  onChange: (id: string, patch: Partial<TextItem>) => void;
  onRemove: (id: string) => void;
  onBringToFront: (id: string) => void;
  onSendToBack: (id: string) => void;
};

const ALIGNS: { id: TextAlign; label: string }[] = [
  { id: 'left', label: '⇤' },
  { id: 'center', label: '⇔' },
  { id: 'right', label: '⇥' },
];

/** Font size the thumbnails render at; preset lengths are scaled to match. */
const THUMB_FONT_SIZE = 26;

function PresetThumb({ preset, onClick }: { preset: TextPreset; onClick: () => void }) {
  const s = scaleTextStyle(preset.style, THUMB_FONT_SIZE / PRESET_REFERENCE_FONT_SIZE);
  return (
    <button className="text-preset" onClick={onClick} title={preset.label}>
      <span
        className="text-preset-ink"
        style={{
          fontFamily: s.fontFamily,
          fontWeight: s.fontWeight,
          fontStyle: s.italic ? 'italic' : 'normal',
          letterSpacing: s.letterSpacing,
          fontSize: THUMB_FONT_SIZE,
          lineHeight: 1.15,
          whiteSpace: 'pre',
          padding: s.background ? s.background.padding : 0,
          background: s.background ? s.background.color : 'transparent',
          borderRadius: s.background ? s.background.radius : 0,
        }}
      >
        <TextPaint
          item={{
            text: preset.sample,
            color: s.color,
            gradient: s.gradient,
            strokes: s.strokes,
            extrude: s.extrude,
            shadow: s.shadow,
          }}
        />
      </span>
      <span className="text-preset-label">{preset.label}</span>
    </button>
  );
}

export function TextPanel({
  items,
  selectedId,
  onAdd,
  onApplyPreset,
  onSelect,
  onChange,
  onRemove,
  onBringToFront,
  onSendToBack,
}: Props) {
  const selected = items.find((t) => t.id === selectedId) ?? null;

  return (
    <div className="text-panel">
      <button className="text-add-btn" onClick={onAdd}>
        ＋ 加入文字
      </button>

      <p className="text-preset-hint">
        {selected ? '點縮圖套用到選中的文字' : '點縮圖直接加入一段文字'}
      </p>
      <div className="text-preset-wall">
        {TEXT_PRESETS.map((p) => (
          <PresetThumb key={p.id} preset={p} onClick={() => onApplyPreset(p.style)} />
        ))}
      </div>

      {items.length > 0 && (
        <div className="text-list">
          {items.map((t) => (
            <button
              key={t.id}
              className={`text-list-item ${t.id === selectedId ? 'is-active' : ''}`}
              onClick={() => onSelect(t.id)}
              title={t.text}
            >
              <span className="text-list-glyph" style={{ fontFamily: t.fontFamily }}>
                T
              </span>
              <span className="text-list-text">{t.text || '(空)'}</span>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <TextEditor
          item={selected}
          onChange={(p) => onChange(selected.id, p)}
          onRemove={() => onRemove(selected.id)}
          onBringToFront={() => onBringToFront(selected.id)}
          onSendToBack={() => onSendToBack(selected.id)}
        />
      )}
    </div>
  );
}

type EditorProps = {
  item: TextItem;
  onChange: (patch: Partial<TextItem>) => void;
  onRemove: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
};

const hexOf = (c: string) => (c.startsWith('#') ? c : '#000000');

function TextEditor({ item, onChange, onRemove, onBringToFront, onSendToBack }: EditorProps) {
  const strokes = item.strokes;
  const setStroke = (i: number, patch: Partial<{ color: string; width: number }>) =>
    onChange({ strokes: strokes.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  // A glow is just a shadow with no offset — no separate data, only a shortcut
  // so users find the effect the way FotoJet labels it.
  const isGlow = !!item.shadow && item.shadow.x === 0 && item.shadow.y === 0;

  return (
    <div className="text-editor">
      <textarea
        className="text-editor-content"
        rows={2}
        value={item.text}
        onChange={(e) => onChange({ text: e.target.value })}
        placeholder="輸入文字..."
      />

      <div className="form-row">
        <label>字型</label>
        <select
          className="select"
          value={item.fontFamily}
          onChange={(e) => onChange({ fontFamily: e.target.value })}
          style={{ fontFamily: item.fontFamily }}
        >
          {FONT_GROUPS.map((g) => (
            <optgroup key={g} label={g}>
              {FONT_FAMILIES.filter((f) => f.group === g).map((f) => (
                <option key={f.id} value={f.stack} style={{ fontFamily: f.stack }}>
                  {f.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div className="form-row">
        <label>字級</label>
        <input
          type="range"
          min={8}
          max={400}
          value={item.fontSize}
          onChange={(e) => onChange({ fontSize: parseInt(e.target.value) })}
        />
        <SizeInput
          value={item.fontSize}
          min={1}
          max={2000}
          onCommit={(v) => onChange({ fontSize: v })}
          className="num-input-tiny"
        />
      </div>

      <div className="form-row">
        <label>粗細</label>
        <select
          className="select"
          value={item.fontWeight}
          onChange={(e) => onChange({ fontWeight: parseInt(e.target.value) })}
        >
          {FONT_WEIGHTS.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
        <button
          className={`chip ${item.italic ? 'is-active' : ''}`}
          onClick={() => onChange({ italic: !item.italic })}
          title="斜體"
        >
          <i>I</i>
        </button>
      </div>

      <div className="form-row">
        <label>顏色</label>
        <input
          type="color"
          value={hexOf(item.color)}
          onChange={(e) => onChange({ color: e.target.value })}
          disabled={!!item.gradient}
          title={item.gradient ? '漸層開啟時不使用單色' : '填色'}
        />
        <div className="aspect-row" style={{ gridColumn: 'unset' }}>
          {ALIGNS.map((a) => (
            <button
              key={a.id}
              className={`chip ${a.id === item.align ? 'is-active' : ''}`}
              onClick={() => onChange({ align: a.id })}
              title={`對齊 ${a.id}`}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <div className="form-row">
        <label>字距</label>
        <input
          type="range"
          min={-10}
          max={40}
          value={item.letterSpacing}
          onChange={(e) => onChange({ letterSpacing: parseInt(e.target.value) })}
        />
        <span className="form-val">{item.letterSpacing}px</span>
      </div>

      <div className="form-row">
        <label>行高</label>
        <input
          type="range"
          min={0.8}
          max={3}
          step={0.05}
          value={item.lineHeight}
          onChange={(e) => onChange({ lineHeight: parseFloat(e.target.value) })}
        />
        <span className="form-val">{item.lineHeight.toFixed(2)}</span>
      </div>

      <div className="form-row">
        <label>旋轉</label>
        <input
          type="range"
          min={-180}
          max={180}
          value={item.rotation}
          onChange={(e) => onChange({ rotation: parseInt(e.target.value) })}
        />
        <span className="form-val">{item.rotation}°</span>
      </div>

      <div className="form-row">
        <label>透明度</label>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={item.opacity}
          onChange={(e) => onChange({ opacity: parseFloat(e.target.value) })}
        />
        <span className="form-val">{Math.round(item.opacity * 100)}%</span>
      </div>

      <hr className="hr" />

      <div className="form-row">
        <label>漸層</label>
        <input
          type="checkbox"
          checked={!!item.gradient}
          onChange={(e) =>
            onChange({
              gradient: e.target.checked
                ? {
                    angle: 180,
                    stops: [
                      { color: '#ffd166', at: 0 },
                      { color: '#f4795b', at: 1 },
                    ],
                  }
                : null,
            })
          }
        />
        {item.gradient && (
          <div className="shadow-grid">
            <label>起</label>
            <input
              type="color"
              value={hexOf(item.gradient.stops[0].color)}
              onChange={(e) =>
                onChange({
                  gradient: {
                    ...item.gradient!,
                    stops: item.gradient!.stops.map((s, i) =>
                      i === 0 ? { ...s, color: e.target.value } : s
                    ),
                  },
                })
              }
              style={{ width: '100%' }}
            />
            <label>迄</label>
            <input
              type="color"
              value={hexOf(item.gradient.stops[item.gradient.stops.length - 1].color)}
              onChange={(e) =>
                onChange({
                  gradient: {
                    ...item.gradient!,
                    stops: item.gradient!.stops.map((s, i) =>
                      i === item.gradient!.stops.length - 1
                        ? { ...s, color: e.target.value }
                        : s
                    ),
                  },
                })
              }
              style={{ width: '100%' }}
            />
            <label>角度</label>
            <input
              type="range"
              min={0}
              max={360}
              value={item.gradient.angle}
              onChange={(e) =>
                onChange({ gradient: { ...item.gradient!, angle: parseInt(e.target.value) } })
              }
            />
          </div>
        )}
      </div>

      <div className="form-row">
        <label>外框</label>
        <input
          type="checkbox"
          checked={strokes.length > 0}
          onChange={(e) =>
            onChange({ strokes: e.target.checked ? [{ color: '#000000', width: 4 }] : [] })
          }
        />
        {strokes.length > 0 && (
          <div className="shadow-grid">
            {strokes.map((s, i) => (
              <StrokeRow
                key={i}
                index={i}
                total={strokes.length}
                color={s.color}
                width={s.width}
                onChange={(patch) => setStroke(i, patch)}
              />
            ))}
            {strokes.length < 2 ? (
              <>
                <label />
                <button
                  className="btn"
                  onClick={() =>
                    onChange({
                      strokes: [
                        ...strokes,
                        { color: '#ffffff', width: strokes[strokes.length - 1].width * 2 },
                      ],
                    })
                  }
                  title="在現有外框之外再加一圈"
                >
                  ＋ 加一圈外框
                </button>
              </>
            ) : (
              <>
                <label />
                <button
                  className="btn"
                  onClick={() => onChange({ strokes: strokes.slice(0, 1) })}
                >
                  － 移除外圈
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="form-row">
        <label>立體</label>
        <input
          type="checkbox"
          checked={!!item.extrude}
          onChange={(e) =>
            onChange({
              extrude: e.target.checked ? { color: '#16181d', depth: 10, angle: 45 } : null,
            })
          }
        />
        {item.extrude && (
          <div className="shadow-grid">
            <label>顏色</label>
            <input
              type="color"
              value={hexOf(item.extrude.color)}
              onChange={(e) =>
                onChange({ extrude: { ...item.extrude!, color: e.target.value } })
              }
              style={{ width: '100%' }}
            />
            <label>厚度</label>
            <input
              type="range"
              min={1}
              max={60}
              value={item.extrude.depth}
              onChange={(e) =>
                onChange({ extrude: { ...item.extrude!, depth: parseInt(e.target.value) } })
              }
            />
            <label>方向</label>
            <input
              type="range"
              min={0}
              max={360}
              value={item.extrude.angle}
              onChange={(e) =>
                onChange({ extrude: { ...item.extrude!, angle: parseInt(e.target.value) } })
              }
            />
          </div>
        )}
      </div>

      <div className="form-row">
        <label>陰影</label>
        <input
          type="checkbox"
          checked={!!item.shadow}
          onChange={(e) =>
            onChange({
              shadow: e.target.checked
                ? { color: 'rgba(0,0,0,0.5)', x: 0, y: 4, blur: 8 }
                : null,
            })
          }
        />
        {item.shadow && (
          <div className="shadow-grid">
            <label />
            <button
              className={`btn ${isGlow ? 'is-active' : ''}`}
              onClick={() =>
                onChange({
                  shadow: isGlow
                    ? { ...item.shadow!, x: 0, y: 4, blur: 8 }
                    : { ...item.shadow!, x: 0, y: 0, blur: 24 },
                })
              }
              title="發光就是零位移的陰影"
            >
              {isGlow ? '✦ 發光中' : '✦ 改成發光'}
            </button>
            <label>顏色</label>
            <input
              type="color"
              value={hexOf(item.shadow.color)}
              onChange={(e) => onChange({ shadow: { ...item.shadow!, color: e.target.value } })}
              style={{ width: '100%' }}
            />
            <label>X</label>
            <input
              type="range"
              min={-30}
              max={30}
              value={item.shadow.x}
              onChange={(e) => onChange({ shadow: { ...item.shadow!, x: parseInt(e.target.value) } })}
            />
            <label>Y</label>
            <input
              type="range"
              min={-30}
              max={30}
              value={item.shadow.y}
              onChange={(e) => onChange({ shadow: { ...item.shadow!, y: parseInt(e.target.value) } })}
            />
            <label>模糊</label>
            <input
              type="range"
              min={0}
              max={60}
              value={item.shadow.blur}
              onChange={(e) =>
                onChange({ shadow: { ...item.shadow!, blur: parseInt(e.target.value) } })
              }
            />
          </div>
        )}
      </div>

      <div className="form-row">
        <label>底色</label>
        <input
          type="checkbox"
          checked={!!item.background}
          onChange={(e) =>
            onChange({
              background: e.target.checked
                ? { color: 'rgba(0,0,0,0.6)', padding: 8, radius: 6 }
                : null,
            })
          }
        />
        {item.background && (
          <div className="shadow-grid">
            <label>顏色</label>
            <input
              type="color"
              value={hexOf(item.background.color)}
              onChange={(e) =>
                onChange({ background: { ...item.background!, color: e.target.value } })
              }
              style={{ width: '100%' }}
            />
            <label>內距</label>
            <input
              type="range"
              min={0}
              max={40}
              value={item.background.padding}
              onChange={(e) =>
                onChange({
                  background: { ...item.background!, padding: parseInt(e.target.value) },
                })
              }
            />
            <label>圓角</label>
            <input
              type="range"
              min={0}
              max={40}
              value={item.background.radius}
              onChange={(e) =>
                onChange({
                  background: { ...item.background!, radius: parseInt(e.target.value) },
                })
              }
            />
          </div>
        )}
      </div>

      <div className="text-actions">
        <button className="btn" onClick={onSendToBack}>移至後</button>
        <button className="btn" onClick={onBringToFront}>移至前</button>
        <button className="btn btn-danger" onClick={onRemove}>刪除</button>
      </div>
    </div>
  );
}

function StrokeRow({
  index,
  total,
  color,
  width,
  onChange,
}: {
  index: number;
  total: number;
  color: string;
  width: number;
  onChange: (patch: Partial<{ color: string; width: number }>) => void;
}) {
  const name = total === 1 ? '外框' : index === 0 ? '內圈' : '外圈';
  return (
    <>
      <label>{name}</label>
      <input
        type="color"
        value={hexOf(color)}
        onChange={(e) => onChange({ color: e.target.value })}
        style={{ width: '100%' }}
      />
      <label>寬度</label>
      <input
        type="range"
        min={1}
        max={40}
        value={width}
        onChange={(e) => onChange({ width: parseInt(e.target.value) })}
      />
    </>
  );
}
