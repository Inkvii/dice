import { ROLL_MODES, type RollMode } from '../engine/types';

interface RollModeToggleProps {
  mode: RollMode;
  locked: boolean;
  onChange: (mode: RollMode) => void;
}

export function RollModeToggle({ mode, locked, onChange }: RollModeToggleProps) {
  return (
    <div className="mode-group" role="group" aria-label="Roll mode">
      {ROLL_MODES.map((m) => (
        <button
          key={m}
          type="button"
          className={`mode-group__btn${mode === m ? ' mode-group__btn--active' : ''}`}
          aria-pressed={mode === m}
          disabled={locked}
          onClick={() => onChange(m)}
        >
          {m}
        </button>
      ))}
    </div>
  );
}
