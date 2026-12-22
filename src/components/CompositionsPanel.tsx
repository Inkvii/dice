import { useState, type Ref } from 'react';
import { describeConfig, type Composition } from '../engine/types';

interface CompositionsPanelProps {
  ref?: Ref<HTMLDivElement>;
  id: string;
  open: boolean;
  items: readonly Composition[];
  locked: boolean;
  onApply: (composition: Composition) => void;
  onRemove: (name: string) => void;
  onHide: () => void;
  autoHide: boolean;
  onAutoHideChange: (value: boolean) => void;
}

interface CompositionsButtonProps {
  controlsId: string;
  onShow: () => void;
}

/** Floating button (bottom-right) that re-opens the hidden compositions panel. */
export function CompositionsButton({ controlsId, onShow }: CompositionsButtonProps) {
  return (
    <button
      type="button"
      className="settings-button compositions-button"
      aria-label="Show compositions"
      aria-expanded={false}
      aria-controls={controlsId}
      onClick={onShow}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="12" height="12" x="2" y="10" rx="2" ry="2" />
          <path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6" />
          <path d="M6 18h.01" />
          <path d="M10 14h.01" />
          <path d="M15 6h.01" />
          <path d="M18 9h.01" />
        </g>
      </svg>
    </button>
  );
}

export function CompositionsPanel({ ref, id, open, items, locked, onApply, onRemove, onHide, autoHide, onAutoHideChange }: CompositionsPanelProps) {
  const [confirmingName, setConfirmingName] = useState<string | null>(null);

  return (
    <div
      ref={ref}
      id={id}
      className={`settings-panel compositions-panel${open ? ' settings-panel--open' : ''}`}
      role="group"
      aria-labelledby={`${id}-title`}
      inert={!open}
    >
      <div className="settings-panel__header">
        <h2 id={`${id}-title`} className="settings-panel__title">
          Compositions
        </h2>
        <div className="compositions-panel__actions">
          <label className="switch-label" title="Hide panel after selecting a composition">
            <span className="switch-label__text">Auto-hide</span>
            <button
              type="button"
              role="switch"
              aria-checked={autoHide}
              className={`switch${autoHide ? ' switch--on' : ''}`}
              onClick={() => onAutoHideChange(!autoHide)}
            />
          </label>
          <button type="button" className="composition-item__remove compositions-panel__hide" aria-label="Hide compositions" onClick={onHide}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m14 10 7-7" />
                <path d="M20 10h-6V4" />
                <path d="m3 21 7-7" />
                <path d="M4 14h6v6" />
              </g>
            </svg>
          </button>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="settings-panel__note">No saved compositions yet.</p>
      ) : (
        <ul className="settings-panel__list history-list">
          {items.map((item) =>
            confirmingName === item.name ? (
              <li key={item.name} className="composition-item composition-item--confirm">
                <span className="composition-item__question">Delete “{item.name}”?</span>
                <button
                  type="button"
                  className="composition-item__btn composition-item__btn--danger"
                  onClick={() => {
                    setConfirmingName(null);
                    onRemove(item.name);
                  }}
                >
                  Delete
                </button>
                <button type="button" className="composition-item__btn" onClick={() => setConfirmingName(null)}>
                  Cancel
                </button>
              </li>
            ) : (
              <li key={item.name} className="composition-item">
                <button
                  type="button"
                  className="composition-item__apply"
                  disabled={locked}
                  onClick={() => onApply(item)}
                >
                  <span className="composition-item__name">{item.name}</span>
                  <span className="composition-item__dice">{describeConfig(item.config)}</span>
                </button>
                <button
                  type="button"
                  className="composition-item__remove"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => setConfirmingName(item.name)}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                  </svg>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
