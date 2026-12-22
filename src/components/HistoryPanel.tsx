import { useEffect, useState, type Ref } from 'react';
import { clearHistory, loadAllThrows } from '../engine/db';
import { computeStats } from '../engine/stats';
import { DIE_TYPES, pickedDieIndex, type DieType, type HistoryEntry } from '../engine/types';

interface HistoryPanelProps {
  ref?: Ref<HTMLDivElement>;
  id: string;
  open: boolean;
  entries: readonly HistoryEntry[];
  onSelect: (entry: HistoryEntry) => void;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function summarize(entry: HistoryEntry): string {
  return DIE_TYPES.map((t) => ({ t, n: entry.result.dice.filter((d) => d.type === t).length }))
    .filter((x) => x.n > 0)
    .map((x) => `${x.n}${x.t}`)
    .join(' + ');
}

function entryTotal(entry: HistoryEntry): number {
  const index = pickedDieIndex(entry.result.dice, entry.mode);
  return index >= 0 ? entry.result.dice[index].value : entry.result.total;
}

type Scope = 'session' | 'global';

function Stats({ entries }: { entries: readonly HistoryEntry[] }) {
  const [scope, setScope] = useState<Scope>('session');
  const [stored, setStored] = useState<readonly HistoryEntry[]>([]);
  useEffect(() => {
    if (scope !== 'global') return;
    let active = true;
    loadAllThrows().then(
      (all) => active && setStored(all),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [scope, entries.length]);
  const all = computeStats(scope === 'global' ? stored : entries);
  const [picked, setPicked] = useState<DieType | null>(null);
  const scopeToggle = (
    <div className="mode-group" role="group" aria-label="Scope">
      {(['session', 'global'] as const).map((sc) => (
        <button
          key={sc}
          type="button"
          className={`mode-group__btn${scope === sc ? ' mode-group__btn--active' : ''}`}
          aria-pressed={scope === sc}
          onClick={() => {
            setScope(sc);
          }}
        >
          {sc}
        </button>
      ))}
    </div>
  );
  if (all.length === 0)
    return (
      <div className="stats">
        {scopeToggle}
        <p className="settings-panel__note">Roll some dice to see stats.</p>
      </div>
    );
  const s = all.find((x) => x.type === picked) ?? all[0];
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
      {scopeToggle}
      <div className="mode-group" role="group" aria-label="Die type">
        {all.map((x) => (
          <button
            key={x.type}
            type="button"
            className={`mode-group__btn${x.type === s.type ? ' mode-group__btn--active' : ''}`}
            aria-pressed={x.type === s.type}
            onClick={() => setPicked(x.type)}
          >
            {x.type}
          </button>
        ))}
      </div>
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
      <p className="settings-panel__note">Average is shown against a fair {s.type}. {scope === 'global' ? 'All saved throws.' : 'This session only.'}</p>
    </div>
  );
}

function HistorySettings() {
  const [count, setCount] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    let active = true;
    loadAllThrows().then(
      (all) => active && setCount(all.length),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  const wipe = () => {
    setConfirming(false);
    clearHistory().then(
      () => setCount(0),
      () => undefined,
    );
  };
  return (
    <div className="stats">
      <p className="settings-panel__note">
        {count === null ? 'Loading…' : `${count} throw${count === 1 ? '' : 's'} saved on this device.`}
      </p>
      <button
        type="button"
        className="stats__delete"
        disabled={!count}
        onClick={() => (confirming ? wipe() : setConfirming(true))}
        onBlur={() => setConfirming(false)}
      >
        {confirming ? `Really delete ${count} saved throws?` : 'Delete saved history'}
      </button>
    </div>
  );
}

export function HistoryPanel({ ref, id, open, entries, onSelect }: HistoryPanelProps) {
  const [tab, setTab] = useState<'history' | 'stats' | 'settings'>('history');
  return (
    <div
      ref={ref}
      id={id}
      className={`settings-panel history-panel${open ? ' settings-panel--open' : ''}`}
      role="group"
      aria-labelledby={`${id}-title`}
      inert={!open}
    >
      <div className="settings-panel__header">
        <h2 id={`${id}-title`} className="settings-panel__title">
          History
        </h2>
        <span className="settings-panel__total">{entries.length}</span>
      </div>
      <div className="mode-group history-tabs" role="group" aria-label="View">
        {(['history', 'stats', 'settings'] as const).map((t) => (
          <button
            key={t}
            type="button"
            className={`mode-group__btn${tab === t ? ' mode-group__btn--active' : ''}`}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'settings' ? (
        <HistorySettings />
      ) : tab === 'stats' ? (
        <Stats entries={entries} />
      ) : entries.length === 0 ? (
        <p className="settings-panel__note">No throws yet.</p>
      ) : (
        <ul className="settings-panel__list history-list">
          {[...entries].reverse().map((entry) => (
            <li key={entry.id}>
              <button type="button" className="history-item" onClick={() => onSelect(entry)}>
                <span className="history-item__total">{entryTotal(entry)}</span>
                <span className="history-item__dice">
                  {summarize(entry)}
                  {entry.mode !== 'classic' && ` · ${entry.mode === 'advantage' ? 'adv' : 'dis'}`}
                </span>
                <span className="history-item__time">{formatTime(entry.timestamp)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
