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
}

export function CompositionsPanel({ ref, id, open, items, locked, onApply, onRemove }: CompositionsPanelProps) {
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
        <span className="settings-panel__total">{items.length}</span>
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
                  ×
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
