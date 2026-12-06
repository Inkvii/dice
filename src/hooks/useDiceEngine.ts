import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { SceneId } from '../engine/config';
import { DiceEngine } from '../engine/DiceEngine';
import type { DiceConfig, DiceStyles, GamePhase, RollResult } from '../engine/types';

export interface DiceEngineState {
  /** Current game phase (only changes on phase transitions, never per frame). */
  phase: GamePhase;
  /** Result of the last roll, set when the engine emits rollComplete. */
  result: RollResult | null;
  /** True once Rapier and the renderer are initialised. */
  ready: boolean;
  error: string | null;
  /** Returns the dice to the hand (dismisses the current result). */
  resetToHand: () => void;
}

/**
 * Creates the DiceEngine for the given canvas, keeps React informed about
 * phase changes and results, and disposes it on unmount.
 *
 * StrictMode safe: the engine defers all GPU / DOM work until Rapier is
 * initialised and `dispose()` is idempotent, so the mount → unmount → mount
 * sequence in development leaves exactly one renderer, loop and set of
 * listeners.
 */
export function useDiceEngine(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  config: DiceConfig,
  styles: DiceStyles,
  scene: SceneId,
  /** Stops simulating / rendering while the scene is covered (e.g. by a modal). */
  paused = false,
): DiceEngineState {
  const engineRef = useRef<DiceEngine | null>(null);
  const [phase, setPhase] = useState<GamePhase>('idle');
  const [result, setResult] = useState<RollResult | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new DiceEngine(canvas);
    engineRef.current = engine;
    let active = true;

    const offPhase = engine.on('phaseChange', (p) => {
      setPhase(p);
      if (p === 'idle') setResult(null);
    });
    const offRoll = engine.on('rollComplete', (r) => setResult(r));

    engine.init().then(
      () => {
        if (active) setReady(true);
      },
      (e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      },
    );

    return () => {
      active = false;
      offPhase();
      offRoll();
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
      setReady(false);
    };
  }, [canvasRef]);

  // Runs after the creation effect on mount (and on StrictMode re-mount), then
  // pushes every config change into the existing engine; it is never recreated.
  useEffect(() => {
    engineRef.current?.setDiceConfig(config);
  }, [config]);

  useEffect(() => {
    engineRef.current?.setDiceStyles(styles);
  }, [styles]);

  useEffect(() => {
    engineRef.current?.setScene(scene);
  }, [scene, ready]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused, ready]);

  const resetToHand = useCallback(() => {
    engineRef.current?.resetToHand();
  }, []);

  return { phase, result, ready, error, resetToHand };
}
