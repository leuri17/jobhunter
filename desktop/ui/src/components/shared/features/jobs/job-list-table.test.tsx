// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { JobListTable } from './job-list-table';
import type { JobRowView } from './job-row-view-model';

const WITH_SCORE: JobRowView = {
  kind: 'job',
  id: 'job_1',
  internalId: 1,
  title: 'Senior Engineer',
  company: 'Acme',
  location: 'Rotterdam',
  discoveredAt: '2026-12-17T12:00:00.000Z',
  age: '3 days ago',
  decision: { status: 'saved', seen: true, hasNote: false },
  score: { value: 85, display: '85.0' },
  extraction: null,
  verdict: 'accepted',
  rejectionReasons: [],
};

const WITHOUT_SCORE: JobRowView = {
  ...WITH_SCORE,
  id: 'job_2',
  internalId: 2,
  title: 'Backend Engineer',
  score: null,
};

const REJECTED: JobRowView = {
  ...WITHOUT_SCORE,
  id: 'job_3',
  internalId: 3,
  title: 'Junior Engineer',
  extraction: null,
  verdict: 'rejected',
  rejectionReasons: ['Excluded company: Globex'],
};

afterEach(cleanup);

describe('JobListTable', () => {
  it('shows the score of a job that has one', () => {
    render(
      <JobListTable
        rows={[WITH_SCORE]}
        showVerdict={false}
        showScoreColumn
        selectedIds={new Set()}
        onToggle={vi.fn()}
        onToggleAll={vi.fn()}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('85.0')).toBeDefined();
  });

  it('never renders a placeholder for a job without a score', () => {
    render(
      <JobListTable
        rows={[WITHOUT_SCORE]}
        showVerdict={false}
        showScoreColumn={false}
        selectedIds={new Set()}
        onToggle={vi.fn()}
        onToggleAll={vi.fn()}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.queryByText('Not scored')).toBeNull();
    expect(screen.queryByText('—')).toBeNull();
  });

  it('labels a job without a score in the score column', () => {
    render(
      <JobListTable
        rows={[WITHOUT_SCORE]}
        showVerdict={false}
        showScoreColumn
        selectedIds={new Set()}
        onToggle={vi.fn()}
        onToggleAll={vi.fn()}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('Not scored')).toBeDefined();
  });

  it('shows the rejection reasons of a rejected job', () => {
    render(
      <JobListTable
        rows={[REJECTED]}
        showVerdict={false}
        showScoreColumn={false}
        selectedIds={new Set()}
        onToggle={vi.fn()}
        onToggleAll={vi.fn()}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('Excluded company: Globex')).toBeDefined();
  });

  it('shows the verdict only where the verdict varies', () => {
    const { rerender } = render(
      <JobListTable
        rows={[WITH_SCORE]}
        showVerdict={false}
        showScoreColumn={false}
        selectedIds={new Set()}
        onToggle={vi.fn()}
        onToggleAll={vi.fn()}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.queryByText('Accepted')).toBeNull();
    rerender(
      <JobListTable
        rows={[WITH_SCORE]}
        showVerdict
        showScoreColumn={false}
        selectedIds={new Set()}
        onToggle={vi.fn()}
        onToggleAll={vi.fn()}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('Accepted')).toBeDefined();
  });

  it('opens the job when its title is clicked', () => {
    const onOpen = vi.fn();
    render(
      <JobListTable
        rows={[WITH_SCORE]}
        showVerdict={false}
        showScoreColumn={false}
        selectedIds={new Set()}
        onToggle={vi.fn()}
        onToggleAll={vi.fn()}
        onOpen={onOpen}
      />,
    );
    fireEvent.click(screen.getByText('Senior Engineer'));
    expect(onOpen).toHaveBeenCalledWith(0);
  });
});
