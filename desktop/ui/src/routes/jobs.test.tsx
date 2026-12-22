// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

const { navigateCalls, searchState } = vi.hoisted(() => ({
  navigateCalls: [] as { readonly to: string; readonly search?: unknown }[],
  searchState: {
    value: { state: 'accepted', sort: 'newest', page: 1 } as Record<string, unknown>,
  },
}));

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    createFileRoute: () => (options: unknown) => ({
      ...(options as Record<string, unknown>),
      useSearch: () => searchState.value,
    }),
    useNavigate: () => (options: { readonly to: string; readonly search?: unknown }) => {
      navigateCalls.push(options);
    },
    Link: ({ to, children, ...props }: { readonly to: string; readonly children?: ReactNode }) => (
      <a href={to} {...props}>
        {children}
      </a>
    ),
  };
});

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

import { api } from '@/lib/api';
import { JobsPage } from './jobs';

const JOB_ROW = {
  state: 'accepted' as const,
  id: 'job_1',
  internalId: 1,
  sourceJobId: 'src-1',
  title: 'Senior Engineer',
  company: 'Acme',
  location: 'Rotterdam',
  scoreStatus: 'complete' as const,
  score: null,
  displayScore: null,
  decision: { status: null, seen: false, hasNote: false },
  filteredAt: '2026-12-19T12:00:00.000Z',
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <JobsPage />
    </QueryClientProvider>,
  );
}

describe('JobsPage', () => {
  beforeEach(() => {
    navigateCalls.length = 0;
    searchState.value = { state: 'accepted', sort: 'newest', page: 1 };
    vi.mocked(api.listJobs).mockResolvedValue({
      schemaVersion: 1,
      state: 'accepted',
      limit: 50,
      offset: 0,
      total: 1,
      returned: 1,
      jobs: [JOB_ROW],
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('lists the jobs of the current view', async () => {
    renderPage();
    expect(await screen.findByText('Senior Engineer')).toBeDefined();
    expect(screen.getByText(/Acme · Rotterdam/)).toBeDefined();
  });

  it('asks the sidecar for the accepted view by default', async () => {
    renderPage();
    await screen.findByText('Senior Engineer');
    expect(api.listJobs).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'accepted', sort: 'newest', page: 1, limit: 50 }),
    );
  });

  it('writes the search query to the URL', async () => {
    renderPage();
    await screen.findByText('Senior Engineer');
    fireEvent.change(screen.getByLabelText('Search jobs'), { target: { value: 'acme' } });
    expect(navigateCalls).toHaveLength(1);
    const call = navigateCalls[0];
    expect(call?.to).toBe('/jobs');
    const build = call?.search as (previous: Record<string, unknown>) => Record<string, unknown>;
    expect(build({ state: 'accepted', sort: 'newest', page: 3 })).toEqual({
      state: 'accepted',
      sort: 'newest',
      q: 'acme',
      page: 1,
    });
  });

  it('returns to the first page when the state changes', async () => {
    renderPage();
    await screen.findByText('Senior Engineer');
    fireEvent.click(screen.getByRole('button', { name: 'Rejected' }));
    const call = navigateCalls[0];
    const build = call?.search as (previous: Record<string, unknown>) => Record<string, unknown>;
    expect(build({ state: 'accepted', sort: 'newest', page: 4 })).toEqual({
      state: 'rejected',
      sort: 'newest',
      page: 1,
    });
  });

  it('explains that the discovery errors belong to the run', async () => {
    searchState.value = { state: 'failed', sort: 'newest', page: 1 };
    renderPage();
    expect(await screen.findByText('Discovery errors belong to the run')).toBeDefined();
    expect(api.listJobs).not.toHaveBeenCalled();
  });

  it('decides several jobs at once', async () => {
    vi.mocked(api.setJobDecisions).mockResolvedValue({ schemaVersion: 1, updated: 1 });
    renderPage();
    await screen.findByText('Senior Engineer');

    fireEvent.click(screen.getByLabelText('Select Senior Engineer'));
    fireEvent.click(await screen.findByRole('button', { name: 'Saved' }));

    await waitFor(() => expect(api.setJobDecisions).toHaveBeenCalledWith([1], 'saved'));
  });

  it('marks a job seen when it is opened', async () => {
    vi.mocked(api.markJobSeen).mockResolvedValue({
      schemaVersion: 1,
      decision: { jobId: 1, status: null, note: null, seenAt: 'now', updatedAt: 'now' },
    });
    renderPage();
    await screen.findByText('Senior Engineer');
    fireEvent.click(screen.getByText('Senior Engineer'));
    await waitFor(() => expect(api.markJobSeen).toHaveBeenCalledWith('job_1'));
  });

  it('shows the empty state when nothing matches, and knows jobs exist', async () => {
    vi.mocked(api.listJobs).mockImplementation((params) =>
      Promise.resolve(
        params?.state === 'all'
          ? {
              schemaVersion: 1,
              state: 'all',
              limit: 1,
              offset: 0,
              total: 3,
              returned: 1,
              jobs: [JOB_ROW],
            }
          : {
              schemaVersion: 1,
              state: 'accepted',
              limit: 50,
              offset: 0,
              total: 0,
              returned: 0,
              jobs: [],
            },
      ),
    );
    renderPage();
    expect(await screen.findByText('No accepted jobs')).toBeDefined();
  });

  it('says so when there are no jobs at all', async () => {
    vi.mocked(api.listJobs).mockResolvedValue({
      schemaVersion: 1,
      state: 'accepted',
      limit: 50,
      offset: 0,
      total: 0,
      returned: 0,
      jobs: [],
    });
    renderPage();
    expect(await screen.findByText('No jobs yet')).toBeDefined();
  });

  it('shows the load failure with a retry', async () => {
    vi.mocked(api.listJobs).mockRejectedValue(new Error('boom'));
    renderPage();
    await waitFor(() => expect(screen.getByText("Couldn't load your jobs")).toBeDefined());
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDefined();
  });
});
