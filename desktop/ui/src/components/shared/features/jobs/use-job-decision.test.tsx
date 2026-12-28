// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/ui/toast';
import { useJobDecision } from './use-job-decision';
import { acceptedRow, jobPayload, jobRow, listPage } from './job-test-fixtures';
import { withSearchDefaults } from './jobs-search-schema';
import type { GetJobResponse, ListJobsResponse } from '@/lib/types';

const { toastSeq } = vi.hoisted(() => ({ toastSeq: { n: 0 } }));

vi.mock('@/components/ui/toast', () => ({
  toast: {
    // The real manager returns the toast's id, which is what the pending-undo
    // map is keyed by.
    add: vi.fn(() => `toast-${++toastSeq.n}`),
    close: vi.fn(),
  },
}));
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ApiError: actual.ApiError,
    api: {
      setJobDecision: vi.fn(),
      setJobDecisions: vi.fn(),
      markJobSeen: vi.fn(),
    },
  };
});

const DECISION = {
  schemaVersion: 1 as const,
  decision: { jobId: 1, status: 'saved' as const, note: null, seenAt: 'now', updatedAt: 'now' },
};

const DEFAULT_SEARCH = withSearchDefaults({});
const PAGE_TWO_SEARCH = withSearchDefaults({ page: 2 });

interface Harness {
  readonly wrapper: ({ children }: { readonly children: ReactNode }) => ReactNode;
  readonly queryClient: QueryClient;
  readonly pages: {
    readonly first: ListJobsResponse;
    readonly second: ListJobsResponse;
    readonly probeAll: ListJobsResponse;
    readonly probeHidden: ListJobsResponse;
  };
  readonly detail: GetJobResponse;
  readonly history: {
    readonly schemaVersion: 1;
    readonly filterResults: readonly unknown[];
    readonly scoreResults: readonly unknown[];
  };
}

