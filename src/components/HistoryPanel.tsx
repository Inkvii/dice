import type { Ref } from 'react';
import { DIE_TYPES, pickedDieIndex, type HistoryEntry } from '../engine/types';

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

export function HistoryPanel({ ref, id, open, entries, onSelect }: HistoryPanelProps) {
  return (
    <div
      ref={ref}
      id={id}
      className={`settings-panel${open ? ' settings-panel--open' : ''}`}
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
      {entries.length === 0 ? (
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
