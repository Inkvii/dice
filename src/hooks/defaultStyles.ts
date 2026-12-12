import {
  defaultStyle,
  defaultStyles,
  DIE_TYPES,
  parseStyles,
  sameStyle,
  type DiceStyles,
  type DieStyle,
  type DieType,
} from '../engine/types';

const keyFor = (type: DieType) => `dice.defaultStyle.${type}`;

/** Reads the saved default appearance of every die type; missing or invalid entries use the built-in look. */
export function loadDefaultStyles(): DiceStyles {
  const styles = defaultStyles();
  for (const type of DIE_TYPES) {
    try {
      const raw = localStorage.getItem(keyFor(type));
      if (raw) styles[type] = parseStyles({ [type]: JSON.parse(raw) })[type];
    } catch {
      // Storage unavailable or corrupt entry: keep the built-in look.
    }
  }
  return styles;
}

/** Stores the style as the die type's default (the built-in look just removes the entry). */
export function saveDefaultStyle(type: DieType, style: DieStyle): void {
  try {
    if (sameStyle(style, defaultStyle(type))) localStorage.removeItem(keyFor(type));
    else localStorage.setItem(keyFor(type), JSON.stringify(style));
  } catch {
    // Storage unavailable or full: the style still applies for this session.
  }
}

/** True when `style` is exactly the default currently stored for the die type. */
export function isStoredDefault(type: DieType, style: DieStyle): boolean {
  try {
    const raw = localStorage.getItem(keyFor(type));
    return raw !== null && sameStyle(parseStyles({ [type]: JSON.parse(raw) })[type], style);
  } catch {
    return false;
  }
}

/** Removes the stored default so the die type uses the built-in look again. */
export function clearDefaultStyle(type: DieType): void {
  try {
    localStorage.removeItem(keyFor(type));
  } catch {
    // Storage unavailable: nothing to clear.
  }
}
