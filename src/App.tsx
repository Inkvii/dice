import { useCallback, useId, useRef, useState } from 'react';
import { DiceCanvas } from './components/DiceCanvas';
import { ResultPopup } from './components/ResultPopup';
import { RollModeToggle } from './components/RollModeToggle';
import { SettingsButton } from './components/SettingsButton';
import { SettingsPanel } from './components/SettingsPanel';
import { useDiceEngine } from './hooks/useDiceEngine';
import { useEscapeKey } from './hooks/useEscapeKey';
import { useOnClickOutside } from './hooks/useOnClickOutside';
import {
  countDice,
  DEFAULT_DICE_CONFIG,
  isSingleType,
  MAX_DICE_PER_TYPE,
  MAX_DICE_TOTAL,
  type DiceConfig,
  type DieType,
  type GamePhase,
  type RollMode,
} from './engine/types';

const HINTS: Record<GamePhase, string> = {
  idle: 'Press and hold to pick up the dice, shake, then release to throw',
  shaking: 'Shake it… release to throw',
  rolling: 'Rolling…',
  settled: '',
};

/** Applies a +1 / −1 change while respecting the per-type, total and minimum limits. */
function adjustConfig(config: DiceConfig, type: DieType, delta: 1 | -1): DiceConfig {
  const next = config[type] + delta;
  const total = countDice(config) + delta;
  if (next < 0 || next > MAX_DICE_PER_TYPE || total < 1 || total > MAX_DICE_TOTAL) return config;
  return { ...config, [type]: next };
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [config, setConfig] = useState<DiceConfig>(() => ({ ...DEFAULT_DICE_CONFIG }));
  const { phase, result, ready, error, resetToHand } = useDiceEngine(canvasRef, config);

  const [rollMode, setRollMode] = useState<RollMode>('classic');
  const effectiveMode: RollMode = isSingleType(config) ? rollMode : 'classic';

  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);
  const gearRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const locked = phase !== 'idle';

  const closeSettings = useCallback((event: PointerEvent) => {
    // The listener runs in the capture phase on document, before the canvas
    // sees the event: stopping it here means a click away only closes the
    // panel and never picks up / throws the dice.
    event.stopPropagation();
    event.preventDefault();
    setSettingsOpen(false);
  }, []);
  useOnClickOutside([settingsRef], closeSettings, settingsOpen);
  useEscapeKey(() => {
    setSettingsOpen(false);
    gearRef.current?.focus();
  }, settingsOpen && !result);

  const onChange = useCallback((type: DieType, delta: 1 | -1) => {
    setConfig((c) => adjustConfig(c, type, delta));
  }, []);

  const hint = !ready ? (error ? `Could not start: ${error}` : 'Loading physics…') : HINTS[phase];

  return (
    <div className="app">
      <DiceCanvas ref={canvasRef} />

      <div className="overlay">
        <div className="settings" ref={settingsRef}>
          <SettingsButton
            ref={gearRef}
            open={settingsOpen}
            controlsId={panelId}
            onToggle={() => setSettingsOpen((o) => !o)}
          />
          <SettingsPanel id={panelId} open={settingsOpen} config={config}
            locked={locked}
            onChange={onChange}
          />
        </div>

        {isSingleType(config) && (
          <div className="mode-toggle">
            <RollModeToggle mode={effectiveMode} locked={locked} onChange={setRollMode} />
          </div>
        )}

        {hint && (
          <p className={`hint hint--${phase}`} aria-live="polite">
            {hint}
          </p>
        )}
      </div>

      {result && <ResultPopup result={result} mode={effectiveMode} onRollAgain={resetToHand} onClose={resetToHand} />}
    </div>
  );
}
