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
  /** Name of the saved composition that was in use; absent for ad-hoc dice sets. */
  composition?: string;
}

/** A named dice configuration saved by the user (persisted in local storage). */
export interface Composition {
  /** Unique; doubles as the storage key, so saving an existing name replaces it. */
  name: string;
  config: DiceConfig;
  styles: DiceStyles;
}

/** Compact text like "2d6 + 1d20" for a configuration. */
export function describeConfig(config: DiceConfig): string {
  return DIE_TYPES.filter((t) => config[t] > 0)
    .map((t) => `${config[t]}${t}`)
    .join(' + ');
}

/** Physical material parameters (all 0..1) used by the dice shader. */
export interface DieSurface {
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
}

export const SURFACE_KEYS = ['roughness', 'metalness', 'clearcoat', 'clearcoatRoughness'] as const;

export const DEFAULT_SURFACE: Readonly<DieSurface> = {
  roughness: 0.32,
  metalness: 0,
  clearcoat: 0.7,
  clearcoatRoughness: 0.18,
};

/** Surfaces of the former matte / glossy / metallic presets, used to migrate saved data. */
const LEGACY_FINISHES: Record<string, DieSurface> = {
  matte: { roughness: 0.85, metalness: 0, clearcoat: 0, clearcoatRoughness: 0.5 },
  glossy: DEFAULT_SURFACE,
  metallic: { roughness: 0.3, metalness: 0.65, clearcoat: 0.3, clearcoatRoughness: 0.25 },
};

/** Look shared by every die of one type. */
/** Bevel size is a multiplier of each die type's default chamfer (1 = default). */
export const BEVEL_RANGE = { min: 0, max: 2, default: 1 } as const;

export interface DieStyle extends DieSurface {
  /** Multiplier of the default bevel (chamfer) width. */
  bevel: number;
  /** Colour of the flat faces. */
  face: string;
  /** Colour of the bevels and the thin rim around each face. */
  edge: string;
  /** Colour of the numerals. */
  number: string;
}

export type DiceStyles = Record<DieType, DieStyle>;

const BUILT_IN_STYLES: Record<DieType, DieStyle> = {
  d4: { face: '#ffc64d', edge: '#ffc766', number: '#000000', bevel: 2, roughness: 0, metalness: 1, clearcoat: 1, clearcoatRoughness: 1 },
  d6: { face: '#ffffff', edge: '#ffffff', number: '#000000', bevel: 1.4, roughness: 0.19, metalness: 1, clearcoat: 1, clearcoatRoughness: 0 },
  d8: { face: '#254279', edge: '#214582', number: '#ffffff', bevel: 0.33, roughness: 1, metalness: 0.24, clearcoat: 0.23, clearcoatRoughness: 0.74 },
  d12: { face: '#7a0000', edge: '#940000', number: '#ffffff', bevel: 1.32, roughness: 0.32, metalness: 0.66, clearcoat: 0.26, clearcoatRoughness: 0.18 },
  d20: { face: '#c78800', edge: '#a87b00', number: '#ffffff', bevel: 0.42, roughness: 0.21, metalness: 0.69, clearcoat: 0.41, clearcoatRoughness: 0.18 },
};

export function defaultStyle(type: DieType): DieStyle {
  return { ...BUILT_IN_STYLES[type] };
}

export function defaultStyles(): DiceStyles {
  return Object.fromEntries(DIE_TYPES.map((t) => [t, defaultStyle(t)])) as DiceStyles;
}

export function sameStyle(a: DieStyle, b: DieStyle): boolean {
  return a.face === b.face && a.edge === b.edge && a.number === b.number && a.bevel === b.bevel && SURFACE_KEYS.every((k) => a[k] === b[k]);
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Reads styles from untrusted data (local storage); anything invalid falls back to the default. */
export function parseStyles(value: unknown): DiceStyles {
  const result = defaultStyles();
  if (typeof value !== 'object' || value === null) return result;
  for (const type of DIE_TYPES) {
    const raw = (value as Record<string, unknown>)[type];
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    const color = (v: unknown, fallback: string) => (typeof v === 'string' && HEX_COLOR.test(v) ? v : fallback);
    const base = result[type];
    const legacy = typeof r.finish === 'string' ? LEGACY_FINISHES[r.finish] : undefined;
    const surface: DieSurface = { ...DEFAULT_SURFACE };
    for (const k of SURFACE_KEYS) {
      const v = r[k];
      surface[k] = typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : (legacy?.[k] ?? base[k]);
    }
    result[type] = {
      face: color(r.face, base.face),
      edge: color(r.edge, base.edge),
      number: color(r.number, base.number),
      ...surface,
      bevel:
        typeof r.bevel === 'number' && Number.isFinite(r.bevel)
          ? Math.min(BEVEL_RANGE.max, Math.max(BEVEL_RANGE.min, r.bevel))
          : base.bevel,
    };
  }
  return result;
}

function isValidConfig(value: unknown): value is DiceConfig {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  const ok = DIE_TYPES.every(
    (t) => Number.isInteger(c[t]) && (c[t] as number) >= 0 && (c[t] as number) <= MAX_DICE_PER_TYPE,
  );
  if (!ok) return false;
  const total = countDice(value as DiceConfig);
  return total >= 1 && total <= MAX_DICE_TOTAL;
}

/** Reads a composition from untrusted data (storage); returns null when it is unusable. */
export function parseComposition(value: unknown): Composition | null {
  if (typeof value !== 'object' || value === null) return null;
  const c = value as Record<string, unknown>;
  if (typeof c.name !== 'string' || c.name === '' || !isValidConfig(c.config)) return null;
  return { name: c.name, config: { ...c.config }, styles: parseStyles(c.styles) };
}
