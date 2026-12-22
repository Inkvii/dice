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
  median: number;
  stdDev: number;
  /** Most / least frequent face (first one on ties). */
  hotFace: number;
  coldFace: number;
  /** Longest runs of consecutive dice showing the max face, the min face, or above the fair average. */
  maxStreak: number;
  minStreak: number;
  highStreak: number;
  /** Ongoing run of dice above (+) or below (−) the fair average; 0 right after an exactly average die. */
  currentStreak: number;
  /** Goodness-of-fit against a fair die; null until there are enough rolls for the test to mean anything. */
  fairness: Fairness | null;
}

export interface Fairness {
  /** Probability of a deviation at least this large from a perfectly fair die. */
  pValue: number;
  /** True when the deviation is too large to be plausible luck (p < 0.01). */
  suspicious: boolean;
}

/** Standard normal upper tail, Abramowitz–Stegun 7.1.26 via erfc. */
function normalUpperTail(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erfc = poly * Math.exp(-x * x);
  return z >= 0 ? erfc / 2 : 1 - erfc / 2;
}

/** Upper-tail chi-square probability via the Wilson–Hilferty normal approximation. */
function chiSquarePValue(chi: number, df: number): number {
  const z = (Math.cbrt(chi / df) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df));
  return normalUpperTail(z);
}

function fairnessOf(faces: readonly number[], count: number): Fairness | null {
  const sides = faces.length;
  const expected = count / sides;
  // Rule of thumb: every face should be expected at least 5 times.
  if (expected < 5) return null;
  const chi = faces.reduce((sum, n) => sum + (n - expected) ** 2 / expected, 0);
  const pValue = chiSquarePValue(chi, sides - 1);
  return { pValue, suspicious: pValue < 0.01 };
}

/** Aggregates every die of the history by type. Types that were never rolled are left out. */
export function computeStats(entries: readonly HistoryEntry[]): DieTypeStats[] {
  const stats = new Map<DieType, DieTypeStats>();
  const sums = new Map<DieType, number>();
  const squares = new Map<DieType, number>();
  const runs = new Map<DieType, { max: number; min: number; high: number }>();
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
          median: 0,
          stdDev: 0,
          hotFace: 1,
          coldFace: 1,
          maxStreak: 0,
          minStreak: 0,
          highStreak: 0,
          currentStreak: 0,
          fairness: null,
        };
        stats.set(die.type, s);
        runs.set(die.type, { max: 0, min: 0, high: 0 });
      }
      const run = runs.get(die.type)!;
      s.count++;
      sums.set(die.type, (sums.get(die.type) ?? 0) + die.value);
      squares.set(die.type, (squares.get(die.type) ?? 0) + die.value ** 2);
      if (die.value === sides) s.maxes++;
      if (die.value === 1) s.mins++;
      run.max = die.value === sides ? run.max + 1 : 0;
      run.min = die.value === 1 ? run.min + 1 : 0;
      run.high = die.value > s.expected ? run.high + 1 : 0;
      s.maxStreak = Math.max(s.maxStreak, run.max);
      s.minStreak = Math.max(s.minStreak, run.min);
      s.highStreak = Math.max(s.highStreak, run.high);
      if (die.value > s.expected) s.currentStreak = s.currentStreak > 0 ? s.currentStreak + 1 : 1;
      else if (die.value < s.expected) s.currentStreak = s.currentStreak < 0 ? s.currentStreak - 1 : -1;
      else s.currentStreak = 0;
      if (die.value >= 1 && die.value <= sides) s.faces[die.value - 1]++;
    }
  }
  return DIE_TYPES.filter((t) => stats.has(t)).map((t) => {
    const s = stats.get(t)!;
    s.average = (sums.get(t) ?? 0) / s.count;
    s.stdDev = Math.sqrt(Math.max(0, (squares.get(t) ?? 0) / s.count - s.average ** 2));
    let seen = 0;
    s.median = s.faces.findIndex((n) => (seen += n) >= s.count / 2) + 1;
    // Even count with the middle pair straddling two faces: take their midpoint.
    if (s.count % 2 === 0) {
      let below = 0;
      const lowerIdx = s.faces.findIndex((n) => (below += n) >= s.count / 2);
      if (below === s.count / 2) {
        const upperIdx = s.faces.findIndex((n, i) => i > lowerIdx && n > 0);
        if (upperIdx > 0) s.median = (lowerIdx + 1 + upperIdx + 1) / 2;
      }
    }
    s.hotFace = s.faces.indexOf(Math.max(...s.faces)) + 1;
    s.coldFace = s.faces.indexOf(Math.min(...s.faces)) + 1;
    s.fairness = fairnessOf(s.faces, s.count);
    return s;
  });
}
