import { DIE_SIDES, DIE_TYPES, type DieType, type HistoryEntry } from './types';

export interface DieTypeStats {
  type: DieType;
  /** Number of individual dice rolled. */
  count: number;
  average: number;
  /** Average of a fair die of this type, for comparison. */
  expected: number;
  /** Dice that showed the highest / lowest face. */
  maxes: number;
  mins: number;
  /** How often each face came up; index 0 is face 1. */
  faces: number[];
}

/** Aggregates every die of the history by type. Types that were never rolled are left out. */
export function computeStats(entries: readonly HistoryEntry[]): DieTypeStats[] {
  const stats = new Map<DieType, DieTypeStats>();
  const sums = new Map<DieType, number>();
  for (const entry of entries) {
    for (const die of entry.result.dice) {
      const sides = DIE_SIDES[die.type];
      let s = stats.get(die.type);
      if (!s) {
        s = {
          type: die.type,
          count: 0,
          average: 0,
          expected: (sides + 1) / 2,
          maxes: 0,
          mins: 0,
          faces: new Array<number>(sides).fill(0),
        };
        stats.set(die.type, s);
      }
      s.count++;
      sums.set(die.type, (sums.get(die.type) ?? 0) + die.value);
      if (die.value === sides) s.maxes++;
      if (die.value === 1) s.mins++;
      if (die.value >= 1 && die.value <= sides) s.faces[die.value - 1]++;
    }
  }
  return DIE_TYPES.filter((t) => stats.has(t)).map((t) => {
    const s = stats.get(t)!;
    s.average = (sums.get(t) ?? 0) / s.count;
    return s;
  });
}
