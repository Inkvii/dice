export type DieType = 'd4' | 'd6' | 'd8' | 'd12' | 'd20';

export const DIE_TYPES: readonly DieType[] = ['d4', 'd6', 'd8', 'd12', 'd20'];

export const DIE_SIDES: Readonly<Record<DieType, number>> = {
  d4: 4,
  d6: 6,
  d8: 8,
  d12: 12,
  d20: 20,
};

/** Base colour per die type (shared by the 3D dice and the UI chips). */
export const DIE_COLORS: Readonly<Record<DieType, string>> = {
  d4: '#18a58c',
  d6: '#c9343c',
  d8: '#2a66cc',
  d12: '#7d44c7',
  d20: '#dd7a12',
};

/** Number of dice per type. */
export type DiceConfig = Record<DieType, number>;

export const MAX_DICE_PER_TYPE = 10;
export const MAX_DICE_TOTAL = 20;

export const DEFAULT_DICE_CONFIG: Readonly<DiceConfig> = {
  d4: 0,
  d6: 0,
  d8: 0,
  d12: 0,
  d20: 1,
};

export interface DieResult {
  /** Stable id of the die within the current set (usable as a React key). */
  id: number;
  type: DieType;
  value: number;
}

export interface RollResult {
  dice: DieResult[];
  total: number;
}

/**
 * idle     – dice are held in hand above the tray, waiting for input
 * shaking  – left button / touch is held, dice follow the pointer
 * rolling  – dice were thrown and are simulated by physics
 * settled  – all dice are at rest and the result has been emitted
 */
export type GamePhase = 'idle' | 'shaking' | 'rolling' | 'settled';

export function countDice(config: DiceConfig): number {
  return DIE_TYPES.reduce((sum, t) => sum + config[t], 0);
}
