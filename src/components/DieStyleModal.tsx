import { useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { BEVEL_RANGE, DIE_SIDES, MAX_LABEL_LENGTH, defaultStyle, labelSizeRange, normalizeLabels, type DieStyle, type DieType } from '../engine/types';
import { DiePreview } from './DiePreview';

interface DieStyleModalProps {
  type: DieType;
  style: DieStyle;
  onConfirm: (style: DieStyle, asDefault: boolean) => void;
  onCancel: () => void;
}

const COLOR_FIELDS = [
  { key: 'face', label: 'Faces' },
  { key: 'edge', label: 'Edges' },
  { key: 'number', label: 'Numbers' },
] as const;

type SliderKey = 'roughness' | 'metalness' | 'clearcoat' | 'clearcoatRoughness' | 'bevel' | 'labelSize';

const SLIDER_FIELDS: readonly { key: SliderKey; label: string; min: number; max: number; prefix?: string; percent?: boolean }[] = [
  { key: 'bevel', label: 'Bevel size', min: BEVEL_RANGE.min, max: BEVEL_RANGE.max, prefix: '×' },
  { key: 'roughness', label: 'Roughness', min: 0, max: 1 },
  { key: 'metalness', label: 'Metalness', min: 0, max: 1 },
  { key: 'clearcoat', label: 'Clearcoat', min: 0, max: 1 },
  { key: 'clearcoatRoughness', label: 'Coat roughness', min: 0, max: 1 },
];

export function DieStyleModal({ type, style, onConfirm, onCancel }: DieStyleModalProps) {
  const [draft, setDraft] = useState<DieStyle>(style);
  const [asDefault, setAsDefault] = useState(true);
  const [tab, setTab] = useState<'appearance' | 'values'>('appearance');
  // Raw input text per face; the draft holds the normalized form.
  const [texts, setTexts] = useState<string[]>(() => Array.from({ length: DIE_SIDES[type] }, (_, i) => style.labels[i] ?? ''));
  const editLabels = (next: string[]) => {
    setTexts(next);
    setDraft((d) => ({ ...d, labels: normalizeLabels(type, next) }));
  };
  // Resets only what the open tab shows.
  const reset = () => {
    if (tab === 'values') editLabels(texts.map(() => ''));
    else setDraft((d) => ({ ...defaultStyle(type), labels: d.labels }));
  };
  useEscapeKey(onCancel);
  const sliders = [{ key: 'labelSize' as const, label: 'Label size', ...labelSizeRange(type), percent: true }, ...SLIDER_FIELDS];

  return (
    <div className="result-backdrop style-backdrop" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="result-card style-modal" role="dialog" aria-modal="true" aria-label={`${type} appearance`}>
        <h2 className="style-modal__title">{type} appearance</h2>
        <p className="style-modal__note">Applies to every {type} in play.</p>
        <DiePreview type={type} style={draft} />

        <div className="mode-group style-modal__tabs" role="group" aria-label="Edit">
          {(['appearance', 'values'] as const).map((t) => (
            <button
              key={t}
              type="button"
              className={`mode-group__btn${tab === t ? ' mode-group__btn--active' : ''}`}
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'appearance' ? (
          <>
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
              {sliders.map(({ key, label, min, max, prefix, percent }) => (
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
                    {percent ? `${Math.round(draft[key] * 100)}%` : draft[key].toFixed(2)}
                  </output>
                </label>
              ))}
            </div>

            <label className="style-modal__default">
              <button
                type="button"
                role="switch"
                aria-checked={asDefault}
                className={`switch${asDefault ? ' switch--on' : ''}`}
                onClick={() => setAsDefault((v) => !v)}
              />
              <span>Use as default {type} appearance</span>
            </label>
          </>
        ) : (
          <div className="style-modal__values">
            {texts.map((text, i) => (
              <label
                key={i}
                className={`style-modal__value${i === 0 ? ' style-modal__value--min' : i === texts.length - 1 ? ' style-modal__value--max' : ''}`}
                title={i === 0 ? 'Min face' : i === texts.length - 1 ? 'Max face' : undefined}
              >
                <span>{i + 1}</span>
                <input
                  type="text"
                  value={text}
                  placeholder={String(i + 1)}
                  maxLength={MAX_LABEL_LENGTH}
                  onChange={(e) => editLabels(texts.map((old, j) => (j === i ? e.target.value : old)))}
                />
              </label>
            ))}
          </div>
        )}

        <div className="style-modal__actions">
          <button type="button" className="save-form__btn" onClick={reset}>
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
