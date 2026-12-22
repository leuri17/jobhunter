// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Toaster, toast } from '@/components/ui/toast';
import { useJobListKeyboard } from './use-job-list-keyboard';

// The hook listens on `window`, so every mounted instance must be unmounted
// before the next test — otherwise an older instance consumes the key.
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

function setup(rowCount = 3) {
  const onOpen = vi.fn();
  const onToggleSelected = vi.fn();
  const onSetStatus = vi.fn();
  const onFocusSearch = vi.fn();
  const onClearSelection = vi.fn();
  const focusRow = vi.fn();
  const { result } = renderHook(() =>
    useJobListKeyboard({
      rowCount,
      onOpen,
      onToggleSelected,
      onSetStatus,
      onFocusSearch,
      onClearSelection,
      focusRow,
    }),
  );
  return {
    result,
    onOpen,
    onToggleSelected,
    onSetStatus,
    onFocusSearch,
    onClearSelection,
    focusRow,
  };
}

function press(key: string, target: Element = document.body): void {
  fireEvent.keyDown(target, { key });
}

describe('useJobListKeyboard', () => {
  it('moves the focused row from anywhere on the page', () => {
    const { result, focusRow } = setup();

    press('j');
    expect(result.current.focusedIndex).toBe(0);
    expect(focusRow).toHaveBeenLastCalledWith(0);

    press('j');
    expect(result.current.focusedIndex).toBe(1);

    press('k');
    expect(result.current.focusedIndex).toBe(0);

    press('ArrowDown');
    expect(result.current.focusedIndex).toBe(1);

    press('ArrowUp');
    expect(result.current.focusedIndex).toBe(0);

    press('End');
    expect(result.current.focusedIndex).toBe(2);

    press('j');
    expect(result.current.focusedIndex).toBe(2);

    press('Home');
    expect(result.current.focusedIndex).toBe(0);
  });

  it('opens, selects and decides the focused row', () => {
    const { onOpen, onToggleSelected, onSetStatus } = setup();

    press('j');
    press('Enter');
    press('x');
    press('s');
    press('a');
    press('h');
    press('c');

    expect(onOpen).toHaveBeenCalledWith(0);
    expect(onToggleSelected).toHaveBeenCalledWith(0);
    expect(onSetStatus.mock.calls).toEqual([
      [0, 'saved'],
      [0, 'applied'],
      [0, 'hidden'],
      [0, null],
    ]);
  });

  it('focuses the search box and clears the selection', () => {
    const { onFocusSearch, onClearSelection } = setup();

    press('/');
    press('Escape');

    expect(onFocusSearch).toHaveBeenCalledTimes(1);
    expect(onClearSelection).toHaveBeenCalledTimes(1);
  });

  it('does nothing for a row action while no row is focused', () => {
    const { onOpen, onToggleSelected, onSetStatus } = setup();

    press('Enter');
    press('x');
    press('s');

    expect(onOpen).not.toHaveBeenCalled();
    expect(onToggleSelected).not.toHaveBeenCalled();
    expect(onSetStatus).not.toHaveBeenCalled();
  });

  it('stands down while a field has focus', () => {
    const { focusRow, onSetStatus } = setup();
    render(
      <>
        <input aria-label="Search" />
        <textarea aria-label="Note" />
      </>,
    );

    press('j', screen.getByLabelText('Search'));
    press('s', screen.getByLabelText('Note'));

    expect(focusRow).not.toHaveBeenCalled();
    expect(onSetStatus).not.toHaveBeenCalled();
  });

  it('stands down while a dialog or a select popup has focus', () => {
    const { focusRow } = setup();
    render(
      <>
        <div role="dialog" aria-label="Job details">
          <button type="button">Close</button>
        </div>
        <div role="listbox" aria-label="Sort options">
          <div role="option">Newest first</div>
        </div>
      </>,
    );

    press('j', screen.getByRole('button', { name: 'Close' }));
    press('j', screen.getByRole('option', { name: 'Newest first' }));

    expect(focusRow).not.toHaveBeenCalled();
  });

  it('stands down while a select popup is open, even from the page body', () => {
    const { focusRow } = setup();
    render(<div data-slot="select-content" />);

    press('j');

    expect(focusRow).not.toHaveBeenCalled();
  });

  it('keeps working while a success toast is on screen', async () => {
    const { result, focusRow } = setup();
    render(<Toaster />);

    act(() => {
      toast.add({ type: 'success', title: 'Job marked as saved.' });
    });
    await waitFor(() => expect(document.querySelector('[data-slot="toast"]')).not.toBeNull());

    press('j');

    expect(result.current.focusedIndex).toBe(0);
    expect(focusRow).toHaveBeenCalledWith(0);
  });

  it('lets a focused row button handle Enter itself', () => {
    const { onOpen } = setup();
    render(<button type="button">Senior Frontend Engineer</button>);

    press('Enter', screen.getByRole('button', { name: 'Senior Frontend Engineer' }));

    expect(onOpen).not.toHaveBeenCalled();
  });

  it('ignores shortcuts that carry a modifier key', () => {
    const { focusRow, onFocusSearch } = setup();

    fireEvent.keyDown(document.body, { key: 'j', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: '/', metaKey: true });

    expect(focusRow).not.toHaveBeenCalled();
    expect(onFocusSearch).not.toHaveBeenCalled();
  });

  it('follows a row the user focused with the mouse or the tab key', () => {
    const { result, onSetStatus } = setup();

    act(() => result.current.setFocusedIndex(2));
    press('s');

    expect(result.current.focusedIndex).toBe(2);
    expect(onSetStatus).toHaveBeenCalledWith(2, 'saved');
  });

  describe('undo', () => {
    function setupWithUndo(onUndo: (() => void) | undefined) {
      const onFocusSearch = vi.fn();
      const { result } = renderHook(() =>
        useJobListKeyboard({
          rowCount: 3,
          onOpen: vi.fn(),
          onToggleSelected: vi.fn(),
          onSetStatus: vi.fn(),
          onFocusSearch,
          onClearSelection: vi.fn(),
          focusRow: vi.fn(),
          ...(onUndo === undefined ? {} : { onUndo }),
        }),
      );
      return { result, onUndo };
    }

    it('undoes while an undo is pending', () => {
      const onUndo = vi.fn();
      setupWithUndo(onUndo);

      press('u');

      expect(onUndo).toHaveBeenCalledTimes(1);
    });

    it('does nothing for u when no undo is pending', () => {
      setupWithUndo(undefined);

      expect(() => press('u')).not.toThrow();
    });

    it('stands down inside a field', () => {
      const onUndo = vi.fn();
      setupWithUndo(onUndo);
      render(<input aria-label="Search" />);

      press('u', screen.getByLabelText('Search'));

      expect(onUndo).not.toHaveBeenCalled();
    });

    it('stands down while a dialog or a select popup is open', () => {
      const onUndo = vi.fn();
      setupWithUndo(onUndo);
      render(<div data-slot="select-content" />);

      press('u');

      expect(onUndo).not.toHaveBeenCalled();
    });
  });
});
