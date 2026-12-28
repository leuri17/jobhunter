import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { api } from '@/lib/api';
import { ACTION_GUIDANCE } from '@/lib/error-surfaces';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiErrorDialog } from '@/components/shared/ui/api-error-dialog';
import { EmptyState } from '@/components/shared/ui/list-states';
import type { TriageStatus } from '@/lib/types';
import { JobDetailHeader } from './job-detail-header';
import { JobDetailNav } from './job-detail-nav';
import { JobDescriptionSection } from './job-description-section';
import { JobHistorySection } from './job-history-section';
import { JobModelUsageSection } from './job-model-usage-section';
import { JobNotesSection } from './job-notes-section';
import { JobRawPayloadSection } from './job-raw-payload-section';
import { JobReevaluateDialog } from './job-reevaluate-dialog';
import { JobScoreSection, hasCurrentScore } from './job-score-section';
import { JobTriageControls } from './job-triage-controls';
import { JobVerdictSection } from './job-verdict-section';
import { SectionDivider } from '@/components/shared/features/settings/search-config/section';
import { jobsListQueryKey, listJobsParams } from './jobs-list-query';
import { jobsListSession } from './jobs-list-session';
import { buildJobsSearch, type JobsSearch } from './jobs-search-schema';
import { useJobDecision } from './use-job-decision';
import { useJobDetailKeyboard } from './use-job-detail-keyboard';

export interface JobDetailPageProps {
  readonly jobId: string;
  /** The same validated search `/jobs` uses — this is what scopes prev/next. */
  readonly search: JobsSearch;
  readonly onOpenJob: (jobId: string) => void;
  readonly onBack: () => void;
}

/**
 * The result set the page walked in on. Frozen so an optimistic hide — and the
 * refetch that follows it — cannot remove the job this page is showing from
 * its own prev/next.
 */
interface NavSnapshot {
  readonly searchKey: string;
  readonly rowIds: readonly string[];
  readonly offset: number;
  readonly total: number;
}

/** The two codes `JobsShowService` throws for a job that is not in the library. */
const NOT_FOUND_CODES: ReadonlySet<string> = new Set([
  'jobs_show_not_found',
  'jobs_show_invalid_identifier',
]);

function isNotFound(code: string): boolean {
  return NOT_FOUND_CODES.has(code);
}

export function JobDetailSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div data-testid="detail-header-skeleton" className="flex flex-col gap-3">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-9 w-64" />
      </div>
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} data-testid="detail-section-skeleton" className="flex flex-col gap-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-24 w-full" />
        </div>
      ))}
    </div>
  );
}

/**
 * The job detail page. The reading order is fixed and score-independent: what
 * the job is, what the user decided about it, then everything below. A missing
 * score is a normal state — the score section simply does not exist.
 */
