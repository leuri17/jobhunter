// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { JobBulkBar } from './job-bulk-bar';

afterEach(cleanup);

describe('JobBulkBar', () => {
  it('shows how many jobs are selected', () => {
    render(<JobBulkBar count={1} pending={false} onSetStatus={vi.fn()} onClear={vi.fn()} />);
    expect(screen.getByText('1 job selected')).toBeDefined();
  });

  it('sets a status for every selected job', () => {
    const onSetStatus = vi.fn();
    render(<JobBulkBar count={3} pending={false} onSetStatus={onSetStatus} onClear={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }));
    fireEvent.click(screen.getByRole('button', { name: 'Applied' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hidden' }));
    expect(onSetStatus).toHaveBeenCalledWith('saved');
    expect(onSetStatus).toHaveBeenCalledWith('applied');
    expect(onSetStatus).toHaveBeenCalledWith('hidden');
  });

  it('clears the status and the selection', () => {
    const onSetStatus = vi.fn();
    const onClear = vi.fn();
    render(<JobBulkBar count={2} pending={false} onSetStatus={onSetStatus} onClear={onClear} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear status' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(onSetStatus).toHaveBeenCalledWith(null);
    expect(onClear).toHaveBeenCalled();
  });

  it('disables the actions while a write is pending', () => {
    render(<JobBulkBar count={2} pending onSetStatus={vi.fn()} onClear={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Saved' }).hasAttribute('disabled')).toBe(true);
  });
});
