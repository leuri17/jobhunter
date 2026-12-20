// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/ui/toast';
import { useJobDecision } from './use-job-decision';

vi.mock('@/components/ui/toast', () => ({ toast: { add: vi.fn() } }));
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

function wrapper({ children }: { readonly children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

describe('useJobDecision', () => {
  beforeEach(() => {
    vi.mocked(api.setJobDecision).mockResolvedValue({
      schemaVersion: 1,
      decision: { jobId: 1, status: 'saved', note: null, seenAt: 'now', updatedAt: 'now' },
    });
    vi.mocked(api.setJobDecisions).mockResolvedValue({ schemaVersion: 1, updated: 2 });
    vi.mocked(api.markJobSeen).mockResolvedValue({
      schemaVersion: 1,
      decision: { jobId: 1, status: null, note: null, seenAt: 'now', updatedAt: 'now' },
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('sends only the status key and announces the change', async () => {
    const { result } = renderHook(() => useJobDecision(), { wrapper });
    await act(async () => {
      await result.current.setStatus('job_1', 'saved');
    });
    expect(api.setJobDecision).toHaveBeenCalledWith('job_1', { status: 'saved' });
    expect(toast.add).toHaveBeenCalledWith({ type: 'success', title: 'Job marked as saved.' });
  });

  it('sends only the note key', async () => {
    const { result } = renderHook(() => useJobDecision(), { wrapper });
    await act(async () => {
      await result.current.setNote('job_1', 'call back');
    });
    expect(api.setJobDecision).toHaveBeenCalledWith('job_1', { note: 'call back' });
  });

  it('reports a failure through error without throwing', async () => {
    vi.mocked(api.setJobDecision).mockRejectedValue(
      new ApiError(404, 'triage_job_not_found', 'No job found for "job_1".'),
    );
    const { result } = renderHook(() => useJobDecision(), { wrapper });
    await act(async () => {
      await result.current.setStatus('job_1', 'saved');
    });
    expect(result.current.error?.code).toBe('triage_job_not_found');
    act(() => result.current.clearError());
    await waitFor(() => expect(result.current.error).toBeNull());
  });

  it('stays silent when marking a job seen fails', async () => {
    vi.mocked(api.markJobSeen).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));
    const { result } = renderHook(() => useJobDecision(), { wrapper });
    await act(async () => {
      await result.current.markSeen('job_1');
    });
    expect(result.current.error).toBeNull();
    expect(toast.add).not.toHaveBeenCalled();
  });

  it('bulk-sets a status and reports the count', async () => {
    const { result } = renderHook(() => useJobDecision(), { wrapper });
    await act(async () => {
      await result.current.bulkSetStatus([1, 2], 'hidden');
    });
    expect(api.setJobDecisions).toHaveBeenCalledWith([1, 2], 'hidden');
    expect(toast.add).toHaveBeenCalledWith({
      type: 'success',
      title: '2 jobs marked as hidden.',
    });
  });
});
