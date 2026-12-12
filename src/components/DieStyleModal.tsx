import { useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { BEVEL_RANGE, defaultStyle, type DieStyle, type DieType } from '../engine/types';
import { DiePreview } from './DiePreview';

interface DieStyleModalProps {
  type: DieType;
  style: DieStyle;
  /** True when the current style is the stored default for this die type. */
  isDefault: boolean;
  onConfirm: (style: DieStyle, asDefault: boolean) => void;
  onCancel: () => void;
}

const COLOR_FIELDS = [
  { key: 'face', label: 'Faces' },
  { key: 'edge', label: 'Edges' },
  { key: 'number', label: 'Numbers' },
] as const;

type SliderKey = 'roughness' | 'metalness' | 'clearcoat' | 'clearcoatRoughness' | 'bevel';

const SLIDER_FIELDS: readonly { key: SliderKey; label: string; min: number; max: number; prefix?: string }[] = [
  { key: 'bevel', label: 'Bevel size', min: BEVEL_RANGE.min, max: BEVEL_RANGE.max, prefix: '×' },
  { key: 'roughness', label: 'Roughness', min: 0, max: 1 },
  { key: 'metalness', label: 'Metalness', min: 0, max: 1 },
  { key: 'clearcoat', label: 'Clearcoat', min: 0, max: 1 },
  { key: 'clearcoatRoughness', label: 'Coat roughness', min: 0, max: 1 },
];

export function DieStyleModal({ type, style, isDefault, onConfirm, onCancel }: DieStyleModalProps) {
  const [draft, setDraft] = useState<DieStyle>(style);
  const [asDefault, setAsDefault] = useState(isDefault);
  useEscapeKey(onCancel);

  return (
    <div className="result-backdrop" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="result-card style-modal" role="dialog" aria-modal="true" aria-label={`${type} appearance`}>
        <h2 className="style-modal__title">{type} appearance</h2>
        <p className="style-modal__note">Applies to every {type} in play.</p>
        <DiePreview type={type} style={draft} />

        <div className="style-modal__fields">
          {COLOR_FIELDS.map(({ key, label }) => (
            <label key={key} className="style-modal__color">
              <span>{label}</span>
              <input
                type="color"
                value={draft[key]}
                onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
              />
            </label>
          ))}
        </div>

        <div className="style-modal__sliders">
          {SLIDER_FIELDS.map(({ key, label, min, max, prefix }) => (
            <label key={key} className="style-modal__slider">
              <span>{label}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={0.01}
                value={draft[key]}
                onChange={(e) => setDraft((d) => ({ ...d, [key]: Number(e.target.value) }))}
              />
              <output>
                {prefix}
                {draft[key].toFixed(2)}
              </output>
            </label>
          ))}
        </div>

        <label className="style-modal__default">
          <input type="checkbox" checked={asDefault} onChange={(e) => setAsDefault(e.target.checked)} />
          <span>Use as default {type} appearance</span>
        </label>

        <div className="style-modal__actions">
          <button type="button" className="save-form__btn" onClick={() => setDraft(defaultStyle(type))}>
            Reset
          </button>
          <span className="style-modal__spacer" />
          <button type="button" className="save-form__btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="save-form__btn save-form__btn--primary" onClick={() => onConfirm(draft, asDefault)}>
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
