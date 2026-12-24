import { DIE_SIDES, DIE_TYPES, dieCategory, dieText, dieValue, pickedDieIndex, type DieCategory, type DieType, type HistoryEntry, type RollMode } from './types';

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
  /** How often each face came up, by face index. */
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

/** Aggregates every numeric die of the history by type. Types that were never rolled are left out. */
export function computeStats(entries: readonly HistoryEntry[]): DieTypeStats[] {
  const stats = new Map<DieType, DieTypeStats>();
  const sums = new Map<DieType, number>();
  const squares = new Map<DieType, number>();
  const runs = new Map<DieType, { max: number; min: number; high: number }>();
  for (const entry of entries) {
    for (const die of entry.result.dice) {
      // Categorical faces have no order or average, so none of these numbers apply.
      if (dieCategory(die) !== 'numeric') continue;
      const value = dieValue(die);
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
      sums.set(die.type, (sums.get(die.type) ?? 0) + value);
      squares.set(die.type, (squares.get(die.type) ?? 0) + value ** 2);
      if (value === sides) s.maxes++;
      if (value === 1) s.mins++;
      run.max = value === sides ? run.max + 1 : 0;
      run.min = value === 1 ? run.min + 1 : 0;
      run.high = value > s.expected ? run.high + 1 : 0;
      s.maxStreak = Math.max(s.maxStreak, run.max);
      s.minStreak = Math.max(s.minStreak, run.min);
      s.highStreak = Math.max(s.highStreak, run.high);
      if (value > s.expected) s.currentStreak = s.currentStreak > 0 ? s.currentStreak + 1 : 1;
      else if (value < s.expected) s.currentStreak = s.currentStreak < 0 ? s.currentStreak - 1 : -1;
      else s.currentStreak = 0;
      if (die.face >= 0 && die.face < sides) s.faces[die.face]++;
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

/** Identifies the dice set of a throw (e.g. 2×d6 + 1×d20), ignoring roll mode. */
export function compositionKey(entry: HistoryEntry): string {
  // Label dice are counted apart: a set with them must not mix into the totals of a numeric one.
  const count = (t: DieType, category: DieCategory) =>
    entry.result.dice.filter((d) => d.type === t && dieCategory(d) === category).length;
  return DIE_TYPES.map((t) => `${count(t, 'numeric')}/${count(t, 'categorical')}`).join(',');
}

/** Groups throws by saved composition name when there is one, else by the plain dice set; ignores roll mode. */
export function groupKey(entry: HistoryEntry): string {
  const dice = compositionKey(entry);
  return entry.composition === undefined ? `d:${dice}` : `n:${entry.composition}|${dice}`;
}

/** The number the player saw as the result of a throw: the picked die under (dis)advantage, else the sum. */
export function entryValue(entry: HistoryEntry): number {
  const index = pickedDieIndex(entry.result.dice, entry.mode);
  const picked = entry.result.dice[index];
  return picked ? dieValue(picked) : entry.result.total;
}

/** `entryValue` as text; a throw of label dice only has no number, so it lists the labels. */
export function entryText(entry: HistoryEntry): string {
  const { dice } = entry.result;
  return dice.every((d) => dieCategory(d) === 'categorical') ? dice.map(dieText).join(', ') : String(entryValue(entry));
}

/** A dice set together with the roll mode it was thrown in, e.g. "1d20 + 2d6" or "2d20 · adv". */
export function setKey(entry: HistoryEntry): string {
  return `${groupKey(entry)}|${entry.mode}`;
}

/** Plain description of the dice, e.g. "1d6 + 1d20". */
export function diceLabel(entry: HistoryEntry): string {
  return DIE_TYPES.map((t) => ({ t, n: entry.result.dice.filter((d) => d.type === t).length }))
    .filter((x) => x.n > 0)
    .map((x) => `${x.n}${x.t}`)
    .join(' + ');
}

/** The composition's name when it has one, else its dice, plus the roll mode when not classic. */
export function setLabel(entry: HistoryEntry): string {
  const dice = entry.composition ?? diceLabel(entry);
  return entry.mode === 'classic' ? dice : `${dice} · ${entry.mode === 'advantage' ? 'adv' : 'dis'}`;
}

export interface TotalBucket {
  from: number;
  to: number;
  count: number;
}

/** Statistics of the shown result of one dice set (all throws must share the set and roll mode). */
export interface TotalStats {
  label: string;
  count: number;
  average: number;
  /** Mean of a perfectly fair throw of this set. */
  expected: number;
  lowest: number;
  highest: number;
  /** Smallest / largest result that is possible at all. */
  possibleMin: number;
  possibleMax: number;
  median: number;
  stdDev: number;
  /** Throws that hit the theoretical minimum / maximum. */
  atMin: number;
  atMax: number;
  buckets: TotalBucket[];
}

/** Expected value of the highest of n fair s-sided dice. */
function expectedHighest(n: number, s: number): number {
  let e = 0;
  for (let k = 1; k <= s; k++) e += k * ((k / s) ** n - ((k - 1) / s) ** n);
  return e;
}

/** One bar per possible result up to this many; wider ranges are grouped. */
const MAX_BUCKETS = 60;

export function computeTotalStats(entries: readonly HistoryEntry[]): TotalStats | null {
  if (entries.length === 0) return null;
  const first = entries[0];
  const mode: RollMode = first.mode;
  const numeric = first.result.dice.filter((d) => dieCategory(d) === 'numeric');
  if (numeric.length === 0) return null;
  const counts = DIE_TYPES.map((t) => ({ t, n: numeric.filter((d) => d.type === t).length })).filter((x) => x.n > 0);
  let possibleMin: number;
  let possibleMax: number;
  let expected: number;
  if (mode === 'classic') {
    possibleMin = counts.reduce((a, x) => a + x.n, 0);
    possibleMax = counts.reduce((a, x) => a + x.n * DIE_SIDES[x.t], 0);
    expected = counts.reduce((a, x) => a + (x.n * (DIE_SIDES[x.t] + 1)) / 2, 0);
  } else {
    // Advantage / disadvantage only exists for a single die type.
    const { t, n } = counts[0];
    const sides = DIE_SIDES[t];
    possibleMin = 1;
    possibleMax = sides;
    const high = expectedHighest(n, sides);
    expected = mode === 'advantage' ? high : sides + 1 - high;
  }

  const values = entries.map(entryValue).sort((a, b) => a - b);
  const count = values.length;
  const sum = values.reduce((a, v) => a + v, 0);
  const average = sum / count;
  const mid = count >> 1;
  const median = count % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  const variance = values.reduce((a, v) => a + (v - average) ** 2, 0) / count;

  const range = possibleMax - possibleMin + 1;
  const width = Math.max(1, Math.ceil(range / MAX_BUCKETS));
  const buckets: TotalBucket[] = [];
  for (let from = possibleMin; from <= possibleMax; from += width) {
    buckets.push({ from, to: Math.min(from + width - 1, possibleMax), count: 0 });
  }
  for (const v of values) buckets[Math.min(Math.floor((v - possibleMin) / width), buckets.length - 1)].count++;

  return {
    label: setLabel(first),
    count,
    average,
    expected,
    lowest: values[0],
    highest: values[count - 1],
    possibleMin,
    possibleMax,
    median,
    stdDev: Math.sqrt(variance),
    atMin: values.filter((v) => v === possibleMin).length,
    atMax: values.filter((v) => v === possibleMax).length,
    buckets,
  };
}
