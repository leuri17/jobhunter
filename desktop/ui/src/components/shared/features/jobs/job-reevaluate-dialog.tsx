import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ReevaluationPlan, ReevaluationTotals } from '@jobhunter/core/reevaluation';
import { api } from '@/lib/api';
import { ACTION_GUIDANCE } from '@/lib/error-surfaces';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/components/ui/toast';
import { ApiErrorDialog } from '@/components/shared/ui/api-error-dialog';
import type { ApiError } from '@/lib/api';

export interface JobReevaluateDialogProps {
  /** The job's canonical id, used for the cache keys the rerun invalidates. */
  readonly jobId: string;
  /** The job's internal numeric id, which is what the sidecar route takes. */
  readonly internalId: number;
  readonly filterOutcome: 'accepted' | 'rejected' | 'error' | null;
  readonly onConfirmed: () => void;
}

interface PlanCopy {
  readonly sendsAiRequest: boolean;
  readonly filtersLine: string;
  readonly scoringLine: string;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * The dialog's copy, derived from the dry-run plan and nothing else. The model
 * and reasoning effort come from `plan.jobScoring`, so the dialog never has to
 * read the saved config to say what a scoring request would go to.
 */
export function describeReevaluatePlan(
  plan: ReevaluationPlan,
  filterOutcome: 'accepted' | 'rejected' | 'error' | null,
): PlanCopy {
  const requests = plan.scoringPlan?.newAiProviderRequests ?? 0;
  const sendsAiRequest = requests > 0;

  const filtersLine =
    plan.filtersToReevaluate.length > 0
      ? 'Re-runs the filters for this job'
      : 'Filters are already current';

  let scoringLine: string;
  if (sendsAiRequest) {
    scoringLine = `Sends ${plural(requests, 'scoring request')} to ${plan.jobScoring.model} (reasoning effort: ${plan.jobScoring.reasoningEffort})`;
  } else if (filterOutcome === 'accepted') {
    scoringLine = 'No scoring request — the score is current';
  } else if (filterOutcome === 'rejected') {
    scoringLine = 'No scoring request — the job is not accepted by the filters';
  } else if (filterOutcome === 'error') {
    scoringLine = 'No scoring request — the last filter run failed';
  } else {
    scoringLine = 'No scoring request — the job has not been filtered yet';
  }

  return { sendsAiRequest, filtersLine, scoringLine };
}

/** A plan that would change nothing: nothing to confirm, so no dialog. */
export function isEmptyPlan(plan: ReevaluationPlan): boolean {
  return (
    plan.filtersToReevaluate.length === 0 &&
    plan.jobsToScore.length === 0 &&
    plan.scoringPlan === null
  );
}

function outcomeTitle(totals: ReevaluationTotals): string {
  const parts: string[] = [];
  if (totals.filtersRerun > 0) parts.push(`${plural(totals.filtersRerun, 'filter')} re-run`);
  if (totals.scoresRerun > 0) parts.push(`${plural(totals.scoresRerun, 'score')} re-run`);
  return parts.length === 0 ? 'Nothing changed.' : `Re-evaluated: ${parts.join(', ')}.`;
}

/**
 * Re-evaluate, behind a dry run.
 *
 * `Re-evaluate` never sends a scoring request: it fetches the plan, and only the
 * dialog's confirm click sends `confirmScoring`. A plan with no AI request says
 * so in its first line and offers `Re-run filters` instead.
 */
export function JobReevaluateDialog({
  jobId,
  internalId,
  filterOutcome,
  onConfirmed,
}: JobReevaluateDialogProps) {
  const queryClient = useQueryClient();
  const [plan, setPlan] = useState<ReevaluationPlan | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const requestDryRun = useCallback(async () => {
    setPending(true);
    try {
      const { plan: dryRunPlan } = await api.reevaluateJobs({
        scope: 'job',
        jobId: internalId,
        dryRun: true,
      });
      if (isEmptyPlan(dryRunPlan)) {
        toast.add({ type: 'success', title: 'Everything is already up to date.' });
        return;
      }
      setPlan(dryRunPlan);
    } catch (cause) {
      setError(cause as ApiError);
    } finally {
      setPending(false);
    }
  }, [internalId]);

  const confirm = useCallback(async () => {
    setPending(true);
    try {
      const { plan: executed } = await api.reevaluateJobs({
        scope: 'job',
        jobId: internalId,
        confirmScoring: true,
      });
      setPlan(null);
      void queryClient.invalidateQueries({ queryKey: ['job', jobId] });
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['runs'] });
      void queryClient.invalidateQueries({ queryKey: ['job-history', jobId] });
      toast.add({ type: 'success', title: outcomeTitle(executed.totals) });
      onConfirmed();
    } catch (cause) {
      setPlan(null);
      setError(cause as ApiError);
    } finally {
      setPending(false);
    }
  }, [internalId, jobId, onConfirmed, queryClient]);

  const copy = plan === null ? null : describeReevaluatePlan(plan, filterOutcome);

  return (
    <>
      <Button variant="outline" disabled={pending} onClick={() => void requestDryRun()}>
        Re-evaluate
      </Button>

      <AlertDialog
        open={plan !== null}
        onOpenChange={(open) => {
          if (!open) setPlan(null);
        }}
      >
        <AlertDialogContent size="sm" data-testid="job-reevaluate-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Re-evaluate this job?</AlertDialogTitle>
            <AlertDialogDescription>
              {copy !== null && !copy.sendsAiRequest ? 'No AI request will be sent.' : null}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {copy !== null && (
            <ul className="flex flex-col gap-2 text-sm">
              <li>{copy.filtersLine}</li>
              <li>{copy.scoringLine}</li>
            </ul>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel variant="outline" disabled={pending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={() => {
                void confirm();
              }}
            >
              {copy?.sendsAiRequest === false ? 'Re-run filters' : 'Re-evaluate'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ApiErrorDialog
        error={error}
        title="Couldn't re-evaluate this job"
        guidance={ACTION_GUIDANCE.jobReevaluate}
        onDismiss={() => setError(null)}
      />
    </>
  );
}