export function JobDetailPage({ jobId, search, onOpenJob, onBack }: JobDetailPageProps) {
  const queryClient = useQueryClient();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const markedSeenRef = useRef<string | null>(null);
  const lastWriteRef = useRef<(() => void) | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const { setStatus, setNote, markSeen, pending, error, clearError, undo, canUndo } =
    useJobDecision();

  const detail = useQuery({
    queryKey: ['job', jobId],
    queryFn: () => api.getJob(jobId),
  });

  const list = useQuery({
    queryKey: jobsListQueryKey(search),
    queryFn: () => api.listJobs(listJobsParams(search)),
    enabled: search.state !== 'failed',
  });

  const payload = detail.data;

  // `hasHistory` means "has any row", not "has more than the current one", so
  // this asks whenever the job has ever been filtered or scored — which is also
  // what Model & usage needs for the active row's token usage.
  const hasHistory =
    payload?.currentFilter.hasHistory === true || payload?.currentScore.hasHistory === true;

  const history = useQuery({
    queryKey: ['job-history', jobId],
    queryFn: () => api.getJobHistory(jobId),
    enabled: hasHistory,
  });

  // Fire-and-forget: reading a job must never wait on this, and a failure is
  // silent. The cached list page is invalidated without a refetch, so the "New"
  // badge clears when the user returns to `/jobs` while prev/next here keeps
  // the result set it already has.
  useEffect(() => {
    if (markedSeenRef.current === jobId) return;
    markedSeenRef.current = jobId;
    void markSeen(jobId).then((ok) => {
      if (!ok) return;
      void queryClient.invalidateQueries({ queryKey: ['jobs'], refetchType: 'none' });
    });
  }, [jobId, markSeen, queryClient]);

  // Prev/next walks the result set the page came from, not the live cache: an
  // optimistic hide (and the settle refetch after it) drops the job this page
  // is showing, and the "read, decide, next" loop has to keep working. The
  // snapshot is taken once per search, so a different filter re-reads it.
  const searchKey = JSON.stringify(search);
  const [nav, setNav] = useState<NavSnapshot | null>(null);

  useEffect(() => {
    if (!list.isSuccess || list.data === undefined) return;
    setNav((current) => {
      if (current?.searchKey === searchKey) return current;
      return {
        searchKey,
        rowIds: list.data.jobs.flatMap((row) => (row.state === 'failed' ? [] : [row.id])),
        offset: list.data.offset,
        total: list.data.total,
      };
    });
  }, [list.isSuccess, list.data, searchKey]);

  const rowIds = nav?.rowIds ?? [];

  const applyStatus = useCallback(
    (status: TriageStatus | null) => {
      if (payload === undefined) return;
      const attempt = (): void => {
        void setStatus(payload.id, status).then((ok) => {
          if (!ok) return;
          const label = status === null ? 'Decision cleared' : `Marked as ${status}`;
          setAnnouncement(status === 'hidden' ? `${label}. Undo available — press u.` : label);
        });
      };
      // A retry from the error dialog has to announce like the first attempt did.
      lastWriteRef.current = attempt;
      attempt();
    },
    [payload, setStatus],
  );

  const saveNote = useCallback(
    (note: string | null) => {
      if (payload === undefined) return;
      const attempt = (): void => {
        void setNote(payload.id, note).then((ok) => {
          if (ok) setAnnouncement('Note saved');
        });
      };
      lastWriteRef.current = attempt;
      attempt();
    },
    [payload, setNote],
  );

  const retryLastWrite = useCallback(() => {
    lastWriteRef.current?.();
  }, []);

  // The list focuses the row the user came back from (§6.6). The page owns the
  // flag so it can also clear it: leaving by any other route — the verdict
  // section's link to /filters, say — must not make the next unrelated visit to
  // /jobs focus a row the user did not just leave.
  const leavingRef = useRef(false);

  const openJobFromPage = useCallback(
    (nextJobId: string) => {
      leavingRef.current = true;
      jobsListSession.returnFocusJobId = nextJobId;
      onOpenJob(nextJobId);
    },
    [onOpenJob],
  );

  const backToList = useCallback(() => {
    leavingRef.current = true;
    jobsListSession.returnFocusJobId = payload?.id ?? jobId;
    onBack();
  }, [jobId, onBack, payload?.id]);

  useEffect(
    () => () => {
      if (!leavingRef.current) jobsListSession.returnFocusJobId = null;
    },
    [],
  );

  const openNeighbour = useCallback(
    (direction: 'previous' | 'next') => {
      const index = rowIds.indexOf(payload?.id ?? jobId);
      const target = direction === 'previous' ? rowIds[index - 1] : rowIds[index + 1];
      if (index !== -1 && target !== undefined) openJobFromPage(target);
    },
    [jobId, openJobFromPage, payload?.id, rowIds],
  );

  const goPrevious = useCallback(() => openNeighbour('previous'), [openNeighbour]);
  const goNext = useCallback(() => openNeighbour('next'), [openNeighbour]);
  const undoPending = useCallback(() => {
    void undo();
  }, [undo]);

  useJobDetailKeyboard({
    onPrevious: goPrevious,
    onNext: goNext,
    onSetStatus: applyStatus,
    onBack: backToList,
    ...(canUndo ? { onUndo: undoPending } : {}),
  });

  useEffect(() => {
    headingRef.current?.focus();
  }, [payload?.id]);

  if (detail.isPending) return <JobDetailSkeleton />;

  if (detail.isError) {
    const code = 'code' in detail.error ? String(detail.error.code) : '';
    if (isNotFound(code)) {
      return (
        <EmptyState
          title="This job isn't in your library"
          description="The link points at a job JobHunter has no record of."
          actions={
            <Link to="/jobs" search={buildJobsSearch(search)} className="text-sm underline">
              Back to jobs
            </Link>
          }
        />
      );
    }
    return (
      <Alert variant="destructive">
        <AlertTitle>Couldn't load this job</AlertTitle>
        <AlertDescription>
          The job's details didn't load, so JobHunter can't show this page.
        </AlertDescription>
        <AlertAction>
          <Button variant="outline" size="sm" onClick={() => void detail.refetch()}>
            Try again
          </Button>
        </AlertAction>
      </Alert>
    );
  }

  if (payload === undefined) return <JobDetailSkeleton />;

  return (
    <div className="flex flex-col gap-6">
      <JobDetailHeader
        payload={payload}
        headingRef={headingRef}
        reevaluate={
          <JobReevaluateDialog
            jobId={payload.id}
            internalId={payload.internalId}
            filterOutcome={payload.currentFilter.outcome}
            onConfirmed={() => {
              setAnnouncement('Re-evaluated');
            }}
          />
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <JobTriageControls
          status={payload.decision.status}
          pending={pending}
          onSetStatus={applyStatus}
        />
        <JobDetailNav
          currentId={payload.id}
          rowIds={rowIds}
          offset={nav?.offset ?? 0}
          total={nav?.total ?? 0}
          onOpenJob={onOpenJob}
          onBack={backToList}
        />
      </div>

      <SectionDivider className="px-0" />
      <JobVerdictSection filter={payload.currentFilter} />

      <SectionDivider className="px-0" />
      <JobDescriptionSection text={payload.description} linkedinUrl={payload.linkedinUrl} />

      {hasCurrentScore(payload.currentScore) && <SectionDivider className="px-0" />}
      <JobScoreSection score={payload.currentScore} />

      <SectionDivider className="px-0" />
      <JobNotesSection
        note={payload.decision.note}
        updatedAt={payload.decision.updatedAt}
        pending={pending}
        onSave={saveNote}
      />

      <SectionDivider className="px-0" />
      <JobHistorySection history={history.data} />
      <JobModelUsageSection score={payload.currentScore} history={history.data} />
      <JobRawPayloadSection payload={payload} />

      <p data-testid="job-detail-shortcuts" className="text-xs text-muted-foreground">
        {`j/k move · s save · a applied · h hide · c clear · Esc back to list${
          canUndo ? ' · u undo' : ''
        }`}
      </p>

      <p role="status" data-testid="job-detail-live-region" className="sr-only">
        {announcement}
      </p>

      <ApiErrorDialog
        error={error}
        title="Couldn't save your decision"
        guidance={ACTION_GUIDANCE.jobsTriage}
        onDismiss={clearError}
        onAction={retryLastWrite}
      />
    </div>
  );
}
