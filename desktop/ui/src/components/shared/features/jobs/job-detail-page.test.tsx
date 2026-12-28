// @vitest-environment happy-dom
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { api } from '@/lib/api';
import { jobPayload, listPage, acceptedRow } from './job-test-fixtures';
import { filterHistoryRow, historyPayload, scoreHistoryRow } from './job-test-fixtures';
import { jobsListQueryKey } from './jobs-list-query';
import { jobsListSession } from './jobs-list-session';
import { withSearchDefaults } from './jobs-search-schema';
import { JobDetailPage } from './job-detail-page';
import type { GetJobResponse, ListJobsResponse } from '@/lib/types';

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    Link: ({
      to,
      children,
      ...rest
    }: { to?: string; children?: ReactNode } & Record<string, unknown>) => (
      <a href={typeof to === 'string' ? to : '#'} {...rest}>
        {children}
      </a>
    ),
  };
});

const { toastSeq } = vi.hoisted(() => ({ toastSeq: { n: 0 } }));

vi.mock('@/components/ui/toast', () => ({
  toast: {
    // The real manager returns the toast's id, which the pending-undo map keys on.
    add: vi.fn(() => `toast-${++toastSeq.n}`),
    close: vi.fn(),
  },
}));
vi.mock('@/lib/open-external', () => ({ openExternal: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ApiError: actual.ApiError,
    api: {
      getJob: vi.fn(),
      getJobHistory: vi.fn(),
      listJobs: vi.fn(),
      setJobDecision: vi.fn(),
      setJobDecisions: vi.fn(),
      markJobSeen: vi.fn(),
    },
  };
});

const SEARCH = withSearchDefaults({});

function payload(overrides: Partial<GetJobResponse> = {}): GetJobResponse {
  return {
    ...jobPayload(7, null),
    title: 'Senior Frontend Engineer',
    company: 'Canonical Corp',
    location: 'Berlin',
    ...overrides,
  };
}

const DECISION = {
  schemaVersion: 1 as const,
  decision: { jobId: 7, status: 'saved' as const, note: null, seenAt: 'now', updatedAt: 'now' },
};

function renderPage(
  options: {
    jobId?: string;
    list?: ListJobsResponse;
    seedList?: boolean;
  } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      // Mirrors the app's query client: a fresh cached page is reused, not refetched.
      queries: { retry: false, staleTime: 5_000 },
      mutations: { retry: false },
    },
  });
  if (options.seedList === true && options.list !== undefined) {
    queryClient.setQueryData(jobsListQueryKey(SEARCH), options.list);
  }
  const onOpenJob = vi.fn();
  const onBack = vi.fn();
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <JobDetailPage
        jobId={options.jobId ?? 'job_7'}
        search={SEARCH}
        onOpenJob={onOpenJob}
        onBack={onBack}
      />
    </QueryClientProvider>,
  );
  return { queryClient, onOpenJob, onBack, unmount };
}

