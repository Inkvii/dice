import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { DieChip } from './DieChip';
import { StatsView } from './StatsView';
import { computeStats, computeTotalStats, groupKey, setKey } from '../engine/stats';
import { useCountUp } from '../hooks/useCountUp';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { DIE_TYPES, dieCategory, dieExtreme, dieGlow, dieText, dieValue, pickedDieIndex, type HistoryEntry, type RollMode, type RollResult } from '../engine/types';

interface ResultPopupProps {
  result: RollResult;
  mode: RollMode;
  onRollAgain: () => void;
  onClose: () => void;
  actionLabel?: string;
  /** This session's throws; enables the stats view for the dice set of this result. */
  sessionEntries?: readonly HistoryEntry[];
  /** Name of the saved composition that was thrown, if any. */
  composition?: string;
}

export function ResultPopup({ result, mode, onRollAgain, onClose, actionLabel = 'Roll again', sessionEntries, composition }: ResultPopupProps) {
  const [showStats, setShowStats] = useState(false);
  const pickedIndex = pickedDieIndex(result.dice, mode);
  const picked = pickedIndex >= 0 ? result.dice[pickedIndex] : null;
  const shownTotal = picked ? dieValue(picked) : result.total;
  const primaryRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const total = useCountUp(shownTotal);
  const labelsOnly = result.dice.every((d) => dieCategory(d) === 'categorical');

  // Sort by die type (d4 → d20), then by id for a stable order.
  const rows = useMemo(
    () =>
      [...result.dice].sort(
        (a, b) => DIE_TYPES.indexOf(a.type) - DIE_TYPES.indexOf(b.type) || a.id - b.id,
      ),
    [result],
  );

  const summary = useMemo(
    () =>
      DIE_TYPES.map((t) => ({ t, n: result.dice.filter((d) => d.type === t).length }))
        .filter((x) => x.n > 0)
        .map((x) => `${x.n}${x.t}`)
        .join(' + '),
    [result],
  );

  const stats = useMemo(() => {
    if (!sessionEntries) return null;
    const current: HistoryEntry = { id: 0, result, mode, timestamp: 0, composition };
    const key = groupKey(current);
    const same = sessionEntries.filter((e) => groupKey(e) === key);
    // A single die's total is just that die, already covered by its own stats.
    const total =
      result.dice.length > 1 ? computeTotalStats(same.filter((e) => setKey(e) === setKey(current))) : null;
    return { all: computeStats(same), total, throws: same.length };
  }, [sessionEntries, result, mode, composition]);

  // Focus the primary action on open; restore focus on close.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    primaryRef.current?.focus();
    return () => previous?.focus();
  }, []);

  useEscapeKey(onClose);

  // Keep Tab focus inside the dialog.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled])');
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="result-backdrop">
      <div
        ref={dialogRef}
        className="result-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="result-title"
        aria-describedby="result-summary"
        onKeyDown={onKeyDown}
      >
        <button type="button" className="result-card__close" aria-label="Close result" onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </button>

        <h2 id="result-title" className="result-card__eyebrow">
          {labelsOnly ? 'Result' : mode === 'classic' ? 'Total' : mode === 'advantage' ? 'Advantage' : 'Disadvantage'}
        </h2>
        {!labelsOnly ? (
          <>
            <div className="result-card__total" aria-hidden="true">
              {total}
            </div>
            <span className="visually-hidden">{shownTotal}</span>
          </>
        ) : (
          result.dice.length === 1 && <div className="result-card__total result-card__total--label">{dieText(result.dice[0])}</div>
        )}
        <p id="result-summary" className="result-card__summary">
          {summary}
        </p>

        {showStats && stats ? (
          <div className="result-stats">
            <StatsView
              stats={stats.all}
              total={stats.total}
              scopeNote={`${composition ?? summary}, this session (${stats.throws} throw${stats.throws === 1 ? '' : 's'}).`}
            />
          </div>
        ) : (
        <ul className="result-list">
          {rows.map((die, index) => {
            const extreme = dieExtreme(die);
            const max = extreme === 'max';
            const min = extreme === 'min';
            const dropped = picked !== null && die.id !== picked.id;
            // Custom glows have no min / max meaning: the row just takes the colour.
            const glow = die.glow === undefined ? null : dieGlow(die);
            const cls = dropped
              ? ' result-row--dropped'
              : glow
                ? ' result-row--glow'
                : max
                  ? ' result-row--max'
                  : min
                    ? ' result-row--min'
                    : '';
            return (
              <li key={die.id} className={`result-row${cls}`} style={{ '--i': Math.min(index, 12), '--glow': glow ?? undefined } as CSSProperties}>
                <DieChip type={die.type} size={26} />
                <span className="result-row__type">{die.type}</span>
                {max && <span className="result-row__badge">max</span>}
                {min && <span className="result-row__badge">min</span>}
                <span className="result-row__value">{dieText(die)}</span>
              </li>
            );
          })}
        </ul>
        )}

        <div className="result-card__actions">
          {stats && stats.all.length > 0 && (
            <button type="button" className="btn btn--secondary" aria-pressed={showStats} onClick={() => setShowStats((v) => !v)}>
              {showStats ? 'Result' : 'Stats'}
            </button>
          )}
          <button ref={primaryRef} type="button" className="btn btn--primary" onClick={onRollAgain}>
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
