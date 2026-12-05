import type { Ref } from 'react';
import { DieChip } from './DieChip';
import {
  countDice,
  DIE_TYPES,
  MAX_DICE_PER_TYPE,
  MAX_DICE_TOTAL,
  type DiceConfig,
  type DieType,
} from '../engine/types';

interface SettingsPanelProps {
  ref?: Ref<HTMLDivElement>;
  id: string;
  open: boolean;
  config: DiceConfig;
  /** True while dice are shaking / rolling / showing a result. */
  locked: boolean;
  onChange: (type: DieType, delta: 1 | -1) => void;
}

export function SettingsPanel({ ref, id, open, config, locked, onChange }: SettingsPanelProps) {
  const total = countDice(config);
  return (
    <div
      ref={ref}
      id={id}
      className={`settings-panel${open ? ' settings-panel--open' : ''}`}
      role="group"
      aria-labelledby={`${id}-title`}
      inert={!open}
    >
      <div className="settings-panel__header">
        <h2 id={`${id}-title`} className="settings-panel__title">
          Dice
        </h2>
        <span className="settings-panel__total" aria-live="polite">
          {total} / {MAX_DICE_TOTAL}
        </span>
      </div>
      <ul className="settings-panel__list">
        {DIE_TYPES.map((type) => {
          const count = config[type];
          const canRemove = !locked && count > 0 && total > 1;
          const canAdd = !locked && count < MAX_DICE_PER_TYPE && total < MAX_DICE_TOTAL;
          return (
            <li key={type} className="settings-row">
              <DieChip type={type} />
              <span className="settings-row__label">{type}</span>
              <div className="stepper">
                <button
                  type="button"
                  className="stepper__btn"
                  aria-label={`Remove one ${type}`}
                  disabled={!canRemove}
                  onClick={() => onChange(type, -1)}
                >
                  −
                </button>
                <output className="stepper__value" aria-label={`${type} count`}>
                  {count}
                </output>
                <button
                  type="button"
                  className="stepper__btn"
                  aria-label={`Add one ${type}`}
                  disabled={!canAdd}
                  onClick={() => onChange(type, 1)}
                >
                  +
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="settings-panel__note">
        {locked ? 'Locked while the dice are in play.' : 'Changes apply to the next throw.'}
      </p>
    </div>
  );
}
