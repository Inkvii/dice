import type { Ref } from 'react';

interface HistoryButtonProps {
  ref?: Ref<HTMLButtonElement>;
  open: boolean;
  controlsId: string;
  onToggle: () => void;
}

export function HistoryButton({ ref, open, controlsId, onToggle }: HistoryButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      className={`settings-button${open ? ' settings-button--open' : ''}`}
      aria-label="Roll history"
      aria-expanded={open}
      aria-controls={controlsId}
      onClick={onToggle}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4v4.5H8M12 7.5V12l3 2"
        />
      </svg>
    </button>
  );
}
