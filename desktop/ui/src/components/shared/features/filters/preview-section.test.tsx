// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PreviewSection } from './preview-section';

afterEach(cleanup);

const PREVIEW = {
  jobsEvaluated: 4,
  draft: { accepted: 1, rejected: 3, error: 0 },
  active: { accepted: 4, rejected: 0, error: 0 },
  delta: { accepted: -3, rejected: 3, error: 0 },
  changedJobs: 3,
  topRejectionReasons: [
    { reason: 'title_excluded_keyword:sales:sales', count: 2 },
    { reason: 'excluded_company:Acme Corp', count: 1 },
  ],
};

describe('PreviewSection', () => {
  it('invites the first run', () => {
    render(<PreviewSection preview={null} stale={false} pending={false} onRun={vi.fn()} />);

    expect(
      screen.getByText(
        'Run the preview to see how your draft rules would treat the jobs you already have.',
      ),
    ).toBeTruthy();
  });

  it('runs the preview on request', () => {
    const onRun = vi.fn();
    render(<PreviewSection preview={null} stale={false} pending={false} onRun={onRun} />);

    fireEvent.click(screen.getByRole('button', { name: 'Run preview' }));

    expect(onRun).toHaveBeenCalled();
  });

  it('shows a running state', () => {
    render(<PreviewSection preview={null} stale={false} pending onRun={vi.fn()} />);

    expect(screen.getByText('Running the preview…')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Run preview' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('reports counts, deltas and changed jobs', () => {
    render(<PreviewSection preview={PREVIEW} stale={false} pending={false} onRun={vi.fn()} />);

    expect(screen.getByText('Evaluated 4 jobs.')).toBeTruthy();
    expect(screen.getByText('4 → 1')).toBeTruthy();
    expect(screen.getByText('(−3)')).toBeTruthy();
    expect(screen.getByText('0 → 3')).toBeTruthy();
    expect(screen.getByText('(+3)')).toBeTruthy();
    expect(screen.getByText('Jobs whose outcome changes: 3')).toBeTruthy();
  });

  it('humanizes the top rejection reasons', () => {
    render(<PreviewSection preview={PREVIEW} stale={false} pending={false} onRun={vi.fn()} />);

    expect(screen.getByText('Top rejection reasons')).toBeTruthy();
    expect(screen.getByText("Title contains excluded keyword 'sales' — 2 jobs")).toBeTruthy();
    expect(screen.getByText('Excluded company: Acme Corp — 1 job')).toBeTruthy();
  });

  it('shows draft counts alone when nothing is active', () => {
    render(
      <PreviewSection
        preview={{ ...PREVIEW, active: null, delta: null, changedJobs: null }}
        stale={false}
        pending={false}
        onRun={vi.fn()}
      />,
    );

    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.queryByText('Jobs whose outcome changes: 3')).toBeNull();
  });

  it('flags a stale preview', () => {
    render(<PreviewSection preview={PREVIEW} stale pending={false} onRun={vi.fn()} />);

    expect(screen.getByText('You changed the rules since this preview ran.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Run preview again' })).toBeTruthy();
  });

  it('explains an empty job table', () => {
    render(
      <PreviewSection
        preview={{ ...PREVIEW, jobsEvaluated: 0, draft: { accepted: 0, rejected: 0, error: 0 } }}
        stale={false}
        pending={false}
        onRun={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        'No jobs to preview yet. Run the pipeline once to collect jobs, then come back.',
      ),
    ).toBeTruthy();
  });
});
