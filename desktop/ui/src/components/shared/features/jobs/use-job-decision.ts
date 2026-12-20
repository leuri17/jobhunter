import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/ui/toast';
import type { TriageStatus } from '@/lib/types';

type DecisionAction =
  | { readonly kind: 'status'; readonly jobId: string; readonly status: TriageStatus | null }
  | { readonly kind: 'note'; readonly jobId: string; readonly note: string | null }
  | { readonly kind: 'seen'; readonly jobId: string }
  | {
      readonly kind: 'bulk';
      readonly jobIds: readonly number[];
      readonly status: TriageStatus | null;
    };

function titleFor(action: DecisionAction): string {
  switch (action.kind) {
    case 'status':
      return action.status === null ? 'Decision cleared.' : `Job marked as ${action.status}.`;
    case 'note':
      return 'Note saved.';
    case 'bulk':
      return action.status === null
        ? `${action.jobIds.length} decisions cleared.`
        : `${action.jobIds.length} jobs marked as ${action.status}.`;
    case 'seen':
      return '';
  }
}

export interface UseJobDecision {
  readonly setStatus: (jobId: string, status: TriageStatus | null) => Promise<void>;
  readonly setNote: (jobId: string, note: string | null) => Promise<void>;
  readonly markSeen: (jobId: string) => Promise<void>;
  readonly bulkSetStatus: (jobIds: readonly number[], status: TriageStatus | null) => Promise<void>;
  readonly pending: boolean;
  readonly error: ApiError | null;
  readonly clearError: () => void;
}

/**
 * Mutations for the user's triage decisions.
 *
 * Every action resolves: a failure surfaces through `error` (render it with
 * `ApiErrorDialog`) instead of rejecting. Marking a job seen is silent on both
 * success and failure — it must never interrupt reading a job.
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
    onSuccess: async (_result, action) => {
      if (action.kind === 'seen') return;
      await queryClient.invalidateQueries({ queryKey: ['jobs'] });
      if (action.kind !== 'bulk') {
        await queryClient.invalidateQueries({ queryKey: ['job', action.jobId] });
        await queryClient.invalidateQueries({ queryKey: ['job-history', action.jobId] });
      }
      toast.add({ type: 'success', title: titleFor(action) });
    },
    onError: (cause, action) => {
      if (action.kind === 'seen') return;
      setError(cause as ApiError);
    },
  });

  const run = async (action: DecisionAction): Promise<void> => {
    try {
      await mutation.mutateAsync(action);
    } catch {
      // The failure is exposed through `error`; callers must not see a rejection.
    }
  };

  return {
    setStatus: (jobId, status) => run({ kind: 'status', jobId, status }),
    setNote: (jobId, note) => run({ kind: 'note', jobId, note }),
    markSeen: (jobId) => run({ kind: 'seen', jobId }),
    bulkSetStatus: (jobIds, status) => run({ kind: 'bulk', jobIds, status }),
    pending: mutation.isPending,
    error,
    clearError: () => setError(null),
  };
}
