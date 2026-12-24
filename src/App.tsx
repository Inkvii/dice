import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { HistoryButton } from './components/HistoryButton';
import { HistoryPanel } from './components/HistoryPanel';
import { CompositionsButton, CompositionsPanel } from './components/CompositionsPanel';
import { DieStyleModal } from './components/DieStyleModal';
import { DiceCanvas } from './components/DiceCanvas';
import { ResultPopup } from './components/ResultPopup';
import { RollModeToggle } from './components/RollModeToggle';
import { SettingsButton } from './components/SettingsButton';
import { SettingsPanel } from './components/SettingsPanel';
import { DEFAULT_SCENE, SCENE_IDS, type SceneId } from './engine/config';
import { saveThrow } from './engine/db';
import { useDiceEngine } from './hooks/useDiceEngine';
import { useCompositions } from './hooks/useCompositions';
import { clearDefaultStyle, isStoredDefault, loadDefaultStyles, saveDefaultStyle } from './hooks/defaultStyles';
import { useEscapeKey } from './hooks/useEscapeKey';
import { useOnClickOutside } from './hooks/useOnClickOutside';
import { useStoredState } from './hooks/useStoredState';
import {
  countDice,
  DEFAULT_DICE_CONFIG,
  DIE_TYPES,
  isSingleType,
  MAX_DICE_PER_TYPE,
  MAX_DICE_TOTAL,
  type DiceConfig,
  type DiceStyles,
  type DieStyle,
  type Composition,
  type DieType,
  type GamePhase,
  type HistoryEntry,
  type RollMode,
} from './engine/types';

const HINTS: Record<GamePhase, string> = {
  idle: 'Press and hold to pick up the dice, shake, then release to throw',
  shaking: 'Shake it… release to throw',
  rolling: 'Rolling…',
  settled: '',
};

