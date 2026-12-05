import { useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { DIE_FINISHES, defaultStyle, type DieStyle, type DieType } from '../engine/types';
import { DiePreview } from './DiePreview';

interface DieStyleModalProps {
  type: DieType;
  style: DieStyle;
  onConfirm: (style: DieStyle) => void;
  onCancel: () => void;
}

const COLOR_FIELDS = [
  { key: 'face', label: 'Faces' },
  { key: 'edge', label: 'Edges' },
  { key: 'number', label: 'Numbers' },
] as const;

export function DieStyleModal({ type, style, onConfirm, onCancel }: DieStyleModalProps) {
  const [draft, setDraft] = useState<DieStyle>(style);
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

        <div className="mode-group style-modal__finish" role="group" aria-label="Finish">
          {DIE_FINISHES.map((finish) => (
            <button
              key={finish}
              type="button"
              className={`mode-group__btn${draft.finish === finish ? ' mode-group__btn--active' : ''}`}
              aria-pressed={draft.finish === finish}
              onClick={() => setDraft((d) => ({ ...d, finish }))}
            >
              {finish}
            </button>
          ))}
        </div>

        <div className="style-modal__actions">
          <button type="button" className="save-form__btn" onClick={() => setDraft(defaultStyle(type))}>
            Reset
          </button>
          <span className="style-modal__spacer" />
          <button type="button" className="save-form__btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="save-form__btn save-form__btn--primary" onClick={() => onConfirm(draft)}>
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
