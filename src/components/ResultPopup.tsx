import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { DieChip } from './DieChip';
import { useCountUp } from '../hooks/useCountUp';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { DIE_SIDES, DIE_TYPES, pickedDieIndex, type RollMode, type RollResult } from '../engine/types';

interface ResultPopupProps {
  result: RollResult;
  mode: RollMode;
  onRollAgain: () => void;
  onClose: () => void;
  actionLabel?: string;
}

export function ResultPopup({ result, mode, onRollAgain, onClose, actionLabel = 'Roll again' }: ResultPopupProps) {
  const pickedIndex = pickedDieIndex(result.dice, mode);
  const picked = pickedIndex >= 0 ? result.dice[pickedIndex] : null;
  const shownTotal = picked ? picked.value : result.total;
  const primaryRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const total = useCountUp(shownTotal);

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
          {mode === 'classic' ? 'Total' : mode === 'advantage' ? 'Advantage' : 'Disadvantage'}
        </h2>
        <div className="result-card__total" aria-hidden="true">
          {total}
        </div>
        <span className="visually-hidden">{shownTotal}</span>
        <p id="result-summary" className="result-card__summary">
          {summary}
        </p>

        <ul className="result-list">
          {rows.map((die, index) => {
            const max = die.value === DIE_SIDES[die.type];
            const min = die.value === 1;
            const dropped = picked !== null && die.id !== picked.id;
            const cls = dropped ? ' result-row--dropped' : max ? ' result-row--max' : min ? ' result-row--min' : '';
            return (
              <li key={die.id} className={`result-row${cls}`} style={{ '--i': Math.min(index, 12) } as CSSProperties}>
                <DieChip type={die.type} size={26} />
                <span className="result-row__type">{die.type}</span>
                {max && <span className="result-row__badge">max</span>}
                {min && !max && <span className="result-row__badge">min</span>}
                <span className="result-row__value">{die.value}</span>
              </li>
            );
          })}
        </ul>

        <div className="result-card__actions">
          <button ref={primaryRef} type="button" className="btn btn--primary" onClick={onRollAgain}>
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
