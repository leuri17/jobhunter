import { useEffect } from 'react';
import type { RefObject } from 'react';

import type { TriageStatus } from '@/lib/types';

/**
 * The keyboard shortcuts of the job list.
 *
 * `j`/`k` (and the arrow keys) move between rows, `Enter` opens the focused
 * job, `x` picks it, `s`/`a`/`h` decide it and `c` clears the decision,
 * `/` jumps to the search box and `Escape` clears the selection. The
 * shortcuts never fire while the user is typing in a field.
 */
export interface JobListKeyboardOptions {
  readonly containerRef: RefObject<HTMLElement | null>;
  readonly rowCount: number;
  readonly focusedIndex: number;
  readonly onFocusedIndexChange: (index: number) => void;
  readonly onOpen: (index: number) => void;
  readonly onToggle: (index: number) => void;
  readonly onSetStatus: (index: number, status: TriageStatus | null) => void;
  readonly onFocusSearch: () => void;
  readonly onClearSelection: () => void;
  /** The shortcuts are off while a dialog is open. */
  readonly enabled: boolean;
}

/** The element the list's row buttons live in, in row order. */
export const ROW_BUTTON_SELECTOR = '[data-job-row-button]';

/** Whether the event came from somewhere the user is typing. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * Whether the event came from an open popup (a select, a menu) or a dialog.
 * Those own the arrow keys while they are open.
 */
export function isInsidePopup(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.closest(
      '[role="listbox"], [role="menu"], [role="dialog"], [role="combobox"], [data-slot="select-content"]',
    ) !== null
  );
}

/** Focus the row button at `index`, if there is one. */
export function focusRowButton(container: HTMLElement | null, index: number): boolean {
  if (container === null) return false;
  const buttons = container.querySelectorAll<HTMLButtonElement>(ROW_BUTTON_SELECTOR);
  const button = buttons.item(index);
  if (button === null) return false;
  button.focus();
  return true;
}

export function useJobListKeyboard(options: JobListKeyboardOptions): void {
  const {
    containerRef,
    rowCount,
    focusedIndex,
    onFocusedIndexChange,
    onOpen,
    onToggle,
    onSetStatus,
    onFocusSearch,
    onClearSelection,
    enabled,
  } = options;

  useEffect(() => {
    const container = containerRef.current;
    if (container === null || !enabled) return;

    const move = (delta: number) => {
      const next = Math.min(Math.max(focusedIndex + delta, 0), Math.max(rowCount - 1, 0));
      onFocusedIndexChange(next);
      focusRowButton(container, next);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (isInsidePopup(event.target)) return;
      switch (event.key) {
        case 'j':
        case 'ArrowDown':
          event.preventDefault();
          move(1);
          break;
        case 'k':
        case 'ArrowUp':
          event.preventDefault();
          move(-1);
          break;
        case 'Home':
          event.preventDefault();
          onFocusedIndexChange(0);
          focusRowButton(container, 0);
          break;
        case 'End':
          event.preventDefault();
          onFocusedIndexChange(Math.max(rowCount - 1, 0));
          focusRowButton(container, Math.max(rowCount - 1, 0));
          break;
        case 'Enter':
          event.preventDefault();
          onOpen(focusedIndex);
          break;
        case 'x':
          event.preventDefault();
          onToggle(focusedIndex);
          break;
        case 's':
          event.preventDefault();
          onSetStatus(focusedIndex, 'saved');
          break;
        case 'a':
          event.preventDefault();
          onSetStatus(focusedIndex, 'applied');
          break;
        case 'h':
          event.preventDefault();
          onSetStatus(focusedIndex, 'hidden');
          break;
        case 'c':
          event.preventDefault();
          onSetStatus(focusedIndex, null);
          break;
        case '/':
          event.preventDefault();
          onFocusSearch();
          break;
        case 'Escape':
          onClearSelection();
          break;
        default:
          break;
      }
    };

    // The listener lives on the document: the shortcuts belong to the page, not
    // to the table — they have to work right after a click on a state chip.
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [
    containerRef,
    enabled,
    focusedIndex,
    rowCount,
    onClearSelection,
    onFocusSearch,
    onFocusedIndexChange,
    onOpen,
    onSetStatus,
    onToggle,
  ]);
}
