import { useState, type FormEvent, type Ref } from 'react';
import { SCENE_IDS, SCENES, type SceneId } from '../engine/config';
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
  scene: SceneId;
  onSceneChange: (scene: SceneId) => void;
  onChange: (type: DieType, delta: 1 | -1) => void;
  onSave: (name: string) => void;
  onCustomize: (type: DieType) => void;
}

export function SettingsPanel({ ref, id, open, config, locked, scene, onSceneChange, onChange, onSave, onCustomize }: SettingsPanelProps) {
  const total = countDice(config);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed);
    setName('');
    setNaming(false);
  };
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
      <label className="settings-scene">
        <span className="settings-scene__label">Scene</span>
        <select
          className="settings-scene__select"
          value={scene}
          disabled={locked}
          onChange={(e) => onSceneChange(e.target.value as SceneId)}
        >
          {SCENE_IDS.map((id) => (
            <option key={id} value={id}>
              {SCENES[id].label}
            </option>
          ))}
        </select>
      </label>
      <ul className="settings-panel__list">
        {DIE_TYPES.map((type) => {
          const count = config[type];
          const canRemove = !locked && count > 0 && total > 1;
          const canAdd = !locked && count < MAX_DICE_PER_TYPE && total < MAX_DICE_TOTAL;
          return (
            <li key={type} className="settings-row">
              <DieChip type={type} />
              <span className="settings-row__label">{type}</span>
              <button
                type="button"
                className="stepper__btn settings-row__style"
                aria-label={`Customize ${type} colours`}
                disabled={locked}
                onClick={() => onCustomize(type)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path
                    fill="currentColor"
                    d="M12 3a9 9 0 0 0 0 18c1.1 0 1.8-.9 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H16a5 5 0 0 0 5-5c0-3.9-4-7-9-7zM6.5 12a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"
                  />
                </svg>
              </button>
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
      {naming ? (
        <form className="save-form" onSubmit={submit}>
          <input
            className="save-form__input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Composition name"
            aria-label="Composition name"
            maxLength={40}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setNaming(false);
                setName('');
              }
            }}
          />
          <button type="submit" className="save-form__btn save-form__btn--primary" disabled={!name.trim()}>
            Save
          </button>
          <button type="button" className="save-form__btn" onClick={() => setNaming(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <button type="button" className="save-composition" onClick={() => setNaming(true)}>
          Save composition
        </button>
      )}
      <p className="settings-panel__note">
        {locked ? 'Locked while the dice are in play.' : 'Changes apply to the next throw.'}
      </p>
    </div>
  );
}
