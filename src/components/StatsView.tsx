import { useState } from 'react';
import type { DieTypeStats, TotalStats } from '../engine/stats';
import type { DieType } from '../engine/types';

interface StatsViewProps {
  stats: readonly DieTypeStats[];
  /** Shown under the chart, e.g. which throws the numbers cover. */
  scopeNote: string;
  /** Result statistics of the whole dice set; adds a "Total" entry to the picker. */
  total?: TotalStats | null;
}

type PickKey = DieType | 'total';

function TotalBody({ t, scopeNote }: { t: TotalStats; scopeNote: string }) {
  const tallest = Math.max(...t.buckets.map((b) => b.count), 1);
  const pct = (n: number) => `${Math.round((n / t.count) * 100)}%`;
  const fixed = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  return (
    <>
      <dl className="stats__grid">
        <div>
          <dt>Rolled</dt>
          <dd>{t.count}</dd>
        </div>
        <div>
          <dt>Average</dt>
          <dd>
            {t.average.toFixed(1)}
            <span className="stats__sub"> / {t.expected.toFixed(1)}</span>
          </dd>
        </div>
        <div>
          <dt>Lowest</dt>
          <dd>{t.lowest}</dd>
        </div>
        <div>
          <dt>Highest</dt>
          <dd>{t.highest}</dd>
        </div>
      </dl>
      <dl className="stats__grid">
        <div>
          <dt>Median</dt>
          <dd>{fixed(t.median)}</dd>
        </div>
        <div>
          <dt>Std dev</dt>
          <dd>{t.stdDev.toFixed(1)}</dd>
        </div>
        <div>
          <dt>Possible</dt>
          <dd>
            {t.possibleMin}–{t.possibleMax}
          </dd>
        </div>
        <div>
          <dt>At {t.possibleMax}</dt>
          <dd>
            {t.atMax}
            <span className="stats__sub"> {pct(t.atMax)}</span>
          </dd>
        </div>
      </dl>
      <div className="stats__bars" role="img" aria-label={`Distribution of ${t.label} results`}>
        {t.buckets.map((b, i) => {
          const name = b.from === b.to ? String(b.from) : `${b.from}–${b.to}`;
          const last = t.buckets.length - 1;
          // Label the first and last bar (the possible min and max) and a few in between.
          const step = Math.ceil(t.buckets.length / 8);
          const label = i === 0 ? b.from : i === last ? b.to : i % step === 0 && last - i >= step / 2 ? b.from : null;
          return (
            <div key={b.from} className="stats__bar" title={`${name}: ${b.count}`}>
              <div className="stats__fill" style={{ height: `${(b.count / tallest) * 100}%` }} />
              <span className="stats__face">{label}</span>
            </div>
          );
        })}
      </div>
      <p className="settings-panel__note">
        Average is shown against a fair throw of this set. {scopeNote}
      </p>
    </>
  );
}

/** Full statistics for one die type at a time, with a picker when several types were rolled. */
export function StatsView({ stats: all, scopeNote, total }: StatsViewProps) {
  const [picked, setPicked] = useState<PickKey | null>(null);
  const current: PickKey = picked === 'total' && total ? 'total' : (all.find((x) => x.type === picked)?.type ?? (total ? 'total' : all[0].type));
  const picker = (
    <div className="mode-group" role="group" aria-label="Statistics for">
      {[...(total ? (['total'] as const) : []), ...all.map((x) => x.type)].map((p) => (
        <button
          key={p}
          type="button"
          className={`mode-group__btn${p === current ? ' mode-group__btn--active' : ''}`}
          aria-pressed={p === current}
          onClick={() => setPicked(p)}
        >
          {p}
        </button>
      ))}
    </div>
  );
  if (current === 'total' && total) {
    return (
      <div className="stats">
        {picker}
        <TotalBody t={total} scopeNote={scopeNote} />
      </div>
    );
  }
  const s = all.find((x) => x.type === current) ?? all[0];
  const tallest = Math.max(...s.faces, 1);
  const pct = (n: number) => `${Math.round((n / s.count) * 100)}%`;
  const nat = s.type === 'd20';
  const streak = s.currentStreak === 0 ? '–' : `${Math.abs(s.currentStreak)} ${s.currentStreak > 0 ? 'high' : 'low'}`;
  const fairness = s.fairness
    ? s.fairness.suspicious
      ? `Unlikely to be fair (p = ${s.fairness.pValue.toFixed(3)}).`
      : `Consistent with a fair die (p = ${s.fairness.pValue.toFixed(2)}).`
    : `Fairness check needs about ${s.faces.length * 5} rolls.`;
  return (
    <div className="stats">
      {picker}
      <dl className="stats__grid">
        <div>
          <dt>Rolled</dt>
          <dd>{s.count}</dd>
        </div>
        <div>
          <dt>Average</dt>
          <dd>
            {s.average.toFixed(1)}
            <span className="stats__sub"> / {s.expected.toFixed(1)}</span>
          </dd>
        </div>
        <div>
          <dt>{nat ? 'Nat 20' : 'Max'}</dt>
          <dd>
            {s.maxes}
            <span className="stats__sub"> {pct(s.maxes)}</span>
          </dd>
        </div>
        <div>
          <dt>{nat ? 'Nat 1' : 'Min'}</dt>
          <dd>
            {s.mins}
            <span className="stats__sub"> {pct(s.mins)}</span>
          </dd>
        </div>
      </dl>
      <dl className="stats__grid">
        <div>
          <dt>Median</dt>
          <dd>{s.median}</dd>
        </div>
        <div>
          <dt>Std dev</dt>
          <dd>{s.stdDev.toFixed(1)}</dd>
        </div>
        <div>
          <dt>Hot face</dt>
          <dd>
            {s.hotFace}
            <span className="stats__sub"> {pct(s.faces[s.hotFace - 1])}</span>
          </dd>
        </div>
        <div>
          <dt>Cold face</dt>
          <dd>
            {s.coldFace}
            <span className="stats__sub"> {pct(s.faces[s.coldFace - 1])}</span>
          </dd>
        </div>
      </dl>
      <dl className="stats__grid">
        <div>
          <dt>{nat ? 'Nat 20 run' : 'Max run'}</dt>
          <dd>{s.maxStreak}</dd>
        </div>
        <div>
          <dt>{nat ? 'Nat 1 run' : 'Min run'}</dt>
          <dd>{s.minStreak}</dd>
        </div>
        <div>
          <dt>High run</dt>
          <dd>{s.highStreak}</dd>
        </div>
        <div>
          <dt>Now</dt>
          <dd>{streak}</dd>
        </div>
      </dl>
      <div className="stats__bars" role="img" aria-label={`Distribution of ${s.type} results`}>
        {s.faces.map((n, i) => (
          <div key={i} className="stats__bar" title={`${i + 1}: ${n}`}>
            <div className="stats__fill" style={{ height: `${(n / tallest) * 100}%` }} />
            <span className="stats__face">{i + 1}</span>
          </div>
        ))}
      </div>
      <p className={`settings-panel__note${s.fairness?.suspicious ? ' stats__warn' : ''}`}>{fairness}</p>
      <p className="settings-panel__note">
        Average is shown against a fair {s.type}. {scopeNote}
      </p>
    </div>
  );
}
