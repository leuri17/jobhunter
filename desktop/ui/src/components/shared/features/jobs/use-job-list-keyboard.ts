import { useEffect, useState } from 'react';
import type { TriageStatus } from '@/lib/types';

export interface JobListKeyboardOptions {
  readonly rowCount: number;
  readonly onOpen: (index: number) => void;
  readonly onToggleSelected: (index: number) => void;
  readonly onSetStatus: (index: number, status: TriageStatus | null) => void;
  readonly onFocusSearch: () => void;
  readonly onClearSelection: () => void;
  /** Moves DOM focus to the row's title button. */
  readonly focusRow: (index: number) => void;
  /** Restores the statuses a `hidden` write replaced. Omitted while none is pending. */
  readonly onUndo?: () => void;
}

export interface JobListKeyboard {
  readonly focusedIndex: number;
  readonly setFocusedIndex: (index: number) => void;
}

const FIELD_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
// A toast root is a `role="dialog"` too, and every triage write raises one —
// excluding it keeps the shortcuts alive while the toast is on screen.
const NOT_A_TOAST = ':not([data-slot="toast"])';
const STAND_DOWN_SELECTOR = `[role="dialog"]${NOT_A_TOAST}, [role="alertdialog"]${NOT_A_TOAST}, [role="listbox"], [role="menu"], [role="combobox"], [data-slot="select-content"]`;
const OPEN_OVERLAY_SELECTOR = `[role="dialog"]${NOT_A_TOAST}, [role="alertdialog"]${NOT_A_TOAST}, [data-slot="select-content"]`;
const INTERACTIVE_SELECTOR =
  'a[href], button, input, textarea, select, [role="button"], [role="link"], [role="checkbox"]';

const STATUS_BY_KEY: Readonly<Record<string, TriageStatus | null>> = {
  s: 'saved',
  a: 'applied',
  h: 'hidden',
  c: null,
};

/**
 * The shortcuts stand down while a field, a select popup or a dialog has
 * focus — and while one of those overlays is open, even if focus sits on the
 * page body.
 */
export function shouldStandDown(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const element = target as HTMLElement;
  if (element.isContentEditable) return true;
  if (FIELD_TAGS.has(element.tagName)) return true;
  if (element.closest(STAND_DOWN_SELECTOR) !== null) return true;
  return document.querySelector(OPEN_OVERLAY_SELECTOR) !== null;
}

function isInteractive(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE_SELECTOR) !== null;
}

/**
 * Keyboard triage for the jobs list. One `keydown` listener on `window`, so
 * the shortcuts work wherever focus is on the page — not only inside the
 * table. The focused row is tracked by index; `j`/`k` and the arrows move it,
 * `Enter` opens it, `x` picks it, `s`/`a`/`h` decide it and `c` clears the
 * decision.
 */
export function useJobListKeyboard(options: JobListKeyboardOptions): JobListKeyboard {
  const {
    rowCount,
    onOpen,
    onToggleSelected,
    onSetStatus,
    onFocusSearch,
    onClearSelection,
    focusRow,
    onUndo,
  } = options;
  const [focusedIndex, setFocusedIndex] = useState(-1);

  useEffect(() => {
    function move(next: number): void {
      if (rowCount === 0) return;
      const clamped = Math.min(Math.max(next, 0), rowCount - 1);
      setFocusedIndex(clamped);
      focusRow(clamped);
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (shouldStandDown(event.target)) return;

      switch (event.key) {
        case 'j':
        case 'ArrowDown':
          event.preventDefault();
          move(focusedIndex === -1 ? 0 : focusedIndex + 1);
          return;
        case 'k':
        case 'ArrowUp':
          event.preventDefault();
          move(focusedIndex <= 0 ? 0 : focusedIndex - 1);
          return;
        case 'Home':
          event.preventDefault();
          move(0);
          return;
        case 'End':
          event.preventDefault();
          move(rowCount - 1);
          return;
        case 'Enter':
          // A focused row button opens itself; only handle Enter from the page.
          if (focusedIndex === -1 || isInteractive(event.target)) return;
          event.preventDefault();
          onOpen(focusedIndex);
          return;
        case 'x':
          if (focusedIndex === -1) return;
          event.preventDefault();
          onToggleSelected(focusedIndex);
          return;
        case 's':
        case 'a':
        case 'h':
        case 'c':
          if (focusedIndex === -1) return;
          event.preventDefault();
          onSetStatus(focusedIndex, STATUS_BY_KEY[event.key] ?? null);
          return;
        case 'u':
          if (onUndo === undefined) return;
          event.preventDefault();
          onUndo();
          return;
        case '/':
          event.preventDefault();
          onFocusSearch();
          return;
        case 'Escape':
          event.preventDefault();
          onClearSelection();
          return;
        default:
          return;
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    rowCount,
    focusedIndex,
    onOpen,
    onToggleSelected,
    onSetStatus,
    onFocusSearch,
    onClearSelection,
    focusRow,
    onUndo,
  ]);

  return { focusedIndex, setFocusedIndex };
}
