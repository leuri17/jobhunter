// @vitest-environment happy-dom
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useJobDetailKeyboard } from './use-job-detail-keyboard';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

function setup() {
  const onPrevious = vi.fn();
  const onNext = vi.fn();
  const onSetStatus = vi.fn();
  const onBack = vi.fn();
  renderHook(() => useJobDetailKeyboard({ onPrevious, onNext, onSetStatus, onBack }));
  return { onPrevious, onNext, onSetStatus, onBack };
}

function press(key: string, target: Element = document.body): void {
  fireEvent.keyDown(target, { key });
}

describe('useJobDetailKeyboard', () => {
  it('moves between jobs with j and k', () => {
    const { onNext, onPrevious } = setup();

    press('j');
    press('k');

    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onPrevious).toHaveBeenCalledTimes(1);
  });

  it('leaves the arrow keys to the browser so the long page can scroll', () => {
    const { onNext, onPrevious } = setup();

    const down = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      cancelable: true,
      bubbles: true,
    });
    document.body.dispatchEvent(down);
    const up = new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true, bubbles: true });
    document.body.dispatchEvent(up);

    expect(onNext).not.toHaveBeenCalled();
    expect(onPrevious).not.toHaveBeenCalled();
    // Cancelling the default would stop the page scrolling under the reader.
    expect(down.defaultPrevented).toBe(false);
    expect(up.defaultPrevented).toBe(false);
  });

  it('decides the job with s, a, h and c', () => {
    const { onSetStatus } = setup();

    press('s');
    press('a');
    press('h');
    press('c');

    expect(onSetStatus.mock.calls).toEqual([['saved'], ['applied'], ['hidden'], [null]]);
  });

  it('returns to the list with Escape', () => {
    const { onBack } = setup();

    press('Escape');

    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('stands down while a field has focus', () => {
    const { onNext, onSetStatus, onBack } = setup();
    render(
      <>
        <input aria-label="Search" />
        <textarea aria-label="Note" />
      </>,
    );

    press('j', screen.getByLabelText('Search'));
    press('h', screen.getByLabelText('Note'));
    press('Escape', screen.getByLabelText('Note'));

    expect(onNext).not.toHaveBeenCalled();
    expect(onSetStatus).not.toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('stands down while a dialog or a select popup is open', () => {
    const { onNext, onSetStatus } = setup();
    render(<div data-slot="select-content" />);

    press('j');
    press('h');

    expect(onNext).not.toHaveBeenCalled();
    expect(onSetStatus).not.toHaveBeenCalled();
  });

  it('keeps working while a success toast is on screen', () => {
    const { onNext } = setup();
    render(<div role="dialog" data-slot="toast" />);

    press('j');

    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('ignores shortcuts that carry a modifier key', () => {
    const { onNext, onSetStatus } = setup();

    fireEvent.keyDown(document.body, { key: 'j', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'h', metaKey: true });

    expect(onNext).not.toHaveBeenCalled();
    expect(onSetStatus).not.toHaveBeenCalled();
  });

  describe('undo', () => {
    function setupWithUndo(onUndo: (() => void) | undefined) {
      renderHook(() =>
        useJobDetailKeyboard({
          onPrevious: vi.fn(),
          onNext: vi.fn(),
          onSetStatus: vi.fn(),
          onBack: vi.fn(),
          ...(onUndo === undefined ? {} : { onUndo }),
        }),
      );
      return { onUndo };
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
  });
});
