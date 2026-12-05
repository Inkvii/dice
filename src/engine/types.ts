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

/** Pastel body colour per die type: light enough to feel soft, dark enough for white numerals. */
export const SURFACE_COLORS: Readonly<Record<DieType, string>> = {
  d4: '#429887',
  d6: '#d0505c',
  d8: '#4e7dd4',
  d12: '#8f64cc',
  d20: '#dd8c37',
};

/** Surface variants: classic body, or the body with its edges recoloured. */
export type DieVariant = 'classic' | 'min' | 'max';

/** Edge look for the min / max variants. `color` paints the edges, `glow` is the slight emissive tint. */
export const EDGE_STYLES = {
  min: { color: '#6e0820', glow: '#a00d2c', glowIntensity: 0.35 },
  max: { color: '#ffc21a', glow: '#ffb400', glowIntensity: 0.5 },
} as const;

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

export type RollMode = 'advantage' | 'classic' | 'disadvantage';

export const ROLL_MODES: readonly RollMode[] = ['advantage', 'classic', 'disadvantage'];

/** Advantage / disadvantage only applies when a single die type is in play. */
export function isSingleType(config: DiceConfig): boolean {
  return DIE_TYPES.filter((t) => config[t] > 0).length === 1;
}

/** Index of the die that counts under the mode (-1 for classic: all dice count). */
export function pickedDieIndex(dice: readonly DieResult[], mode: RollMode): number {
  if (mode === 'classic' || dice.length === 0) return -1;
  let best = 0;
  for (let i = 1; i < dice.length; i++) {
    if (mode === 'advantage' ? dice[i].value > dice[best].value : dice[i].value < dice[best].value) best = i;
  }
  return best;
}

/** One throw remembered for the current session (in memory only). */
export interface HistoryEntry {
  id: number;
  result: RollResult;
  mode: RollMode;
  /** Epoch milliseconds of the roll. */
  timestamp: number;
}

/** A named dice configuration saved by the user (persisted in local storage). */
export interface Composition {
  id: string;
  name: string;
  config: DiceConfig;
}

/** Compact text like "2d6 + 1d20" for a configuration. */
export function describeConfig(config: DiceConfig): string {
  return DIE_TYPES.filter((t) => config[t] > 0)
    .map((t) => `${config[t]}${t}`)
    .join(' + ');
}
