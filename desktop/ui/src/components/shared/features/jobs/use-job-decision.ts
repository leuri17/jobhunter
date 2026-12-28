import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/ui/toast';
import type {
  BulkJobDecisionsResponse,
  GetJobResponse,
  ListJobsResponse,
  TriageStatus,
} from '@/lib/types';
import {
  applyDecisionToJob,
  applyDecisionToListPage,
  collectPriorStatuses,
  groupByPriorStatus,
} from './decision-cache';
import { jobsListSearchFromKey } from './jobs-list-query';

type DecisionAction =
  | {
      readonly kind: 'status';
      readonly jobId: string;
      readonly status: TriageStatus | null;
      readonly restore?: boolean;
    }
  | { readonly kind: 'note'; readonly jobId: string; readonly note: string | null }
  | { readonly kind: 'seen'; readonly jobId: string }
  | {
      readonly kind: 'bulk';
      readonly jobIds: readonly number[];
      readonly status: TriageStatus | null;
      readonly restore?: boolean;
    };

interface OptimisticContext {
  readonly listSnapshots: readonly (readonly [readonly unknown[], ListJobsResponse | undefined])[];
  readonly jobSnapshots: readonly (readonly [readonly unknown[], GetJobResponse | undefined])[];
}

/**
 * One pending Undo, keyed by the id of the toast that offers it. Each `hidden`
 * write owns its own record, so two hides in a row each restore their own job,
 * and one toast expiring cannot cancel the other.
 */
type PendingUndo =
  | {
      readonly kind: 'single';
      readonly jobId: string;
      readonly previous: TriageStatus | null;
    }
  | {
      readonly kind: 'bulk';
      readonly previous: ReadonlyMap<number, TriageStatus | null>;
    };

/** How long a `hidden` toast stays up — an Undo needs longer than a confirmation. */
const UNDO_TOAST_TIMEOUT_MS = 10_000;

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

/** `job_<int>` → the internal id; anything else has no list row to patch. */
function internalIdOf(jobId: string): number | null {
  const match = /^job_(\d+)$/.exec(jobId);
  if (match === null) return null;
  const parsed = Number(match[1]);
  return Number.isSafeInteger(parsed) ? parsed : null;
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
  /** Restores the statuses a `hidden` write replaced. `false` when nothing was pending. */
  readonly undo: () => Promise<boolean>;
  /** `true` while a `hidden` undo is still reachable. */
  readonly canUndo: boolean;
}

/**
 * Mutations for the user's triage decisions.
 *
 * A status write is optimistic on every cached list page and on the detail
 * payload: `onMutate` snapshots both, patches them, and `onError` puts the
 * snapshots back. `onSuccess` invalidates, so the server's answer wins.
 *
 * Every action resolves to whether the write landed: a failure surfaces through
 * `error` (render it with `ApiErrorDialog`) instead of rejecting, and a later
 * success clears it. The boolean is what lets a caller keep a selection or
 * withhold an announcement until the write is real. Marking a job seen is silent
 * on both success and failure — it must never interrupt reading a job. The
 * returned actions keep a stable identity, so they are safe in an effect's
 * dependency array.
 *
 * A `hidden` write raises a toast with an `Undo` action. The statuses it
 * replaced are captured before the optimistic patch, so Undo restores each job's
 * own previous status — the bulk endpoint sets one status for every id, so a
 * selection with mixed prior statuses needs one call per distinct status.
 */
