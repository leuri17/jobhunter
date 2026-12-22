// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useJobListKeyboard } from './use-job-list-keyboard';
import type { TriageStatus } from '@/lib/types';

afterEach(cleanup);

interface HarnessProps {
  readonly onOpen?: (index: number) => void;
  readonly onToggle?: (index: number) => void;
  readonly onSetStatus?: (index: number, status: TriageStatus | null) => void;
  readonly onFocusSearch?: () => void;
  readonly onClearSelection?: () => void;
  readonly enabled?: boolean;
}

function Harness({
  onOpen = vi.fn(),
  onToggle = vi.fn(),
  onSetStatus = vi.fn(),
  onFocusSearch = vi.fn(),
  onClearSelection = vi.fn(),
  enabled = true,
}: HarnessProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);

  useJobListKeyboard({
    containerRef,
    rowCount: 3,
    focusedIndex,
    onFocusedIndexChange: setFocusedIndex,
    onOpen,
    onToggle,
    onSetStatus,
    onFocusSearch,
    onClearSelection,
    enabled,
  });

  return (
    <div>
      <button type="button" data-testid="outside">
        Outside the list
      </button>
      <div ref={containerRef}>
        <input aria-label="Search jobs" />
        {['One', 'Two', 'Three'].map((title) => (
          <button key={title} type="button" data-job-row-button>
            {title}
          </button>
        ))}
      </div>
    </div>
  );
}

describe('useJobListKeyboard', () => {
  it('moves the focus between the rows', () => {
    render(<Harness />);
    fireEvent.keyDown(screen.getByText('One'), { key: 'j' });
    expect(document.activeElement).toBe(screen.getByText('Two'));
    fireEvent.keyDown(screen.getByText('Two'), { key: 'k' });
    expect(document.activeElement).toBe(screen.getByText('One'));
  });

  it('opens the focused row with Enter', () => {
    const onOpen = vi.fn();
    render(<Harness onOpen={onOpen} />);
    fireEvent.keyDown(screen.getByText('One'), { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledWith(0);
  });

  it('picks the focused row with x', () => {
    const onToggle = vi.fn();
    render(<Harness onToggle={onToggle} />);
    fireEvent.keyDown(screen.getByText('One'), { key: 'x' });
    expect(onToggle).toHaveBeenCalledWith(0);
  });

  it.each([
    ['s', 'saved'],
    ['a', 'applied'],
    ['h', 'hidden'],
  ])('decides the focused row with %s', (key, status) => {
    const onSetStatus = vi.fn();
    render(<Harness onSetStatus={onSetStatus} />);
    fireEvent.keyDown(screen.getByText('One'), { key });
    expect(onSetStatus).toHaveBeenCalledWith(0, status);
  });

  it('clears the decision with c', () => {
    const onSetStatus = vi.fn();
    render(<Harness onSetStatus={onSetStatus} />);
    fireEvent.keyDown(screen.getByText('One'), { key: 'c' });
    expect(onSetStatus).toHaveBeenCalledWith(0, null);
  });

  it('focuses the search box with / and clears the selection with Escape', () => {
    const onFocusSearch = vi.fn();
    const onClearSelection = vi.fn();
    render(<Harness onFocusSearch={onFocusSearch} onClearSelection={onClearSelection} />);
    fireEvent.keyDown(screen.getByText('One'), { key: '/' });
    expect(onFocusSearch).toHaveBeenCalled();
    fireEvent.keyDown(screen.getByText('One'), { key: 'Escape' });
    expect(onClearSelection).toHaveBeenCalled();
  });

  it('never fires while the user is typing', () => {
    const onOpen = vi.fn();
    const onSetStatus = vi.fn();
    render(<Harness onOpen={onOpen} onSetStatus={onSetStatus} />);
    fireEvent.keyDown(screen.getByLabelText('Search jobs'), { key: 's' });
    fireEvent.keyDown(screen.getByLabelText('Search jobs'), { key: 'Enter' });
    expect(onSetStatus).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('works when the focus is outside the list', () => {
    const onOpen = vi.fn();
    render(<Harness onOpen={onOpen} />);
    fireEvent.keyDown(screen.getByTestId('outside'), { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledWith(0);
  });

  it('jumps to the first and the last row with Home and End', () => {
    render(<Harness />);
    fireEvent.keyDown(screen.getByText('One'), { key: 'End' });
    expect(document.activeElement).toBe(screen.getByText('Three'));
    fireEvent.keyDown(screen.getByText('Three'), { key: 'Home' });
    expect(document.activeElement).toBe(screen.getByText('One'));
  });

  it('is off while it is disabled', () => {
    const onOpen = vi.fn();
    render(<Harness onOpen={onOpen} enabled={false} />);
    fireEvent.keyDown(screen.getByText('One'), { key: 'Enter' });
    expect(onOpen).not.toHaveBeenCalled();
  });
});
