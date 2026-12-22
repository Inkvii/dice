import { useEffect, useState, type Ref } from 'react';
import { clearHistory, loadAllThrows } from '../engine/db';
import { computeStats, computeTotalStats, diceLabel, setKey, setLabel } from '../engine/stats';
import { DIE_TYPES, pickedDieIndex, type HistoryEntry } from '../engine/types';
import { StatsView } from './StatsView';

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
  const source = scope === 'global' ? stored : entries;
  // Every dice set (with roll mode) that was thrown more than one die at a time, newest first.
  const sets = new Map<string, HistoryEntry>();
  for (const e of source) sets.set(setKey(e), e);
  // Two sets can share a label (same name, different dice); tell those apart by their dice.
  const labels = new Map<string, number>();
  for (const e of sets.values()) labels.set(setLabel(e), (labels.get(setLabel(e)) ?? 0) + 1);
  const optionLabel = (e: HistoryEntry) =>
    (labels.get(setLabel(e)) ?? 0) > 1 && e.composition !== undefined ? `${setLabel(e)} (${diceLabel(e)})` : setLabel(e);
  const [set, setSet] = useState('');
  const chosen = set && sets.has(set) ? set : '';
  const shown = chosen ? source.filter((e) => setKey(e) === chosen) : source;
  const all = computeStats(shown);
  const total = chosen && shown[0].result.dice.length > 1 ? computeTotalStats(shown) : null;
  return (
    <div className="stats">
      <div className="mode-group" role="group" aria-label="Scope">
        {(['session', 'global'] as const).map((sc) => (
          <button
            key={sc}
            type="button"
            className={`mode-group__btn${scope === sc ? ' mode-group__btn--active' : ''}`}
            aria-pressed={scope === sc}
            onClick={() => setScope(sc)}
          >
            {sc}
          </button>
        ))}
      </div>
      {sets.size > 1 && (
        <select
          className="settings-scene__select stats__set"
          aria-label="Dice set"
          value={chosen}
          onChange={(e) => setSet(e.target.value)}
        >
          <option value="">All dice sets</option>
          {[...sets].reverse().map(([key, e]) => (
            <option key={key} value={key}>
              {optionLabel(e)}
            </option>
          ))}
        </select>
      )}
      {all.length === 0 ? (
        <p className="settings-panel__note">Roll some dice to see stats.</p>
      ) : (
        <StatsView key={chosen} stats={all} total={total} scopeNote={scope === 'global' ? 'All saved throws.' : 'This session only.'} />
      )}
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
