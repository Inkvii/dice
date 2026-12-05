import { useCallback, useEffect, useState } from 'react';
import {
  countDice,
  DIE_TYPES,
  MAX_DICE_PER_TYPE,
  MAX_DICE_TOTAL,
  type Composition,
  parseStyles,
  type DiceConfig,
  type DiceStyles,
} from '../engine/types';

const STORAGE_KEY = 'dice.compositions';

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

function load(): Composition[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c) => typeof c?.id === 'string' && typeof c?.name === 'string' && isValidConfig(c?.config))
      .map((c) => ({ id: c.id, name: c.name, config: c.config, styles: parseStyles(c.styles) }));
  } catch {
    return [];
  }
}

export function useCompositions() {
  const [compositions, setCompositions] = useState<Composition[]>(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compositions));
    } catch {
      // Storage unavailable or full: keep working in memory.
    }
  }, [compositions]);

  const add = useCallback((name: string, config: DiceConfig, styles: DiceStyles) => {
    setCompositions((list) => [
      ...list,
      { id: crypto.randomUUID(), name, config: { ...config }, styles: parseStyles(styles) },
    ]);
  }, []);

  const remove = useCallback((id: string) => {
    setCompositions((list) => list.filter((c) => c.id !== id));
  }, []);

  return { compositions, add, remove };
}
