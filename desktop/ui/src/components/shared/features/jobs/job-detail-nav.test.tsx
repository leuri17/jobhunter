// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JobDetailNav } from './job-detail-nav';

afterEach(cleanup);

const IDS = ['job_1', 'job_2', 'job_3', 'job_4', 'job_5'] as const;

function renderNav(
  options: {
    currentId?: string;
    rowIds?: readonly string[];
    offset?: number;
    total?: number;
  } = {},
) {
  const onOpenJob = vi.fn();
  const onBack = vi.fn();
  render(
    <JobDetailNav
      currentId={options.currentId ?? 'job_3'}
      rowIds={options.rowIds ?? IDS}
      offset={options.offset ?? 0}
      total={options.total ?? IDS.length}
      onOpenJob={onOpenJob}
      onBack={onBack}
    />,
  );
  return { onOpenJob, onBack };
}

const previous = (): HTMLElement => screen.getByRole('button', { name: 'Previous job' });
const next = (): HTMLElement => screen.getByRole('button', { name: 'Next job' });

describe('JobDetailNav', () => {
  it('shows the position inside the whole result set', () => {
    renderNav({ offset: 50, total: 312 });

    expect(screen.getByText('53 of 312')).toBeDefined();
  });

  it('walks to the neighbouring rows on the current page', () => {
    const { onOpenJob } = renderNav();

    fireEvent.click(previous());
    fireEvent.click(next());

    expect(onOpenJob.mock.calls).toEqual([['job_2'], ['job_4']]);
  });

  it('disables Previous on the first row of the result set', () => {
    renderNav({ currentId: 'job_1' });

    expect(previous()).toHaveProperty('disabled', true);
    expect(next()).toHaveProperty('disabled', false);
  });

  it('disables Next on the last row of the page', () => {
    renderNav({ currentId: 'job_5' });

    expect(previous()).toHaveProperty('disabled', false);
    expect(next()).toHaveProperty('disabled', true);
  });

  it('disables both and hides the position when the job is not on the page', () => {
    renderNav({ currentId: 'job_999' });

    expect(previous()).toHaveProperty('disabled', true);
    expect(next()).toHaveProperty('disabled', true);
    expect(screen.queryByText(/of \d+/)).toBeNull();
  });

  it('always offers a way back to the list', () => {
    const { onBack } = renderNav({ currentId: 'job_999' });

    fireEvent.click(screen.getByRole('button', { name: 'Back to list' }));

    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('disables both directions when the page is empty', () => {
    renderNav({ rowIds: [], total: 0 });

    expect(previous()).toHaveProperty('disabled', true);
    expect(next()).toHaveProperty('disabled', true);
    expect(screen.queryByText(/of \d+/)).toBeNull();
  });
});
