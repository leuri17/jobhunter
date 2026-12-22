import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/ui/toast';
import type { BulkJobDecisionsResponse, TriageStatus } from '@/lib/types';

type DecisionAction =
  | { readonly kind: 'status'; readonly jobId: string; readonly status: TriageStatus | null }
  | { readonly kind: 'note'; readonly jobId: string; readonly note: string | null }
  | { readonly kind: 'seen'; readonly jobId: string }
  | {
      readonly kind: 'bulk';
      readonly jobIds: readonly number[];
      readonly status: TriageStatus | null;
    };

function titleFor(action: DecisionAction, updated: number): string {
  switch (action.kind) {
    case 'status':
      return action.status === null ? 'Decision cleared.' : `Job marked as ${action.status}.`;
    case 'note':
      return 'Note saved.';
    case 'bulk':
      if (action.status === null) {
        return updated === 1 ? 'Decision cleared.' : `${updated} decisions cleared.`;
      }
      return `${updated} ${updated === 1 ? 'job' : 'jobs'} marked as ${action.status}.`;
    case 'seen':
      return '';
  }
}

export interface UseJobDecision {
  readonly setStatus: (jobId: string, status: TriageStatus | null) => Promise<boolean>;
  readonly setNote: (jobId: string, note: string | null) => Promise<boolean>;
  readonly markSeen: (jobId: string) => Promise<boolean>;
  readonly bulkSetStatus: (
    jobIds: readonly number[],
    status: TriageStatus | null,
  ) => Promise<boolean>;
  readonly pending: boolean;
  readonly error: ApiError | null;
  readonly clearError: () => void;
}

/**
 * Mutations for the user's triage decisions.
 *
 * Every action resolves: a failure surfaces through `error` (render it with
 * `ApiErrorDialog`) instead of rejecting, and a later success clears it.
 * Marking a job seen is silent on both success and failure — it must never
 * interrupt reading a job. The returned actions keep a stable identity, so
 * they are safe in an effect's dependency array.
 */
export function useJobDecision(): UseJobDecision {
  const queryClient = useQueryClient();
  const [error, setError] = useState<ApiError | null>(null);

  const mutation = useMutation({
    mutationFn: async (action: DecisionAction) => {
      switch (action.kind) {
        case 'status':
          return api.setJobDecision(action.jobId, { status: action.status });
        case 'note':
          return api.setJobDecision(action.jobId, { note: action.note });
        case 'seen':
          return api.markJobSeen(action.jobId);
        case 'bulk':
          return api.setJobDecisions(action.jobIds, action.status);
      }
    },
    onSuccess: (result, action) => {
      // Marking a job seen is silent, but the list still has to learn that the
      // job is no longer new.
      if (action.kind === 'seen') {
        void queryClient.invalidateQueries({ queryKey: ['jobs'] });
        void queryClient.invalidateQueries({ queryKey: ['job', action.jobId] });
        return;
      }
      setError(null);
      const updated = action.kind === 'bulk' ? (result as BulkJobDecisionsResponse).updated : 1;
      toast.add({ type: 'success', title: titleFor(action, updated) });
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      if (action.kind !== 'bulk') {
        void queryClient.invalidateQueries({ queryKey: ['job', action.jobId] });
        void queryClient.invalidateQueries({ queryKey: ['job-history', action.jobId] });
      }
    },
    onError: (cause, action) => {
      if (action.kind === 'seen') return;
      setError(cause as ApiError);
    },
  });

  const { mutateAsync } = mutation;

  const run = useCallback(
    async (action: DecisionAction): Promise<boolean> => {
      try {
        await mutateAsync(action);
        return true;
      } catch {
        // The failure is exposed through `error`; callers must not see a rejection.
        return false;
      }
    },
    [mutateAsync],
  );

  const setStatus = useCallback(
    (jobId: string, status: TriageStatus | null) => run({ kind: 'status', jobId, status }),
    [run],
  );
  const setNote = useCallback(
    (jobId: string, note: string | null) => run({ kind: 'note', jobId, note }),
    [run],
  );
  const markSeen = useCallback((jobId: string) => run({ kind: 'seen', jobId }), [run]);
  const bulkSetStatus = useCallback(
    (jobIds: readonly number[], status: TriageStatus | null) =>
      run({ kind: 'bulk', jobIds, status }),
    [run],
  );
  const clearError = useCallback(() => setError(null), []);

  return {
    setStatus,
    setNote,
    markSeen,
    bulkSetStatus,
    pending: mutation.isPending,
    error,
    clearError,
  };
}