function makeHarness(): Harness {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const pages = {
    first: listPage([acceptedRow(1, null, true), acceptedRow(7, 'applied', true)], { total: 2 }),
    second: listPage([acceptedRow(2, null, true)], { total: 1 }),
    probeAll: listPage([acceptedRow(1, null, true)], { total: 5 }),
    probeHidden: listPage([acceptedRow(9, 'hidden', true)], { total: 1 }),
  };
  const detail = jobPayload(7, 'applied');
  const history = {
    schemaVersion: 1 as const,
    filterResults: [] as readonly unknown[],
    scoreResults: [] as readonly unknown[],
  };

  queryClient.setQueryData(['jobs', DEFAULT_SEARCH], pages.first);
  queryClient.setQueryData(['jobs', PAGE_TWO_SEARCH], pages.second);
  queryClient.setQueryData(['jobs', 'probe', 'all'], pages.probeAll);
  queryClient.setQueryData(['jobs', 'probe', 'hidden'], pages.probeHidden);
  queryClient.setQueryData(['job', 'job_7'], detail);
  queryClient.setQueryData(['job-history', 'job_7'], history);

  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { wrapper, queryClient, pages, detail, history };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function lastToast(): Record<string, unknown> {
  const calls = vi.mocked(toast.add).mock.calls;
  return (calls[calls.length - 1]?.[0] ?? {}) as Record<string, unknown>;
}

describe('useJobDecision', () => {
  beforeEach(() => {
    vi.mocked(api.setJobDecision).mockResolvedValue(DECISION);
    vi.mocked(api.setJobDecisions).mockResolvedValue({ schemaVersion: 1, updated: 2 });
    vi.mocked(api.markJobSeen).mockResolvedValue({
      schemaVersion: 1,
      decision: { jobId: 1, status: null, note: null, seenAt: 'now', updatedAt: 'now' },
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('existing behaviour', () => {
    it('sends only the status key and announces the change', async () => {
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      await act(async () => {
        await result.current.setStatus('job_1', 'saved');
      });
      expect(api.setJobDecision).toHaveBeenCalledWith('job_1', { status: 'saved' });
      expect(toast.add).toHaveBeenCalledWith({ type: 'success', title: 'Job marked as saved.' });
    });

    it('sends only the note key', async () => {
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      await act(async () => {
        await result.current.setNote('job_1', 'call back');
      });
      expect(api.setJobDecision).toHaveBeenCalledWith('job_1', { note: 'call back' });
    });

    it('reports a failure through error without throwing', async () => {
      vi.mocked(api.setJobDecision).mockRejectedValue(
        new ApiError(404, 'triage_job_not_found', 'No job found for "job_1".'),
      );
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      await act(async () => {
        await result.current.setStatus('job_1', 'saved');
      });
      expect(result.current.error?.code).toBe('triage_job_not_found');
      act(() => result.current.clearError());
      await waitFor(() => expect(result.current.error).toBeNull());
    });

    it('clears a previous error after a successful retry', async () => {
      vi.mocked(api.setJobDecision).mockRejectedValueOnce(
        new ApiError(500, 'internal_error', 'boom'),
      );
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      await act(async () => {
        await result.current.setStatus('job_1', 'saved');
      });
      expect(result.current.error?.code).toBe('internal_error');
      await act(async () => {
        await result.current.setStatus('job_1', 'saved');
      });
      expect(result.current.error).toBeNull();
    });

    it('stays silent when marking a job seen fails', async () => {
      vi.mocked(api.markJobSeen).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      await act(async () => {
        await result.current.markSeen('job_1');
      });
      expect(result.current.error).toBeNull();
      expect(toast.add).not.toHaveBeenCalled();
    });

    it('bulk-sets a status and reports the count', async () => {
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      await act(async () => {
        await result.current.bulkSetStatus([1, 2], 'hidden');
      });
      expect(api.setJobDecisions).toHaveBeenCalledWith([1, 2], 'hidden');
      expect(toast.add).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'success', title: '2 jobs marked as hidden.' }),
      );
    });

    it('uses the count the server reports, singular included', async () => {
      vi.mocked(api.setJobDecisions).mockResolvedValue({ schemaVersion: 1, updated: 1 });
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      await act(async () => {
        await result.current.bulkSetStatus([1, 1], 'hidden');
      });
      expect(toast.add).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'success', title: '1 job marked as hidden.' }),
      );
    });

    it('announces a single cleared decision in the singular', async () => {
      vi.mocked(api.setJobDecisions).mockResolvedValue({ schemaVersion: 1, updated: 1 });
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      await act(async () => {
        await result.current.bulkSetStatus([1], null);
      });
      expect(toast.add).toHaveBeenCalledWith({ type: 'success', title: 'Decision cleared.' });
    });

    it('resolves true when the write succeeds', async () => {
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      let outcome: boolean | undefined;
      await act(async () => {
        outcome = await result.current.bulkSetStatus([1], 'saved');
      });
      expect(outcome).toBe(true);
    });

    it('resolves false when the write fails', async () => {
      vi.mocked(api.setJobDecisions).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      let outcome: boolean | undefined;
      await act(async () => {
        outcome = await result.current.bulkSetStatus([1], 'saved');
      });
      expect(outcome).toBe(false);
      expect(result.current.error?.code).toBe('internal_error');
    });

    it('keeps a stable action identity while a mutation is pending and after it settles', async () => {
      const pending = deferred<typeof DECISION>();
      vi.mocked(api.setJobDecision).mockReturnValue(pending.promise);
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });
      const before = result.current.markSeen;

      await act(async () => {
        void result.current.setStatus('job_1', 'saved');
      });
      await waitFor(() => expect(result.current.pending).toBe(true));
      expect(result.current.markSeen).toBe(before);

      await act(async () => {
        pending.resolve(DECISION);
        await pending.promise;
      });
      expect(result.current.markSeen).toBe(before);
    });
  });

  describe('optimistic writes', () => {
    it('patches every cached list page and the detail payload before the write resolves', async () => {
      const harness = makeHarness();
      const pending = deferred<typeof DECISION>();
      vi.mocked(api.setJobDecision).mockReturnValue(pending.promise);
      const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });

      await act(async () => {
        void result.current.setStatus('job_7', 'saved');
      });
      await waitFor(() => expect(result.current.pending).toBe(true));

      expect(
        jobRow(
          harness.queryClient.getQueryData<ListJobsResponse>(['jobs', DEFAULT_SEARCH])?.jobs ?? [],
          7,
        )?.decision,
      ).toEqual({ status: 'saved', seen: true, hasNote: false });
      expect(
        harness.queryClient.getQueryData<GetJobResponse>(['job', 'job_7'])?.decision.status,
      ).toBe('saved');

      await act(async () => {
        pending.resolve(DECISION);
        await pending.promise;
      });
    });

    it('takes a hidden job off the default page and lowers total', async () => {
      const harness = makeHarness();
      const pending = deferred<typeof DECISION>();
      vi.mocked(api.setJobDecision).mockReturnValue(pending.promise);
      const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });

      await act(async () => {
        void result.current.setStatus('job_7', 'hidden');
      });
      await waitFor(() => expect(result.current.pending).toBe(true));

      const page = harness.queryClient.getQueryData<ListJobsResponse>(['jobs', DEFAULT_SEARCH]);
      expect(page?.jobs.map((row) => (row.state === 'failed' ? null : row.internalId))).toEqual([
        1,
      ]);
      expect(page?.total).toBe(1);

      await act(async () => {
        pending.resolve(DECISION);
        await pending.promise;
      });
    });

    it('leaves the probe queries alone', async () => {
      const harness = makeHarness();
      const pending = deferred<typeof DECISION>();
      vi.mocked(api.setJobDecision).mockReturnValue(pending.promise);
      const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });

      await act(async () => {
        void result.current.setStatus('job_7', 'hidden');
      });
      await waitFor(() => expect(result.current.pending).toBe(true));

      expect(harness.queryClient.getQueryData(['jobs', 'probe', 'all'])).toEqual(
        harness.pages.probeAll,
      );
      expect(harness.queryClient.getQueryData(['jobs', 'probe', 'hidden'])).toEqual(
        harness.pages.probeHidden,
      );

      await act(async () => {
        pending.resolve(DECISION);
        await pending.promise;
      });
    });

    it('rolls every cached entry back when the write fails', async () => {
      const harness = makeHarness();
      vi.mocked(api.setJobDecision).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
      const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });

      let outcome: boolean | undefined;
      await act(async () => {
        outcome = await result.current.setStatus('job_7', 'hidden');
      });

      expect(outcome).toBe(false);
      expect(result.current.error?.code).toBe('internal_error');
      expect(harness.queryClient.getQueryData(['jobs', DEFAULT_SEARCH])).toEqual(
        harness.pages.first,
      );
      expect(harness.queryClient.getQueryData(['jobs', PAGE_TWO_SEARCH])).toEqual(
        harness.pages.second,
      );
      expect(harness.queryClient.getQueryData(['job', 'job_7'])).toEqual(harness.detail);
      expect(toast.add).not.toHaveBeenCalled();
    });

    it('invalidates the list, the job and the history once the write settles', async () => {
      const harness = makeHarness();
      const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });

      await act(async () => {
        await result.current.setStatus('job_7', 'saved');
      });

      expect(harness.queryClient.getQueryState(['jobs', DEFAULT_SEARCH])?.isInvalidated).toBe(true);
      expect(harness.queryClient.getQueryState(['job', 'job_7'])?.isInvalidated).toBe(true);
      expect(harness.queryClient.getQueryState(['job-history', 'job_7'])?.isInvalidated).toBe(true);
    });

    it('drops every selected job from the default page on a bulk hide', async () => {
      const harness = makeHarness();
      harness.queryClient.setQueryData(
        ['jobs', DEFAULT_SEARCH],
        listPage(
          [acceptedRow(1, null, true), acceptedRow(2, null, true), acceptedRow(7, null, true)],
          {
            total: 3,
          },
        ),
      );
      const pending = deferred<{ schemaVersion: 1; updated: number }>();
      vi.mocked(api.setJobDecisions).mockReturnValue(pending.promise);
      const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });

      await act(async () => {
        void result.current.bulkSetStatus([1, 2, 7], 'hidden');
      });
      await waitFor(() => expect(result.current.pending).toBe(true));

      expect(
        harness.queryClient.getQueryData<ListJobsResponse>(['jobs', DEFAULT_SEARCH])?.jobs,
      ).toEqual([]);
      expect(
        harness.queryClient.getQueryData<ListJobsResponse>(['jobs', DEFAULT_SEARCH])?.total,
      ).toBe(0);

      await act(async () => {
        pending.resolve({ schemaVersion: 1, updated: 3 });
        await pending.promise;
      });
    });

    it('does not patch the cache for a note write', async () => {
      const harness = makeHarness();
      const pending = deferred<typeof DECISION>();
      vi.mocked(api.setJobDecision).mockReturnValue(pending.promise);
      const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });

      await act(async () => {
        void result.current.setNote('job_7', 'call back');
      });
      await waitFor(() => expect(result.current.pending).toBe(true));

      expect(harness.queryClient.getQueryData(['job', 'job_7'])).toEqual(harness.detail);

      await act(async () => {
        pending.resolve(DECISION);
        await pending.promise;
      });
    });
  });

  describe('undo', () => {
    it('offers Undo on a hidden toast and restores the previous status', async () => {
      const harness = makeHarness();
      const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });

      await act(async () => {
        await result.current.setStatus('job_7', 'hidden');
      });

      const toastOptions = lastToast();
      const actionProps = toastOptions['actionProps'] as {
        children?: string;
        onClick?: () => void;
      };
      expect(actionProps.children).toBe('Undo');
      expect(result.current.canUndo).toBe(true);

      vi.mocked(api.setJobDecision).mockClear();
      await act(async () => {
        actionProps.onClick?.();
      });
      await waitFor(() => expect(api.setJobDecision).toHaveBeenCalled());

      expect(api.setJobDecision).toHaveBeenCalledWith('job_7', { status: 'applied' });
      // The row the optimistic hide removed cannot be re-added optimistically —
      // the settle invalidation is what brings it back.
      expect(harness.queryClient.getQueryState(['jobs', DEFAULT_SEARCH])?.isInvalidated).toBe(true);
    });

    it('restores mixed prior statuses with one bulk call per distinct status', async () => {
      const harness = makeHarness();
      harness.queryClient.setQueryData(
        ['jobs', DEFAULT_SEARCH],
        listPage(
          [
            acceptedRow(1, 'saved', true),
            acceptedRow(2, 'applied', true),
            acceptedRow(3, null, true),
          ],
          { total: 3 },
        ),
      );
      const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });

      await act(async () => {
        await result.current.bulkSetStatus([1, 2, 3], 'hidden');
      });

      const actionProps = lastToast()['actionProps'] as { onClick?: () => void };
      vi.mocked(api.setJobDecisions).mockClear();
      await act(async () => {
        actionProps.onClick?.();
      });
      await waitFor(() => expect(api.setJobDecisions).toHaveBeenCalledTimes(3));

      expect(vi.mocked(api.setJobDecisions).mock.calls).toEqual([
        [[1], 'saved'],
        [[2], 'applied'],
        [[3], null],
      ]);
      expect(harness.queryClient.getQueryState(['jobs', DEFAULT_SEARCH])?.isInvalidated).toBe(true);
    });

    it('reports a failing restore group and closes the toast', async () => {
      const harness = makeHarness();
      harness.queryClient.setQueryData(
        ['jobs', DEFAULT_SEARCH],
        listPage([acceptedRow(1, 'saved', true), acceptedRow(2, 'applied', true)], { total: 2 }),
      );
      const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });

      await act(async () => {
        await result.current.bulkSetStatus([1, 2], 'hidden');
      });

      vi.mocked(api.setJobDecisions).mockClear();
      vi.mocked(api.setJobDecisions).mockImplementation(async (ids) => {
        if (ids.length === 1 && ids[0] === 2) {
          throw new ApiError(500, 'internal_error', 'boom');
        }
        return { schemaVersion: 1 as const, updated: ids.length };
      });

      const actionProps = lastToast()['actionProps'] as { onClick?: () => void };
      let outcome: boolean | undefined;
      await act(async () => {
        outcome = await result.current.undo();
      });

      expect(outcome).toBe(false);
      expect(result.current.error?.code).toBe('internal_error');
      expect(toast.close).toHaveBeenCalled();
      void actionProps;
    });

    it('does nothing on a second undo', async () => {
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });

      await act(async () => {
        await result.current.setStatus('job_7', 'hidden');
      });
      expect(result.current.canUndo).toBe(true);

      await act(async () => {
        await result.current.undo();
      });
      vi.mocked(api.setJobDecision).mockClear();

      let outcome: boolean | undefined;
      await act(async () => {
        outcome = await result.current.undo();
      });

      expect(outcome).toBe(false);
      expect(api.setJobDecision).not.toHaveBeenCalled();
      expect(result.current.canUndo).toBe(false);
    });

    it('drops the pending undo when the toast is removed', async () => {
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });

      await act(async () => {
        await result.current.setStatus('job_7', 'hidden');
      });
      expect(result.current.canUndo).toBe(true);

      const onRemove = lastToast()['onRemove'] as (() => void) | undefined;
      expect(typeof onRemove).toBe('function');
      act(() => {
        onRemove?.();
      });

      expect(result.current.canUndo).toBe(false);
    });

    it('raises no Undo on a restore write', async () => {
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });

      await act(async () => {
        await result.current.setStatus('job_7', 'hidden');
      });
      await act(async () => {
        await result.current.undo();
      });

      expect(lastToast()['actionProps']).toBeUndefined();
      expect(result.current.canUndo).toBe(false);
    });

    it('raises no Undo for a non-hidden status and offers no undo to begin with', async () => {
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });

      await act(async () => {
        await result.current.setStatus('job_7', 'saved');
      });

      expect(lastToast()['actionProps']).toBeUndefined();
      expect(result.current.canUndo).toBe(false);
    });

    it('gives the hidden toast a longer window than the default', async () => {
      const { result } = renderHook(() => useJobDecision(), { wrapper: makeHarness().wrapper });

      await act(async () => {
        await result.current.setStatus('job_7', 'hidden');
      });

      expect(lastToast()['timeout']).toBe(10_000);
    });

    describe('two overlapping hides', () => {
      function overlapping() {
        const harness = makeHarness();
        harness.queryClient.setQueryData(
          ['jobs', DEFAULT_SEARCH],
          listPage([acceptedRow(1, 'saved', true), acceptedRow(7, 'applied', true)], { total: 2 }),
        );
        const { result } = renderHook(() => useJobDecision(), { wrapper: harness.wrapper });
        return { result };
      }

      function toasts(): readonly Record<string, unknown>[] {
        return vi.mocked(toast.add).mock.calls.map((call) => call[0] as Record<string, unknown>);
      }

      it('restores each job from its own toast', async () => {
        const { result } = overlapping();

        await act(async () => {
          await result.current.setStatus('job_1', 'hidden');
        });
        await act(async () => {
          await result.current.setStatus('job_7', 'hidden');
        });

        const raised = toasts();
        expect(raised).toHaveLength(2);
        expect(result.current.canUndo).toBe(true);

        vi.mocked(api.setJobDecision).mockClear();
        const first = raised[0]?.['actionProps'] as { onClick?: () => void };
        await act(async () => {
          first.onClick?.();
        });
        await waitFor(() => expect(api.setJobDecision).toHaveBeenCalled());
        expect(api.setJobDecision).toHaveBeenCalledWith('job_1', { status: 'saved' });

        vi.mocked(api.setJobDecision).mockClear();
        const second = raised[1]?.['actionProps'] as { onClick?: () => void };
        await act(async () => {
          second.onClick?.();
        });
        await waitFor(() => expect(api.setJobDecision).toHaveBeenCalled());
        expect(api.setJobDecision).toHaveBeenCalledWith('job_7', { status: 'applied' });
      });

      it('keeps the second undo alive when the first toast expires', async () => {
        const { result } = overlapping();

        await act(async () => {
          await result.current.setStatus('job_1', 'hidden');
        });
        await act(async () => {
          await result.current.setStatus('job_7', 'hidden');
        });

        const raised = toasts();
        const firstRemove = raised[0]?.['onRemove'] as (() => void) | undefined;
        act(() => {
          firstRemove?.();
        });

        expect(result.current.canUndo).toBe(true);

        vi.mocked(api.setJobDecision).mockClear();
        const second = raised[1]?.['actionProps'] as { onClick?: () => void };
        await act(async () => {
          second.onClick?.();
        });
        await waitFor(() => expect(api.setJobDecision).toHaveBeenCalled());
        expect(api.setJobDecision).toHaveBeenCalledWith('job_7', { status: 'applied' });
      });

      it('reports no undo left once both toasts are gone', async () => {
        const { result } = overlapping();

        await act(async () => {
          await result.current.setStatus('job_1', 'hidden');
        });
        await act(async () => {
          await result.current.setStatus('job_7', 'hidden');
        });

        const raised = toasts();
        act(() => {
          (raised[0]?.['onRemove'] as (() => void) | undefined)?.();
          (raised[1]?.['onRemove'] as (() => void) | undefined)?.();
        });

        expect(result.current.canUndo).toBe(false);
      });
    });
  });
});