const parseBoolean = (raw: string) => raw === 'true';
const parseScene = (raw: string) => SCENE_IDS.find((id) => id === raw) ?? null;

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
  const [styles, setStyles] = useState<DiceStyles>(loadDefaultStyles);
  const [scene, setScene] = useStoredState<SceneId>('dice.scene', DEFAULT_SCENE, parseScene);
  const [styleTarget, setStyleTarget] = useState<DieType | null>(null);

  const [rollMode, setRollMode] = useState<RollMode>('classic');
  // Label dice have no highest or lowest, so (dis)advantage needs numeric ones.
  const canChooseMode =
    isSingleType(config) && countDice(config) > 1 && DIE_TYPES.every((t) => config[t] === 0 || styles[t].labels.length === 0);
  const effectiveMode: RollMode = canChooseMode ? rollMode : 'classic';

  const [panel, setPanel] = useState<'settings' | 'history' | null>(null);
  const settingsOpen = panel === 'settings';
  const historyOpen = panel === 'history';

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [viewed, setViewed] = useState<HistoryEntry | null>(null);
  // A modal covering the scene pauses it (the settled result popup is already static).
  const { phase, result, ready, error, resetToHand } = useDiceEngine(
    canvasRef,
    config,
    styles,
    scene,
    styleTarget !== null || viewed !== null,
  );
  // Saved composition currently in use; cleared as soon as the dice or their styles are edited by hand.
  const [activeComposition, setActiveComposition] = useState<string | null>(null);
  const recorded = useRef<typeof result>(null);
  useEffect(() => {
    if (!result || recorded.current === result) return;
    recorded.current = result;
    const timestamp = Date.now();
    const composition = activeComposition ?? undefined;
    setHistory((h) => [...h, { id: h.length, result, mode: effectiveMode, timestamp, composition }]);
    saveThrow({ id: 0, result, mode: effectiveMode, timestamp, composition }).catch(() => undefined);
  }, [result, effectiveMode, activeComposition]);

  const settingsRef = useRef<HTMLDivElement>(null);
  const gearRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const compositionsId = useId();
  const compositionsRef = useRef<HTMLDivElement>(null);
  // Stays as the user left it, also across reloads, until they press the hide / show button.
  const [compositionsVisible, setCompositionsVisible] = useStoredState('dice.compositionsVisible', true, parseBoolean);
  const [autoHideCompositions, setAutoHideCompositions] = useStoredState('dice.compositionsAutoHide', false, parseBoolean);
  const { compositions, add: addComposition, remove: removeComposition } = useCompositions();
  const historyId = useId();
  const historyRef = useRef<HTMLButtonElement>(null);
  const locked = phase !== 'idle';
  // Lets the user abort a mistaken throw: the dice go back to the hand and nothing is recorded.
  const canStop = phase === 'rolling' || (phase === 'settled' && !result);

  const closeSettings = useCallback((event: PointerEvent) => {
    // The listener runs in the capture phase on document, before the canvas
    // sees the event: stopping it here means a click away only closes the
    // panel and never picks up / throws the dice.
    event.stopPropagation();
    event.preventDefault();
    setPanel(null);
  }, []);
  useOnClickOutside([settingsRef, compositionsRef], closeSettings, panel !== null && !styleTarget);
  useEscapeKey(() => {
    setPanel(null);
    (historyOpen ? historyRef : gearRef).current?.focus();
  }, panel !== null && !result && !viewed && !styleTarget);

  const onChange = useCallback(
    (type: DieType, delta: 1 | -1) => {
      const next = adjustConfig(config, type, delta);
      if (next === config) return;
      setConfig(next);
      setActiveComposition(null);
    },
    [config],
  );

  const applyComposition = useCallback((c: Composition) => {
    setConfig({ ...c.config });
    setStyles(c.styles);
    setActiveComposition(c.name);
  }, []);

  const removeSaved = useCallback(
    (name: string) => {
      removeComposition(name);
      setActiveComposition((active) => (active === name ? null : active));
    },
    [removeComposition],
  );

  const hint = !ready ? (error ? `Could not start: ${error}` : 'Loading physics…') : HINTS[phase];

  return (
    <div className="app">
      <DiceCanvas ref={canvasRef} />

      <div className="overlay">
        <div className="settings" ref={settingsRef}>
          <div className="settings-buttons">
            <HistoryButton
              ref={historyRef}
              open={historyOpen}
              controlsId={historyId}
              onToggle={() => setPanel((p) => (p === 'history' ? null : 'history'))}
            />
            <SettingsButton
              ref={gearRef}
              open={settingsOpen}
              controlsId={panelId}
              onToggle={() => setPanel((p) => (p === 'settings' ? null : 'settings'))}
            />
          </div>
          <div className="settings-panels">
            <SettingsPanel id={panelId} open={settingsOpen} config={config}
              locked={locked}
              scene={scene}
              onSceneChange={setScene}
              onChange={onChange}
              onCustomize={setStyleTarget}
              onSave={(name) => {
                addComposition(name, config, styles);
                setActiveComposition(name);
              }}
            />
            <HistoryPanel
              id={historyId}
              open={historyOpen}
              entries={history}
              onSelect={(entry) => {
                setPanel(null);
                setViewed(entry);
              }}
            />
          </div>
        </div>

        <div className="bottom-right">
          {canChooseMode && (
            <div className="mode-toggle">
              <RollModeToggle mode={effectiveMode} locked={locked} onChange={setRollMode} />
            </div>
          )}
          <CompositionsPanel
            ref={compositionsRef}
            id={compositionsId}
            open={compositionsVisible && compositions.length > 0 && !locked}
            items={compositions}
            locked={locked}
            onApply={(c) => {
              applyComposition(c);
              if (autoHideCompositions) setCompositionsVisible(false);
            }}
            onRemove={removeSaved}
            onHide={() => setCompositionsVisible(false)}
            autoHide={autoHideCompositions}
            onAutoHideChange={setAutoHideCompositions}
          />
          {!compositionsVisible && compositions.length > 0 && !locked && (
            <CompositionsButton controlsId={compositionsId} onShow={() => setCompositionsVisible(true)} />
          )}
        </div>

        {canStop && (
          <button type="button" className="stop-roll" onClick={resetToHand}>
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />
            </svg>
            Stop roll
          </button>
        )}

        {hint && (
          <p className={`hint hint--${phase}`} aria-live="polite">
            {hint}
          </p>
        )}
      </div>

      {styleTarget && (
        <DieStyleModal
          key={styleTarget}
          type={styleTarget}
          style={styles[styleTarget]}
          onCancel={() => setStyleTarget(null)}
          onConfirm={(style: DieStyle, asDefault: boolean) => {
            if (asDefault) saveDefaultStyle(styleTarget, style);
            else if (isStoredDefault(styleTarget, styles[styleTarget])) clearDefaultStyle(styleTarget);
            setStyles((all) => ({ ...all, [styleTarget]: style }));
            setActiveComposition(null);
            setStyleTarget(null);
          }}
        />
      )}
      {viewed && !result && (
        <ResultPopup
          result={viewed.result}
          mode={viewed.mode}
          actionLabel="Close"
          sessionEntries={history}
          composition={viewed.composition}
          onRollAgain={() => setViewed(null)}
          onClose={() => setViewed(null)}
        />
      )}
      {result && <ResultPopup result={result} mode={effectiveMode} sessionEntries={history} composition={history[history.length - 1]?.composition} onRollAgain={resetToHand} onClose={resetToHand} />}
    </div>
  );
}
