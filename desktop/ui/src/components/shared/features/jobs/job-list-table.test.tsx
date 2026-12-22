// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/components/ui/tooltip';
import { JobListTable } from './job-list-table';
import type { JobRowViewModel } from './job-row-view-model';
import type { JobState } from './jobs-search-schema';

afterEach(cleanup);

const NO_DECISION = { status: null, seen: false, hasNote: false } as const;

function jobRow(overrides: Partial<Extract<JobRowViewModel, { kind: 'job' }>> = {}) {
  return {
    kind: 'job',
    id: 'job_1',
    internalId: 1,
    title: 'Senior Frontend Engineer',
    company: 'Canonical Corp',
    location: 'Berlin',
    firstDiscoveredAt: '2026-12-19T12:00:00.000Z',
    age: '3 days ago',
    decision: NO_DECISION,
    score: 82,
    displayScore: '82.0',
    extraction: 'complete',
    verdict: 'accepted',
    rejectionReasons: [],
    ...overrides,
  } satisfies Extract<JobRowViewModel, { kind: 'job' }>;
}

function renderTable(
  rows: readonly JobRowViewModel[],
  options: { state?: JobState; selected?: ReadonlySet<number> } = {},
) {
  const onOpen = vi.fn();
  const onToggleRow = vi.fn();
  const onToggleAll = vi.fn();
  render(
    <TooltipProvider>
      <JobListTable
        rows={rows}
        state={options.state ?? 'accepted'}
        selected={options.selected ?? new Set()}
        onOpen={onOpen}
        onToggleRow={onToggleRow}
        onToggleAll={onToggleAll}
      />
    </TooltipProvider>,
  );
  return { onOpen, onToggleRow, onToggleAll };
}