beforeEach(() => {
  jobsListSession.returnFocusJobId = null;
  vi.mocked(api.getJob).mockResolvedValue(payload());
  vi.mocked(api.getJobHistory).mockResolvedValue({
    schemaVersion: 1,
    filterResults: [],
    scoreResults: [],
  });
  vi.mocked(api.listJobs).mockResolvedValue(
    listPage([acceptedRow(1, null, true), acceptedRow(7, null, true)], { total: 2 }),
  );
  vi.mocked(api.setJobDecision).mockResolvedValue(DECISION);
  vi.mocked(api.setJobDecisions).mockResolvedValue({ schemaVersion: 1, updated: 1 });
  vi.mocked(api.markJobSeen).mockResolvedValue(DECISION);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('JobDetailPage', () => {
  describe('mark-seen', () => {
    it('never blocks reading when marking the job seen fails', async () => {
      vi.mocked(api.markJobSeen).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
      renderPage();

      expect(
        await screen.findByRole('heading', { name: 'Senior Frontend Engineer' }),
      ).toBeDefined();
      expect(screen.getByText(/Canonical Corp · Berlin/)).toBeDefined();
      expect(screen.queryByTestId('api-error-dialog')).toBeNull();
      expect(screen.queryByText("Couldn't load this job")).toBeNull();
      expect(screen.queryAllByTestId('list-skeleton-row')).toHaveLength(0);
      await waitFor(() => expect(api.markJobSeen).toHaveBeenCalledTimes(1));
    });

    it('does not disable the triage controls while marking the job seen', async () => {
      vi.mocked(api.markJobSeen).mockReturnValue(new Promise(() => undefined));
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      expect(screen.getByRole('button', { name: 'Saved' })).toHaveProperty('disabled', false);
      expect(screen.getByRole('button', { name: 'Save note' })).toHaveProperty('disabled', true);
    });

    it('invalidates the cached list so the New badge clears on the way back', async () => {
      const { queryClient } = renderPage();
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      await waitFor(() =>
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ['jobs'], refetchType: 'none' }),
      );
    });

    it('marks the job seen only once per job id', async () => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      const { rerender } = render(
        <QueryClientProvider client={queryClient}>
          <JobDetailPage jobId="job_7" search={SEARCH} onOpenJob={vi.fn()} onBack={vi.fn()} />
        </QueryClientProvider>,
      );
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });
      await waitFor(() => expect(api.markJobSeen).toHaveBeenCalledTimes(1));

      rerender(
        <QueryClientProvider client={queryClient}>
          <JobDetailPage jobId="job_7" search={SEARCH} onOpenJob={vi.fn()} onBack={vi.fn()} />
        </QueryClientProvider>,
      );
      await act(async () => {
        await queryClient.invalidateQueries({ queryKey: ['job', 'job_7'] });
      });

      expect(api.markJobSeen).toHaveBeenCalledTimes(1);
    });

    it('marks the next job seen when the route param changes', async () => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      vi.mocked(api.getJob).mockImplementation(async (id: string) =>
        payload({ id, internalId: id === 'job_8' ? 8 : 7 }),
      );
      const { rerender } = render(
        <QueryClientProvider client={queryClient}>
          <JobDetailPage jobId="job_7" search={SEARCH} onOpenJob={vi.fn()} onBack={vi.fn()} />
        </QueryClientProvider>,
      );
      await waitFor(() => expect(api.markJobSeen).toHaveBeenCalledWith('job_7'));

      rerender(
        <QueryClientProvider client={queryClient}>
          <JobDetailPage jobId="job_8" search={SEARCH} onOpenJob={vi.fn()} onBack={vi.fn()} />
        </QueryClientProvider>,
      );

      await waitFor(() => expect(api.markJobSeen).toHaveBeenCalledWith('job_8'));
    });
  });

  describe('states', () => {
    it('shows a header skeleton and three section skeletons while loading', () => {
      vi.mocked(api.getJob).mockReturnValue(new Promise(() => undefined));
      renderPage();

      expect(screen.getAllByTestId('detail-section-skeleton')).toHaveLength(3);
      expect(screen.getByTestId('detail-header-skeleton')).toBeDefined();
    });

    it('says the job is not in the library and offers a way back', async () => {
      vi.mocked(api.getJob).mockRejectedValue(
        new ApiError(400, 'jobs_show_not_found', 'no job found'),
      );
      renderPage();

      expect(await screen.findByText("This job isn't in your library")).toBeDefined();
      expect(screen.getByRole('link', { name: 'Back to jobs' })).toBeDefined();
    });

    it('treats a malformed identifier as not found', async () => {
      vi.mocked(api.getJob).mockRejectedValue(
        new ApiError(400, 'jobs_show_invalid_identifier', 'bad id'),
      );
      renderPage();

      expect(await screen.findByText("This job isn't in your library")).toBeDefined();
    });

    it('reports a load failure with a retry', async () => {
      vi.mocked(api.getJob).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
      renderPage();

      expect(await screen.findByText("Couldn't load this job")).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(api.getJob).toHaveBeenCalledTimes(2));
    });

    it('flags a partial extraction and a failed scoring attempt', async () => {
      vi.mocked(api.getJob).mockResolvedValue(
        payload({
          extractionStatus: 'partial',
          description: null,
          currentScore: {
            ...payload().currentScore,
            success: false,
            errorCode: 'scoring_provider_error',
          },
        }),
      );
      renderPage();

      expect(await screen.findByText('Partial extraction')).toBeDefined();
      expect(screen.getByText('Missing: description')).toBeDefined();
      expect(
        screen.getByText('Last scoring attempt failed (scoring_provider_error)'),
      ).toBeDefined();
    });
  });

  describe('triage', () => {
    it('sets a status from the keyboard', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.keyDown(document.body, { key: 's' });

      await waitFor(() =>
        expect(api.setJobDecision).toHaveBeenCalledWith('job_7', { status: 'saved' }),
      );
    });

    it('sets a status from the segmented control', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.click(screen.getByRole('button', { name: 'Applied' }));

      await waitFor(() =>
        expect(api.setJobDecision).toHaveBeenCalledWith('job_7', { status: 'applied' }),
      );
    });

    it('saves a note', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.change(screen.getByRole('textbox', { name: 'Notes' }), {
        target: { value: 'call back' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save note' }));

      await waitFor(() =>
        expect(api.setJobDecision).toHaveBeenCalledWith('job_7', { note: 'call back' }),
      );
    });

    it('surfaces a failed triage write in a dialog', async () => {
      vi.mocked(api.setJobDecision).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.keyDown(document.body, { key: 's' });

      expect(await screen.findByTestId('api-error-dialog')).toBeDefined();
    });

    it('retries the failed triage write from the dialog', async () => {
      vi.mocked(api.setJobDecision).mockRejectedValueOnce(
        new ApiError(500, 'internal_error', 'boom'),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.keyDown(document.body, { key: 's' });
      expect(await screen.findByTestId('api-error-dialog')).toBeDefined();

      fireEvent.click(screen.getByTestId('api-error-dialog-action'));

      await waitFor(() => expect(api.setJobDecision).toHaveBeenCalledTimes(2));
    });

    it('retries a failed note save from the dialog', async () => {
      vi.mocked(api.setJobDecision).mockRejectedValueOnce(
        new ApiError(500, 'internal_error', 'boom'),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.change(screen.getByRole('textbox', { name: 'Notes' }), {
        target: { value: 'call back' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
      expect(await screen.findByTestId('api-error-dialog')).toBeDefined();

      fireEvent.click(screen.getByTestId('api-error-dialog-action'));

      await waitFor(() => expect(api.setJobDecision).toHaveBeenCalledTimes(2));
    });

    it('announces a retry that lands', async () => {
      vi.mocked(api.setJobDecision).mockRejectedValueOnce(
        new ApiError(500, 'internal_error', 'boom'),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.keyDown(document.body, { key: 's' });
      expect(await screen.findByTestId('api-error-dialog')).toBeDefined();

      fireEvent.click(screen.getByTestId('api-error-dialog-action'));

      await waitFor(() =>
        expect(screen.getByTestId('job-detail-live-region').textContent).toContain(
          'Marked as saved',
        ),
      );
    });
  });

  describe('shortcut hint', () => {
    it('lists the shortcuts and offers undo only while one is pending', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      const hint = screen.getByTestId('job-detail-shortcuts');
      expect(hint.textContent).toContain('j/k');
      expect(hint.textContent).toContain('Esc');
      expect(hint.textContent).not.toContain('u undo');

      fireEvent.keyDown(document.body, { key: 'h' });

      await waitFor(() =>
        expect(screen.getByTestId('job-detail-shortcuts').textContent).toContain('u undo'),
      );
    });
  });

  describe('reading order', () => {
    function assertOrder(elements: readonly Element[]): void {
      for (let index = 1; index < elements.length; index += 1) {
        const previous = elements[index - 1];
        const next = elements[index];
        expect(previous).toBeDefined();
        expect(next).toBeDefined();
        if (previous === undefined || next === undefined) return;
        expect(
          previous.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      }
    }

    it('renders verdict, description, history, model & usage and raw payload in that order', async () => {
      vi.mocked(api.getJob).mockResolvedValue(
        payload({
          currentFilter: { ...payload().currentFilter, hasHistory: true },
          currentScore: {
            ...payload().currentScore,
            overallScore: 82,
            displayScore: '82.0',
            success: true,
            hasHistory: true,
          },
        }),
      );
      vi.mocked(api.getJobHistory).mockResolvedValue(
        historyPayload(
          [filterHistoryRow({ id: 2, active: true }), filterHistoryRow({ id: 1 })],
          [scoreHistoryRow({ id: 2, active: true }), scoreHistoryRow({ id: 1 })],
        ),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });
      await screen.findByRole('button', { name: 'History' });

      assertOrder([
        screen.getByRole('heading', { name: 'Filter verdict' }),
        screen.getByRole('heading', { name: 'Description' }),
        screen.getByRole('button', { name: 'History' }),
        screen.getByRole('button', { name: 'Model & usage' }),
        screen.getByRole('button', { name: 'Raw payload' }),
      ]);
    });

    it('puts the score section between the description and the history', async () => {
      vi.mocked(api.getJob).mockResolvedValue(
        payload({
          currentScore: {
            ...payload().currentScore,
            overallScore: 82,
            displayScore: '82.0',
            success: true,
            hasHistory: true,
          },
        }),
      );
      vi.mocked(api.getJobHistory).mockResolvedValue(
        historyPayload([], [scoreHistoryRow({ id: 2, active: true }), scoreHistoryRow({ id: 1 })]),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Score' });
      await screen.findByRole('button', { name: 'History' });

      assertOrder([
        screen.getByRole('heading', { name: 'Description' }),
        screen.getByRole('heading', { name: 'Score' }),
        screen.getByRole('button', { name: 'History' }),
      ]);
    });

    it('keeps the spec reading order unbroken by putting Notes after the score', async () => {
      vi.mocked(api.getJob).mockResolvedValue(
        payload({
          currentScore: {
            ...payload().currentScore,
            overallScore: 82,
            displayScore: '82.0',
            success: true,
            hasHistory: true,
          },
        }),
      );
      vi.mocked(api.getJobHistory).mockResolvedValue(
        historyPayload([], [scoreHistoryRow({ id: 2, active: true }), scoreHistoryRow({ id: 1 })]),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Score' });
      await screen.findByRole('button', { name: 'History' });

      assertOrder([
        screen.getByRole('heading', { name: 'Filter verdict' }),
        screen.getByRole('heading', { name: 'Description' }),
        screen.getByRole('heading', { name: 'Score' }),
        screen.getByRole('heading', { name: 'Notes' }),
        screen.getByRole('button', { name: 'History' }),
      ]);
    });

    it('renders the section dividers without the settings inset', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      const dividers = document.querySelectorAll('[data-slot="section-divider"]');
      expect(dividers.length).toBeGreaterThan(0);
      for (const divider of dividers) {
        expect(divider.className).toContain('px-0');
        expect(divider.className).not.toContain('px-4');
      }
    });

    it('renders no score section when the job has no score', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      expect(screen.queryByRole('heading', { name: 'Score' })).toBeNull();
    });

    it('renders no divider for a score section that does not exist', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      // verdict, description, notes, history — the score section is absent, so
      // its rule must not leave a gap behind.
      expect(document.querySelectorAll('[data-slot="section-divider"]')).toHaveLength(4);
    });

    it('renders a divider for the score section when there is one', async () => {
      vi.mocked(api.getJob).mockResolvedValue(
        payload({
          currentScore: {
            ...payload().currentScore,
            overallScore: 82,
            displayScore: '82.0',
            success: true,
          },
        }),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Score' });

      expect(document.querySelectorAll('[data-slot="section-divider"]')).toHaveLength(5);
    });

    it('keeps prev and next working after the job it is showing is hidden', async () => {
      // The server drops a hidden job from the default view, so the settle
      // refetch no longer contains the job this page is showing.
      let hidden = false;
      vi.mocked(api.listJobs).mockImplementation(async () =>
        hidden
          ? listPage([acceptedRow(1, null, true), acceptedRow(4, null, true)], { total: 2 })
          : listPage(
              [acceptedRow(1, null, true), acceptedRow(7, null, true), acceptedRow(4, null, true)],
              { total: 3 },
            ),
      );
      const { onOpenJob } = renderPage();
      await screen.findByText('2 of 3');

      fireEvent.keyDown(document.body, { key: 'h' });
      hidden = true;
      await waitFor(() =>
        expect(api.setJobDecision).toHaveBeenCalledWith('job_7', { status: 'hidden' }),
      );
      await waitFor(() => expect(api.listJobs).toHaveBeenCalledTimes(2));

      // The page still walks the result set it came from.
      fireEvent.keyDown(document.body, { key: 'j' });

      expect(onOpenJob).toHaveBeenCalledWith('job_4');
      expect(screen.getByRole('button', { name: 'Next job' })).toHaveProperty('disabled', false);
      expect(screen.getByText('2 of 3')).toBeDefined();
    });

    it('renders no score section when the active score attempt failed', async () => {
      vi.mocked(api.getJob).mockResolvedValue(
        payload({
          currentScore: {
            ...payload().currentScore,
            overallScore: 82,
            displayScore: '82.0',
            success: false,
            errorCode: 'scoring_provider_error',
          },
        }),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      expect(screen.queryByRole('heading', { name: 'Score' })).toBeNull();
      expect(
        screen.getByText('Last scoring attempt failed (scoring_provider_error)'),
      ).toBeDefined();
    });
  });

  describe('history', () => {
    it('does not ask for the history when neither the filter nor the score has any', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      expect(api.getJobHistory).not.toHaveBeenCalled();
    });

    it('asks for the history when the filter has some', async () => {
      vi.mocked(api.getJob).mockResolvedValue(
        payload({
          currentFilter: { ...payload().currentFilter, hasHistory: true },
        }),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      await waitFor(() => expect(api.getJobHistory).toHaveBeenCalledWith('job_7'));
    });

    it('asks for the history when the score has some', async () => {
      vi.mocked(api.getJob).mockResolvedValue(
        payload({
          currentScore: { ...payload().currentScore, hasHistory: true },
        }),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      await waitFor(() => expect(api.getJobHistory).toHaveBeenCalledWith('job_7'));
    });

    it('still renders the page when the history request fails', async () => {
      vi.mocked(api.getJob).mockResolvedValue(
        payload({ currentFilter: { ...payload().currentFilter, hasHistory: true } }),
      );
      vi.mocked(api.getJobHistory).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
      renderPage();

      expect(
        await screen.findByRole('heading', { name: 'Senior Frontend Engineer' }),
      ).toBeDefined();
      expect(screen.queryByTestId('api-error-dialog')).toBeNull();
    });
  });

  describe('navigation', () => {
    it('reuses the cached list page instead of refetching it', async () => {
      const seeded = listPage([acceptedRow(1, null, true), acceptedRow(7, null, true)], {
        total: 2,
      });
      renderPage({ list: seeded, seedList: true });
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      expect(screen.getByText('2 of 2')).toBeDefined();
      expect(api.listJobs).not.toHaveBeenCalled();
    });

    it('fetches the list when nothing is cached', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      await waitFor(() => expect(api.listJobs).toHaveBeenCalledTimes(1));
      expect(screen.getByText('2 of 2')).toBeDefined();
    });

    it('disables prev and next when the job is not on the page', async () => {
      vi.mocked(api.getJob).mockResolvedValue(payload({ id: 'job_999', internalId: 999 }));
      renderPage({ jobId: 'job_999' });
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      expect(screen.getByRole('button', { name: 'Previous job' })).toHaveProperty('disabled', true);
      expect(screen.getByRole('button', { name: 'Next job' })).toHaveProperty('disabled', true);
      expect(screen.queryByText(/of \d+/)).toBeNull();
    });

    it('opens the neighbouring job with j and k', async () => {
      const { onOpenJob } = renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.keyDown(document.body, { key: 'j' });
      fireEvent.keyDown(document.body, { key: 'k' });

      expect(onOpenJob).toHaveBeenCalledTimes(1);
    });

    it('returns to the list with Escape', async () => {
      const { onBack } = renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.keyDown(document.body, { key: 'Escape' });

      expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('goes back to the list from the nav', async () => {
      const { onBack } = renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.click(screen.getByRole('button', { name: 'Back to list' }));

      expect(onBack).toHaveBeenCalledTimes(1);
    });
  });

  describe('return target', () => {
    it('records the row to focus when going back to the list', async () => {
      const { onBack } = renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      fireEvent.keyDown(document.body, { key: 'Escape' });

      expect(onBack).toHaveBeenCalled();
      expect(jobsListSession.returnFocusJobId).toBe('job_7');
    });

    it('records the row to focus when opening the next job', async () => {
      vi.mocked(api.listJobs).mockResolvedValue(
        listPage(
          [acceptedRow(1, null, true), acceptedRow(7, null, true), acceptedRow(4, null, true)],
          { total: 3 },
        ),
      );
      const { onOpenJob } = renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });
      await screen.findByText('2 of 3');

      fireEvent.keyDown(document.body, { key: 'j' });

      expect(onOpenJob).toHaveBeenCalledWith('job_4');
      expect(jobsListSession.returnFocusJobId).toBe('job_4');
    });

    it('clears the target when the page is left by another route', async () => {
      const { unmount } = renderPage();
      await screen.findByRole('heading', { name: 'Senior Frontend Engineer' });

      unmount();

      // Leaving through the verdict section's link to /filters must not make
      // the next unrelated visit to /jobs focus a row the user did not just leave.
      expect(jobsListSession.returnFocusJobId).toBeNull();
    });
  });
});
