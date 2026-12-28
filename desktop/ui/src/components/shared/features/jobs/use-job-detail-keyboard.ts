import { useEffect, useRef } from 'react';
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
  // The callbacks change identity on almost every render; reading them through
  // a ref keeps the window listener subscribed once instead of re-binding it
  // each time.
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (shouldStandDown(event.target)) return;

      const current = latest.current;

      switch (event.key) {
        // Only `j` / `k` walk the result set. The arrows are left to the
        // browser: this page is one long scroll, and cancelling their default
        // would make it impossible to scroll with the keyboard.
        case 'j':
          event.preventDefault();
          current.onNext();
          return;
        case 'k':
          event.preventDefault();
          current.onPrevious();
          return;
        case 's':
        case 'a':
        case 'h':
        case 'c':
          event.preventDefault();
          current.onSetStatus(STATUS_BY_KEY[event.key] ?? null);
          return;
        case 'u':
          if (current.onUndo === undefined) return;
          event.preventDefault();
          current.onUndo();
          return;
        case 'Escape':
          event.preventDefault();
          current.onBack();
          return;
        default:
          return;
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);
}