describe('JobListTable', () => {
  it('shows the title, the meta line and the age of every row', () => {
    renderTable([
      jobRow(),
      jobRow({
        id: 'job_2',
        internalId: 2,
        title: 'Platform Engineer',
        company: 'Acme',
        location: null,
        score: null,
        displayScore: null,
        age: '2 weeks ago',
      }),
    ]);

    expect(screen.getByRole('button', { name: 'Senior Frontend Engineer' })).toBeDefined();
    expect(screen.getByText('Canonical Corp · Berlin · 3 days ago')).toBeDefined();
    // A missing location is omitted, never rendered as "(unknown)".
    expect(screen.getByText('Acme · 2 weeks ago')).toBeDefined();
  });

  it('names an untitled job', () => {
    renderTable([jobRow({ title: '' })]);
    expect(screen.getByRole('button', { name: 'Untitled job' })).toBeDefined();
  });

  it('renders the score as a chip wherever one exists', () => {
    renderTable([jobRow()]);
    expect(screen.getByText('82.0')).toBeDefined();
  });

  it('renders no score chip and no placeholder for a row without a score', () => {
    renderTable([jobRow({ score: null, displayScore: null })]);
    expect(screen.queryByText('Not scored')).toBeNull();
    expect(screen.queryByText('—')).toBeNull();
    expect(screen.queryByText('Score:')).toBeNull();
  });

  it('shows the score column in the scored and all views, with Not scored for an unscored row', () => {
    renderTable([jobRow({ score: null, displayScore: null })], { state: 'all' });
    expect(screen.getByRole('columnheader', { name: 'Score' })).toBeDefined();
    expect(screen.getByText('Not scored')).toBeDefined();

    cleanup();
    renderTable([jobRow({ score: null, displayScore: null })], { state: 'accepted' });
    expect(screen.queryByRole('columnheader', { name: 'Score' })).toBeNull();
    expect(screen.queryByText('Not scored')).toBeNull();
  });

  it('shows the triage badge: New when unseen, the status otherwise, nothing when seen without one', () => {
    renderTable([
      jobRow({ id: 'job_1', internalId: 1 }),
      jobRow({
        id: 'job_2',
        internalId: 2,
        decision: { status: 'saved', seen: true, hasNote: false },
      }),
      jobRow({
        id: 'job_3',
        internalId: 3,
        decision: { status: null, seen: true, hasNote: false },
      }),
    ]);

    expect(screen.getByText('New')).toBeDefined();
    expect(screen.getByText('Saved')).toBeDefined();
    expect(screen.getAllByText('Triage status:')).toHaveLength(2);
  });

  it('shows a note indicator when the decision carries a note', () => {
    renderTable([jobRow({ decision: { status: null, seen: true, hasNote: true } })]);
    expect(screen.getByRole('img', { name: 'Has a note' })).toBeDefined();
  });

  it('shows the filter verdict only where it varies', () => {
    renderTable([jobRow()], { state: 'accepted' });
    expect(screen.queryByText('Accepted')).toBeNull();

    cleanup();
    renderTable([jobRow({ verdict: 'rejected' })], { state: 'all' });
    expect(screen.getByText('Rejected')).toBeDefined();
  });

  it('shows the extraction status when a job was not extracted completely', () => {
    renderTable([jobRow({ extraction: 'partial' })]);
    expect(screen.getByText('Partial extraction')).toBeDefined();

    cleanup();
    renderTable([jobRow({ extraction: 'failed' })]);
    expect(screen.getByText('Extraction failed')).toBeDefined();

    cleanup();
    renderTable([jobRow()]);
    expect(screen.queryByText('Partial extraction')).toBeNull();
  });

  it('shows at most three rejection reasons and counts the rest', () => {
    renderTable([
      jobRow({
        verdict: 'rejected',
        rejectionReasons: [
          'excluded_company:Acme',
          'title_excluded_keyword:junior:junior',
          'description_excluded_keyword:php:php',
          'seniority_exceeds_maximum:staff',
          'unsupported_language:de',
        ],
      }),
    ]);

    expect(screen.getByText('Excluded company: Acme')).toBeDefined();
    expect(screen.getByText("Title contains excluded keyword 'junior'")).toBeDefined();
    expect(screen.getByText("Description contains excluded keyword 'php'")).toBeDefined();
    expect(screen.queryByText('Seniority is above the maximum (detected staff)')).toBeNull();
    expect(screen.getByText('+2 more')).toBeDefined();
  });

  it('renders a problem row with its diagnostics instead of a meta line', () => {
    renderTable([
      {
        kind: 'problem',
        id: 'job_9',
        internalId: 9,
        title: 'Partial Engineer',
        company: null,
        firstDiscoveredAt: '2026-12-19T12:00:00.000Z',
        age: '3 days ago',
        decision: NO_DECISION,
        score: null,
        displayScore: null,
        extraction: 'partial',
        diagnostics: [
          { label: 'LinkedIn id', value: 'src-9' },
          { label: 'Error', value: 'partial_extraction' },
        ],
      },
    ]);

    expect(screen.getByRole('button', { name: 'Partial Engineer' })).toBeDefined();
    expect(screen.getByText('3 days ago')).toBeDefined();
    expect(screen.getByText('LinkedIn id: src-9')).toBeDefined();
    expect(screen.getByText('Error: partial_extraction')).toBeDefined();
  });

  it('shows the company and the age of a problem row that has one', () => {
    renderTable([
      {
        kind: 'problem',
        id: 'job_10',
        internalId: 10,
        title: 'Platform Engineer',
        company: 'Hooli',
        firstDiscoveredAt: '2026-12-19T12:00:00.000Z',
        age: '3 days ago',
        decision: NO_DECISION,
        score: null,
        displayScore: null,
        extraction: 'complete',
        diagnostics: [{ label: 'Error', value: 'filter_error' }],
      },
    ]);

    expect(screen.getByText('Hooli · 3 days ago')).toBeDefined();
    expect(screen.getByText('Error: filter_error')).toBeDefined();
  });

  it('opens a job from its title', () => {
    const row = jobRow();
    const { onOpen } = renderTable([row]);
    fireEvent.click(screen.getByRole('button', { name: 'Senior Frontend Engineer' }));
    expect(onOpen).toHaveBeenCalledWith(row);
  });

  it('selects a row and the whole page', () => {
    const { onToggleRow, onToggleAll } = renderTable([jobRow()], { selected: new Set() });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Senior Frontend Engineer' }));
    expect(onToggleRow).toHaveBeenCalledWith(1, false);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all jobs on this page' }), {
      shiftKey: true,
    });
    expect(onToggleAll).toHaveBeenCalledTimes(1);
  });
});
