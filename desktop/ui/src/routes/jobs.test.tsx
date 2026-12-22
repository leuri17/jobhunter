// @vitest-environment happy-dom
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { JobListRow } from '@/lib/types';
import type { GetJobResponse, ListJobsResponse, SetJobDecisionResponse } from '@/lib/types';
import type { JobsSearch } from '@/components/shared/features/jobs/jobs-search-schema';

const { linkProps } = vi.hoisted(() => ({
  linkProps: [] as { to: string | undefined; search: unknown }[],
}));

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    createFileRoute: () => (options: unknown) => options,
    Link: ({ to, search, children }: { to?: string; search?: unknown; children?: ReactNode }) => {
      linkProps.push({ to, search });
      return <a href={to ?? '#'}>{children}</a>;
    },
  };
});

vi.mock('@/components/ui/toast', () => ({ toast: { add: vi.fn(), close: vi.fn() } }));

vi.mock('@/lib/api', () => ({
  ApiError: class extends Error {
    constructor(
      public readonly status: number,
      public readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
  api: {
    listJobs: vi.fn(),
    getJob: vi.fn(),
    setJobDecision: vi.fn(),
    setJobDecisions: vi.fn(),
    markJobSeen: vi.fn(),
  },
}));

const { api, ApiError } = await import('@/lib/api');
const { JobsPage } = await import('./jobs');

const DECISION = { status: null, seen: false, hasNote: false } as const;

function acceptedRow(id: number, title: string): JobListRow {
  return {
    state: 'accepted',
    id: `job_${id}`,
    internalId: id,
    sourceJobId: `src-${id}`,
    title,
    company: 'Canonical Corp',
    location: 'Berlin',
    scoreStatus: 'complete',
    filteredAt: '2026-12-19T12:00:00.000Z',
    firstDiscoveredAt: '2026-12-19T12:00:00.000Z',
    score: 82,
    displayScore: '82.0',
    decision: DECISION,
    extraction: 'complete',
  };
}

function listResponse(
  jobs: readonly JobListRow[],
  overrides: Partial<ListJobsResponse> = {},
): ListJobsResponse {
  return {
    schemaVersion: 1,
    state: 'accepted',
    limit: 50,
    offset: 0,
    total: jobs.length,
    returned: jobs.length,
    jobs,
    ...overrides,
  };
}

const ROWS = [acceptedRow(1, 'Senior Frontend Engineer'), acceptedRow(2, 'Platform Engineer')];

let allTotal = 2;

beforeEach(() => {
  vi.clearAllMocks();
  linkProps.length = 0;
  allTotal = 2;
  vi.mocked(api.listJobs).mockImplementation((params) => {
    if (params.state === 'all') {
      return Promise.resolve(listResponse([], { state: 'all', total: allTotal }));
    }
    return Promise.resolve(listResponse(ROWS));
  });
  vi.mocked(api.getJob).mockResolvedValue({
    schemaVersion: 1,
    id: 'job_1',
    title: 'Senior Frontend Engineer',
  } as unknown as GetJobResponse);
  vi.mocked(api.setJobDecision).mockResolvedValue({
    schemaVersion: 1,
    decision: { jobId: 1, status: 'saved', note: null, seenAt: 'now', updatedAt: 'now' },
  });
  vi.mocked(api.setJobDecisions).mockResolvedValue({ schemaVersion: 1, updated: 1 });
  vi.mocked(api.markJobSeen).mockResolvedValue({
    schemaVersion: 1,
    decision: { jobId: 1, status: null, note: null, seenAt: 'now', updatedAt: 'now' },
  });
});

function createDeferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

afterEach(cleanup);

function renderPage(search: Partial<JobsSearch> = {}) {
  const onNavigate = vi.fn();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <JobsPage
        search={{ state: 'accepted', sort: 'newest', page: 1, ...search }}
        onNavigate={onNavigate}
      />
    </QueryClientProvider>,
  );
  return { onNavigate, queryClient };
}

describe('JobsPage', () => {
  it('asks for the accepted view, newest first, page 1', async () => {
    renderPage();
    await waitFor(() => expect(api.listJobs).toHaveBeenCalled());
    expect(api.listJobs).toHaveBeenCalledWith({
      state: 'accepted',
      limit: 50,
      page: 1,
      sort: 'newest',
    });
  });

  it('renders the rows, the pager and the shortcut hint', async () => {
    renderPage();
    expect(await screen.findByText('Senior Frontend Engineer')).toBeDefined();
    expect(screen.getByText('Platform Engineer')).toBeDefined();
    expect(screen.getByText('1–2 of 2')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Previous' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    expect(screen.getByText(/j\/k move/)).toBeDefined();
  });

  it('announces the result count', async () => {
    renderPage();
    await screen.findByText('Senior Frontend Engineer');
    expect(screen.getByTestId('jobs-live-region').textContent).toContain('2 jobs, page 1 of 1');
  });

  it('switches tabs by writing the URL', async () => {
    const { onNavigate } = renderPage();
    await screen.findByText('Senior Frontend Engineer');
    fireEvent.click(screen.getByRole('tab', { name: 'Problems' }));
    expect(onNavigate).toHaveBeenCalledWith({ state: 'partial', page: 1 });
  });

  it('clears the minimum score when the view changes', async () => {
    const { onNavigate } = renderPage({ state: 'scored', minScore: 70 });
    await screen.findByRole('spinbutton', { name: 'Minimum score' });
    fireEvent.click(screen.getByRole('button', { name: 'Accepted' }));
    expect(onNavigate).toHaveBeenCalledWith({
      state: 'accepted',
      page: 1,
      minScore: undefined,
    });
  });

  it('clamps a page past the end', async () => {
    vi.mocked(api.listJobs).mockResolvedValue(
      listResponse([], { offset: 200, total: 2, returned: 0 }),
    );
    const { onNavigate } = renderPage({ page: 5 });
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith({ page: 1 }, { replace: true }));
  });

  it('says there are no jobs at all when the library is empty', async () => {
    allTotal = 0;
    vi.mocked(api.listJobs).mockImplementation((params) =>
      Promise.resolve(
        params.state === 'all'
          ? listResponse([], { state: 'all', total: 0 })
          : listResponse([], { total: 0 }),
      ),
    );
    renderPage();
    expect(await screen.findByText('No jobs yet')).toBeDefined();
    expect(linkProps.some((link) => link.to === '/pipeline')).toBe(true);
  });

  it('says nothing was accepted when jobs exist', async () => {
    allTotal = 12;
    vi.mocked(api.listJobs).mockImplementation((params) =>
      Promise.resolve(
        params.state === 'all'
          ? listResponse([], { state: 'all', total: 12 })
          : listResponse([], { total: 0 }),
      ),
    );
    renderPage();
    expect(await screen.findByText('No accepted jobs')).toBeDefined();
    expect(screen.queryByText('No jobs yet')).toBeNull();
  });

  it('offers to clear the filters when a filtered view is empty', async () => {
    allTotal = 12;
    vi.mocked(api.listJobs).mockImplementation((params) =>
      Promise.resolve(
        params.state === 'all'
          ? listResponse([], { state: 'all', total: 12 })
          : listResponse([], { total: 0 }),
      ),
    );
    const { onNavigate } = renderPage({ q: 'senior' });
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
    expect(onNavigate).toHaveBeenCalledWith({
      q: undefined,
      run: undefined,
      triage: undefined,
      minScore: undefined,
      page: 1,
    });
  });

  it('explains state=failed without asking for a list', async () => {
    renderPage({ state: 'failed' });
    expect(await screen.findByText('Discovery errors belong to their run')).toBeDefined();
    expect(api.listJobs).not.toHaveBeenCalled();
  });

  it('reports a load failure with a retry', async () => {
    vi.mocked(api.listJobs).mockRejectedValue(new Error('boom'));
    renderPage();
    expect(await screen.findByText("Couldn't load your jobs")).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(api.listJobs).toHaveBeenCalledTimes(2));
  });

  it('opens the interim detail drawer from a row title', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
    await waitFor(() => expect(api.getJob).toHaveBeenCalledWith('job_1'));
  });

  it('marks the job seen and invalidates the list silently when a job is opened', async () => {
    const { queryClient } = renderPage();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    fireEvent.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));

    await waitFor(() => expect(api.markJobSeen).toHaveBeenCalledWith('job_1'));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['jobs'], refetchType: 'none' }),
    );
    expect(screen.queryByTestId('api-error-dialog')).toBeNull();
  });

  it('decides the focused row with the keyboard and announces it once the write resolves', async () => {
    renderPage();
    await screen.findByText('Senior Frontend Engineer');

    fireEvent.keyDown(document.body, { key: 'j' });
    fireEvent.keyDown(document.body, { key: 's' });

    await waitFor(() =>
      expect(api.setJobDecision).toHaveBeenCalledWith('job_1', { status: 'saved' }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('jobs-triage-live-region').textContent).toContain(
        'Saved: Senior Frontend Engineer',
      ),
    );
  });

  it('keeps a single-row decision failure in a dialog with a retry', async () => {
    vi.mocked(api.setJobDecision).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
    renderPage();
    await screen.findByText('Senior Frontend Engineer');

    fireEvent.keyDown(document.body, { key: 'j' });
    fireEvent.keyDown(document.body, { key: 's' });

    expect(await screen.findByTestId('api-error-dialog')).toBeDefined();
    expect(api.setJobDecision).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('api-error-dialog-action'));
    await waitFor(() => expect(api.setJobDecision).toHaveBeenCalledTimes(2));
  });

  it('does not call the library empty when every job is hidden', async () => {
    vi.mocked(api.listJobs).mockImplementation((params) => {
      if (params.state === 'all' && params.triage === 'hidden') {
        return Promise.resolve(listResponse([], { state: 'all', total: 3 }));
      }
      if (params.state === 'all') {
        return Promise.resolve(listResponse([], { state: 'all', total: 0 }));
      }
      return Promise.resolve(listResponse([], { total: 0 }));
    });
    renderPage();

    expect(await screen.findByText('Nothing left in this view')).toBeDefined();
    expect(screen.queryByText('No jobs yet')).toBeNull();
  });

  it('falls back to the view copy when the library probe fails', async () => {
    vi.mocked(api.listJobs).mockImplementation((params) =>
      params.state === 'all'
        ? Promise.reject(new ApiError(500, 'internal_error', 'boom'))
        : Promise.resolve(listResponse([], { total: 0 })),
    );
    renderPage();

    expect(await screen.findByText('No accepted jobs')).toBeDefined();
    expect(screen.queryAllByTestId('list-skeleton-row')).toHaveLength(0);
  });

  it('keeps the selection and offers a retry when a bulk write fails', async () => {
    vi.mocked(api.setJobDecisions).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
    renderPage();

    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'Select Senior Frontend Engineer' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }));

    expect(await screen.findByTestId('api-error-dialog')).toBeDefined();
    expect(screen.getByText('1 job selected')).toBeDefined();
    expect(api.setJobDecisions).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('api-error-dialog-action'));
    await waitFor(() => expect(api.setJobDecisions).toHaveBeenCalledTimes(2));
  });

  it('clears the selection only after the bulk write resolves', async () => {
    const pending = createDeferred<{ schemaVersion: 1; updated: number }>();
    vi.mocked(api.setJobDecisions).mockReturnValue(pending.promise);
    renderPage();

    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'Select Senior Frontend Engineer' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }));

    expect(screen.getByText('1 job selected')).toBeDefined();

    await act(async () => {
      pending.resolve({ schemaVersion: 1, updated: 1 });
      await pending.promise;
    });

    await waitFor(() => expect(screen.queryByText('1 job selected')).toBeNull());
  });

  it('drops the selection when the search params change', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const onNavigate = vi.fn();
    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <JobsPage search={{ state: 'accepted', sort: 'newest', page: 1 }} onNavigate={onNavigate} />
      </QueryClientProvider>,
    );

    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'Select Senior Frontend Engineer' }),
    );
    expect(screen.getByText('1 job selected')).toBeDefined();

    rerender(
      <QueryClientProvider client={queryClient}>
        <JobsPage search={{ state: 'rejected', sort: 'newest', page: 1 }} onNavigate={onNavigate} />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.queryByText('1 job selected')).toBeNull());
  });

  describe('hiding a job', () => {
    it('announces the undo only after the write resolves', async () => {
      const pending = createDeferred<SetJobDecisionResponse>();
      vi.mocked(api.setJobDecision).mockReturnValue(pending.promise);
      renderPage();
      await screen.findByText('Senior Frontend Engineer');

      fireEvent.keyDown(document.body, { key: 'j' });
      fireEvent.keyDown(document.body, { key: 'h' });

      await waitFor(() =>
        expect(api.setJobDecision).toHaveBeenCalledWith('job_1', { status: 'hidden' }),
      );
      expect(screen.getByTestId('jobs-triage-live-region').textContent).not.toContain('Undo');

      await act(async () => {
        pending.resolve({
          schemaVersion: 1,
          decision: { jobId: 1, status: 'hidden', note: null, seenAt: 'now', updatedAt: 'now' },
        });
        await pending.promise;
      });

      await waitFor(() =>
        expect(screen.getByTestId('jobs-triage-live-region').textContent).toContain(
          'Hidden: Senior Frontend Engineer. Undo available — press u.',
        ),
      );
    });

    it('adds the undo shortcut to the hint line only while an undo is pending', async () => {
      renderPage();
      await screen.findByText('Senior Frontend Engineer');
      expect(screen.getByText(/j\/k move/).textContent).not.toContain('u undo');

      fireEvent.keyDown(document.body, { key: 'j' });
      fireEvent.keyDown(document.body, { key: 'h' });

      await waitFor(() => expect(screen.getByText(/j\/k move/).textContent).toContain('u undo'));
    });

    it('undoes with the u key and restores the previous status', async () => {
      renderPage();
      await screen.findByText('Senior Frontend Engineer');

      fireEvent.keyDown(document.body, { key: 'j' });
      fireEvent.keyDown(document.body, { key: 'h' });
      await waitFor(() =>
        expect(api.setJobDecision).toHaveBeenCalledWith('job_1', { status: 'hidden' }),
      );

      vi.mocked(api.setJobDecision).mockClear();
      fireEvent.keyDown(document.body, { key: 'u' });

      await waitFor(() =>
        expect(api.setJobDecision).toHaveBeenCalledWith('job_1', { status: null }),
      );
    });

    it('says nothing when the hide fails', async () => {
      vi.mocked(api.setJobDecision).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
      renderPage();
      await screen.findByText('Senior Frontend Engineer');

      fireEvent.keyDown(document.body, { key: 'j' });
      fireEvent.keyDown(document.body, { key: 'h' });

      expect(await screen.findByTestId('api-error-dialog')).toBeDefined();
      expect(screen.getByTestId('jobs-triage-live-region').textContent).not.toContain('Hidden');
      expect(screen.getByTestId('jobs-triage-live-region').textContent).not.toContain('Undo');
      expect(screen.getByText(/j\/k move/).textContent).not.toContain('u undo');
    });

    it('announces the undo for a bulk hide', async () => {
      renderPage();
      fireEvent.click(
        await screen.findByRole('checkbox', { name: 'Select Senior Frontend Engineer' }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Hidden' }));

      await waitFor(() =>
        expect(screen.getByTestId('jobs-triage-live-region').textContent).toContain(
          'Undo available — press u.',
        ),
      );
    });
  });
});
