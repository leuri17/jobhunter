import { useEffect } from 'react';
import type { TriageStatus } from '@/lib/types';
import { shouldStandDown } from './use-job-list-keyboard';

export interface JobDetailKeyboardOptions {
  readonly onPrevious: () => void;
  readonly onNext: () => void;
  readonly onSetStatus: (status: TriageStatus | null) => void;
  readonly onBack: () => void;
  /** Restores the statuses a `hidden` write replaced. Omitted while none is pending. */
  readonly onUndo?: () => void;
}

const STATUS_BY_KEY: Readonly<Record<string, TriageStatus | null>> = {
  s: 'saved',
  a: 'applied',
  h: 'hidden',
  c: null,
};

/**
 * Keyboard triage for the detail page: `j` / `k` walk the result set, `s` / `a`
 * / `h` / `c` decide the job, `Escape` returns to the list. It stands down
 * exactly like the list's shortcuts do — while a field, a select popup or a
 * dialog has focus, or while one of those overlays is open.
 */
export function useJobDetailKeyboard(options: JobDetailKeyboardOptions): void {
  const { onPrevious, onNext, onSetStatus, onBack, onUndo } = options;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (shouldStandDown(event.target)) return;

      switch (event.key) {
        case 'j':
        case 'ArrowDown':
          event.preventDefault();
          onNext();
          return;
        case 'k':
        case 'ArrowUp':
          event.preventDefault();
          onPrevious();
          return;
        case 's':
        case 'a':
        case 'h':
        case 'c':
          event.preventDefault();
          onSetStatus(STATUS_BY_KEY[event.key] ?? null);
          return;
        case 'u':
          if (onUndo === undefined) return;
          event.preventDefault();
          onUndo();
          return;
        case 'Escape':
          event.preventDefault();
          onBack();
          return;
        default:
          return;
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onPrevious, onNext, onSetStatus, onBack, onUndo]);
}
