// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JobBulkBar } from './job-bulk-bar';

afterEach(cleanup);

function renderBar(count = 3, pending = false) {
  const onSetStatus = vi.fn();
  const onClearSelection = vi.fn();
  render(
    <JobBulkBar
      count={count}
      pending={pending}
      onSetStatus={onSetStatus}
      onClearSelection={onClearSelection}
    />,
  );
  return { onSetStatus, onClearSelection };
}

describe('JobBulkBar', () => {
  it('renders nothing when nothing is selected', () => {
    renderBar(0);
    expect(screen.queryByRole('group', { name: 'Bulk triage' })).toBeNull();
  });

  it('counts the selection in the singular and the plural', () => {
    renderBar(1);
    expect(screen.getByText('1 job selected')).toBeDefined();

    cleanup();
    renderBar(3);
    expect(screen.getByText('3 jobs selected')).toBeDefined();
  });

  it('applies a status to the selection', () => {
    const { onSetStatus } = renderBar();

    fireEvent.click(screen.getByRole('button', { name: 'Saved' }));
    fireEvent.click(screen.getByRole('button', { name: 'Applied' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hidden' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear status' }));

    expect(onSetStatus.mock.calls).toEqual([['saved'], ['applied'], ['hidden'], [null]]);
  });

  it('clears the selection', () => {
    const { onClearSelection } = renderBar();
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(onClearSelection).toHaveBeenCalledTimes(1);
  });

  it('disables the status actions while a write is pending', () => {
    renderBar(2, true);
    for (const label of ['Saved', 'Applied', 'Hidden', 'Clear status']) {
      expect(screen.getByRole('button', { name: label })).toHaveProperty('disabled', true);
    }
    expect(screen.getByRole('button', { name: 'Clear selection' })).toHaveProperty(
      'disabled',
      false,
    );
  });
});