export function useJobDecision(): UseJobDecision {
  const queryClient = useQueryClient();
  const [error, setError] = useState<ApiError | null>(null);
  const [canUndo, setCanUndo] = useState(false);

  const pendingUndosRef = useRef<Map<string, PendingUndo>>(new Map());
  const priorRef = useRef<ReadonlyMap<number, TriageStatus | null>>(new Map());
  const undoRef = useRef<(toastId?: string) => Promise<boolean>>(async () => false);

  const syncCanUndo = useCallback(() => {
    setCanUndo(pendingUndosRef.current.size > 0);
  }, []);

  const dropPendingUndo = useCallback(
    (toastId: string) => {
      pendingUndosRef.current.delete(toastId);
      syncCanUndo();
    },
    [syncCanUndo],
  );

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
    onMutate: async (action): Promise<OptimisticContext> => {
      if (action.kind === 'seen' || action.kind === 'note') {
        return { listSnapshots: [], jobSnapshots: [] };
      }

      const internalIds =
        action.kind === 'bulk'
          ? [...action.jobIds]
          : [internalIdOf(action.jobId)].filter((id): id is number => id !== null);
      const detailKey = action.kind === 'status' ? (['job', action.jobId] as const) : null;

      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['jobs'] }),
        ...(detailKey === null ? [] : [queryClient.cancelQueries({ queryKey: detailKey })]),
      ]);

      const listSnapshots = queryClient.getQueriesData<ListJobsResponse>({ queryKey: ['jobs'] });
      const jobSnapshots = queryClient.getQueriesData<GetJobResponse>({ queryKey: ['job'] });

      priorRef.current = collectPriorStatuses(
        listSnapshots,
        jobSnapshots.map(([, data]) => data),
        internalIds,
      );

      const idSet = new Set(internalIds);
      for (const [key, data] of listSnapshots) {
        if (data === undefined) continue;
        const search = jobsListSearchFromKey(key);
        if (search === null) continue;
        queryClient.setQueryData(
          key,
          applyDecisionToListPage(data, search.triage, idSet, action.status),
        );
      }
      if (detailKey !== null) {
        const detail = queryClient.getQueryData<GetJobResponse>(detailKey);
        if (detail !== undefined) {
          queryClient.setQueryData(detailKey, applyDecisionToJob(detail, action.status));
        }
      }

      return { listSnapshots, jobSnapshots };
    },
    onSuccess: (result, action) => {
      if (action.kind === 'seen') return;
      setError(null);
      const updated = action.kind === 'bulk' ? (result as BulkJobDecisionsResponse).updated : 1;
      const title = titleFor(action, updated);

      if (action.kind === 'note' || action.restore === true) {
        toast.add({ type: 'success', title });
      } else if (action.status === 'hidden') {
        const record: PendingUndo =
          action.kind === 'status'
            ? {
                kind: 'single',
                jobId: action.jobId,
                previous: priorRef.current.get(internalIdOf(action.jobId) ?? -1) ?? null,
              }
            : { kind: 'bulk', previous: priorRef.current };
        // The toast id only exists once `add` returns; both callbacks read it at
        // call time, which is always after the assignment below.
        const toastId = toast.add({
          type: 'success',
          title,
          timeout: UNDO_TOAST_TIMEOUT_MS,
          actionProps: {
            children: 'Undo',
            onClick: () => {
              void undoRef.current(toastId);
            },
          },
          onRemove: () => {
            dropPendingUndo(toastId);
          },
        });
        pendingUndosRef.current.set(toastId, record);
        syncCanUndo();
      } else {
        toast.add({ type: 'success', title });
      }

      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      if (action.kind !== 'bulk') {
        void queryClient.invalidateQueries({ queryKey: ['job', action.jobId] });
        void queryClient.invalidateQueries({ queryKey: ['job-history', action.jobId] });
      }
    },
    onError: (cause, action, context) => {
      if (context !== undefined) {
        for (const [key, data] of context.listSnapshots) queryClient.setQueryData(key, data);
        for (const [key, data] of context.jobSnapshots) queryClient.setQueryData(key, data);
      }
      if (action.kind === 'seen') return;
      setError(cause as ApiError);
    },
  });

  const { mutateAsync } = mutation;

  const inFlightRef = useRef(0);
  const [writing, setWriting] = useState(false);

  const run = useCallback(
    async (action: DecisionAction): Promise<boolean> => {
      // Marking a job seen must never disable the controls the reader is about
      // to use, so it does not count as a pending write.
      const tracked = action.kind !== 'seen';
      if (tracked) {
        inFlightRef.current += 1;
        setWriting(true);
      }
      try {
        await mutateAsync(action);
        return true;
      } catch {
        // The failure is exposed through `error`; callers must not see a rejection.
        return false;
      } finally {
        if (tracked) {
          inFlightRef.current -= 1;
          if (inFlightRef.current === 0) setWriting(false);
        }
      }
    },
    [mutateAsync],
  );

  const undoPending = useCallback(
    async (targetToastId?: string): Promise<boolean> => {
      const pendingUndos = pendingUndosRef.current;
      if (pendingUndos.size === 0) return false;
      // With no id, undo the most recent hide — that is what `u` means.
      const toastId = targetToastId ?? [...pendingUndos.keys()].at(-1);
      if (toastId === undefined) return false;
      const pending = pendingUndos.get(toastId);
      if (pending === undefined) return false;
      // Drop it before awaiting so a second Undo cannot double-restore.
      pendingUndos.delete(toastId);
      syncCanUndo();
      toast.close(toastId);

      if (pending.kind === 'single') {
        return run({
          kind: 'status',
          jobId: pending.jobId,
          status: pending.previous,
          restore: true,
        });
      }
      const results = await Promise.all(
        groupByPriorStatus(pending.previous).map((group) =>
          run({ kind: 'bulk', jobIds: group.internalIds, status: group.status, restore: true }),
        ),
      );
      return results.every(Boolean);
    },
    [run, syncCanUndo],
  );

  const undo = useCallback(() => undoPending(), [undoPending]);

  useEffect(() => {
    undoRef.current = undoPending;
  }, [undoPending]);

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
    pending: writing,
    error,
    clearError,
    undo,
    canUndo,
  };
}
