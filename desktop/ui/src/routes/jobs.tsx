import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { api } from '@/lib/api';
import type { TriageStatus } from '@/lib/types';
import { PageHeader, PageHeaderTitle } from '@/components/shared/layout/page-header';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiErrorDialog } from '@/components/shared/ui/api-error-dialog';
import { EmptyState, ListErrorState, ListSkeleton } from '@/components/shared/ui/list-states';
import { JobBulkBar } from '@/components/shared/features/jobs/job-bulk-bar';
import { JobDetailDrawer } from '@/components/shared/features/jobs/job-detail-drawer';
import { JobListTable } from '@/components/shared/features/jobs/job-list-table';
import { JobsToolbar } from '@/components/shared/features/jobs/jobs-toolbar';
import {
  JobsSearchSchema,
  isProblemState,
  resolveJobsSearch,
  type JobState,
} from '@/components/shared/features/jobs/jobs-search-schema';
import {
  toJobRowViewModel,
  type JobRowView,
} from '@/components/shared/features/jobs/job-row-view-model';
import {
  focusRowButton,
  useJobListKeyboard,
} from '@/components/shared/features/jobs/use-job-list-keyboard';
import { useJobSelection } from '@/components/shared/features/jobs/use-job-selection';
import { useJobDecision } from '@/components/shared/features/jobs/use-job-decision';
import { useJobsSearch } from '@/components/shared/features/jobs/use-jobs-search';

const PAGE_SIZE = 50;
const SUBTITLE = 'Jobs your filters accepted, and the ones you decided about.';

/**
 * The Jobs page (`/jobs`).
 *
 * The list is a triage list: the accepted jobs by default, newest first, with
 * every filter in the URL. It works with no scores at all — a job without one
 * is listed like any other.
 */
export const Route = createFileRoute('/jobs')({
  validateSearch: (search: Record<string, unknown>) => JobsSearchSchema.parse(search),
  component: JobsPage,
  pendingComponent: JobsSkeleton,
});

export function JobsPage() {
  const search = Route.useSearch();
  const resolved = resolveJobsSearch(search);
  const controls = useJobsSearch();
  const decision = useJobDecision();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [liveMessage, setLiveMessage] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastOpenedIndex = useRef<number | null>(null);

  const jobs = useQuery({
    queryKey: ['jobs', search],
    queryFn: () =>
      api.listJobs({
        state: resolved.state,
        sort: resolved.sort,
        page: resolved.page,
        limit: PAGE_SIZE,
        ...(resolved.q !== undefined ? { q: resolved.q } : {}),
        ...(resolved.run !== undefined ? { run: resolved.run } : {}),
        ...(resolved.triage !== undefined ? { triage: resolved.triage } : {}),
        ...(resolved.minScore !== undefined ? { minScore: resolved.minScore } : {}),
      }),
    enabled: search.state !== 'failed',
    // The list is a work queue: it refetches whenever the page is opened
    // again, so a job that was opened (and marked seen) elsewhere no
    // longer shows up as "New".
    refetchOnMount: 'always',
  });

  const rows = (jobs.data?.jobs ?? []).map((row) => toJobRowViewModel(row));
  const selection = useJobSelection(rows);

  const hasFilters =
    resolved.q !== undefined ||
    resolved.triage !== undefined ||
    resolved.minScore !== undefined ||
    resolved.run !== undefined;

  // "No accepted jobs" and "no jobs at all" are different answers, so the
  // empty view asks how many jobs exist in total.
  const anyJobs = useQuery({
    queryKey: ['jobs', 'probe'],
    queryFn: () => api.listJobs({ state: 'all', limit: 1 }),
    enabled: rows.length === 0 && !hasFilters && resolved.state !== 'failed',
  });
  const clearSelection = selection.clear;

  useEffect(() => {
    clearSelection();
  }, [
    search.state,
    search.q,
    search.sort,
    search.page,
    search.run,
    search.triage,
    search.minScore,
    clearSelection,
  ]);

  // The count and the action announcements live in two regions, so one never
  // overwrites the other.
  const countMessage =
    jobs.data === undefined
      ? ''
      : `${jobs.data.total} jobs, page ${resolved.page} of ${Math.max(1, Math.ceil(jobs.data.total / PAGE_SIZE))}`;

  useEffect(() => {
    // The focused row index follows the list: a shorter list must not leave the
    // shortcuts acting on a row that is gone.
    setFocusedIndex((current) => Math.min(current, Math.max(rows.length - 1, 0)));
  }, [rows.length]);

  useEffect(() => {
    if (selectedId !== null) return;
    const index = lastOpenedIndex.current;
    if (index === null) return;
    focusRowButton(listRef.current, index);
  }, [selectedId]);

  useEffect(() => {
    // A page past the end (a stale link, or every job on the last page was
    // hidden) shows nothing — walk back to the last page that has rows.
    const totalRows = jobs.data?.total ?? 0;
    if (totalRows === 0 || rows.length > 0 || resolved.page <= 1) return;
    const lastPage = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
    controls.setPage(lastPage);
  }, [jobs.data?.total, rows.length, resolved.page, controls]);

  // The decision is only announced once the write succeeded — a failed write
  // is reported by the error dialog, not by a success announcement.
  const applyStatus = async (row: JobRowView, status: TriageStatus | null) => {
    const saved = await decision.setStatus(row.id, status);
    if (!saved) return;
    const label =
      status === null
        ? 'Cleared the decision for'
        : status === 'saved'
          ? 'Saved:'
          : status === 'applied'
            ? 'Applied:'
            : 'Hidden:';
    setLiveMessage(`${label} ${row.title}`);
  };

  // The selection survives a failed write, so the user can retry it.
  const applyBulkStatus = async (status: TriageStatus | null) => {
    const ids = [...selection.selectedIds];
    if (ids.length === 0) return;
    const saved = await decision.bulkSetStatus(ids, status);
    if (!saved) return;
    const label =
      status === null
        ? `${ids.length} decisions cleared`
        : `${ids.length} jobs marked as ${status}`;
    setLiveMessage(label);
    selection.clear();
  };

  useJobListKeyboard({
    containerRef: listRef,
    rowCount: rows.length,
    focusedIndex,
    onFocusedIndexChange: setFocusedIndex,
    onOpen: (index) => {
      const row = rows[index];
      if (row === undefined) return;
      lastOpenedIndex.current = index;
      setSelectedId(row.id);
      // Opening a job is what "seen" means.
      void decision.markSeen(row.id);
    },
    onToggle: (index) => {
      const row = rows[index];
      if (row === undefined) return;
      selection.toggle(row, index, false);
    },
    onSetStatus: (index, status) => {
      const row = rows[index];
      if (row === undefined) return;
      void applyStatus(row, status);
    },
    onFocusSearch: () => searchInputRef.current?.focus(),
    onClearSelection: selection.clear,
    enabled: selectedId === null,
  });

  const header = (
    <PageHeader>
      <PageHeaderTitle subtitle={SUBTITLE}>Jobs</PageHeaderTitle>
    </PageHeader>
  );

  if (resolved.state === 'failed') {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <EmptyState
          title="Discovery errors belong to the run"
          description="These are search-level failures, not jobs. The run that produced them lists every one of them."
          action={
            <Button variant="outline" size="sm" render={<Link to="/runs" />}>
              Open the runs
            </Button>
          }
        />
      </div>
    );
  }

  if (jobs.isPending) return <JobsSkeleton />;

  if (jobs.isError) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <ListErrorState
          title="Couldn't load your jobs"
          description="The job list didn't load, so JobHunter can't show it."
          onRetry={() => void jobs.refetch()}
        />
      </div>
    );
  }

  const total = jobs.data?.total ?? 0;
  const first = total === 0 ? 0 : (resolved.page - 1) * PAGE_SIZE + 1;
  const last = Math.min(resolved.page * PAGE_SIZE, total);

  return (
    <div className="flex flex-col gap-6">
      {header}

      <p role="status" className="sr-only">
        {countMessage}
      </p>
      <p role="status" className="sr-only">
        {liveMessage}
      </p>

      <JobsToolbar
        search={resolved}
        searchInputRef={searchInputRef}
        onState={controls.setState}
        onQuery={controls.setQuery}
        onSort={controls.setSort}
        onTriage={controls.setTriage}
        onMinScore={controls.setMinScore}
        onClearRun={controls.clearRun}
      />

      {rows.length === 0 ? (
        <EmptyState
          title={emptyTitle(resolved.state, hasFilters, anyJobs.data?.total ?? 0)}
          description={emptyDescription(resolved.state, hasFilters, anyJobs.data?.total ?? 0)}
          action={
            hasFilters ? (
              <Button variant="outline" size="sm" onClick={() => controls.clearFilters()}>
                Clear filters
              </Button>
            ) : resolved.state === 'accepted' && (anyJobs.data?.total ?? 0) > 0 ? (
              <Button variant="outline" size="sm" render={<Link to="/filters" />}>
                Review the filters
              </Button>
            ) : (anyJobs.data?.total ?? 0) === 0 ? (
              <Button variant="outline" size="sm" render={<Link to="/pipeline" />}>
                Start a run
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div ref={listRef} className={selection.selectedCount > 0 ? 'pb-16' : undefined}>
          <JobListTable
            rows={rows}
            showVerdict={resolved.state === 'all'}
            showScoreColumn={resolved.state === 'scored' || resolved.state === 'all'}
            selectedIds={selection.selectedIds}
            onToggle={(index, shiftKey) => {
              const row = rows[index];
              if (row === undefined) return;
              selection.toggle(row, index, shiftKey);
            }}
            onToggleAll={selection.toggleAll}
            onOpen={(index) => {
              const row = rows[index];
              if (row === undefined) return;
              lastOpenedIndex.current = index;
              setSelectedId(row.id);
              // Opening a job is what "seen" means.
              void decision.markSeen(row.id);
            }}
          />
        </div>
      )}

      {selection.selectedCount > 0 ? (
        <JobBulkBar
          count={selection.selectedCount}
          pending={decision.pending}
          onSetStatus={(status) => void applyBulkStatus(status)}
          onClear={selection.clear}
        />
      ) : (
        total > 0 && (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="tabular-nums">
              {first}–{last} of {total}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={resolved.page <= 1}
                onClick={() => controls.setPage(resolved.page - 1)}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={last >= total}
                onClick={() => controls.setPage(resolved.page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )
      )}

      <p className="text-xs text-muted-foreground">
        j/k move · Enter opens · x picks · s/a/h decide · c clears · / searches · Esc clears the
        selection
      </p>

      {selectedId !== null && (
        <JobDetailDrawer jobId={selectedId} onClose={() => setSelectedId(null)} />
      )}

      <ApiErrorDialog
        error={decision.error}
        title="Couldn't save the decision"
        onDismiss={decision.clearError}
      />
    </div>
  );
}

function emptyTitle(state: JobState, hasFilters: boolean, jobCount: number): string {
  if (hasFilters) return 'No jobs match these filters';
  if (jobCount === 0) return 'No jobs yet';
  if (state === 'accepted') return 'No accepted jobs';
  if (state === 'rejected') return 'No rejected jobs';
  if (state === 'scored') return 'No scored jobs';
  if (state === 'unscored') return 'No unscored jobs';
  if (isProblemState(state)) return 'No problems';
  return 'No jobs yet';
}

function emptyDescription(state: JobState, hasFilters: boolean, jobCount: number): string {
  if (hasFilters) return 'Nothing in the list matches the search and filters you picked.';
  if (jobCount === 0) return 'Start a run to collect jobs, then come back here.';
  if (state === 'accepted') {
    return 'Your filters rejected everything so far. Look at the rejected jobs to see why.';
  }
  if (state === 'rejected') return 'Every job so far passed your filters.';
  if (state === 'scored') return 'None of your jobs has a score.';
  if (state === 'unscored') return 'Every job has a score.';
  if (isProblemState(state)) {
    return 'Every job was extracted and filtered without errors.';
  }
  return 'Start a run to collect jobs, then come back here.';
}

export function JobsSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader>
        <PageHeaderTitle subtitle={SUBTITLE}>Jobs</PageHeaderTitle>
      </PageHeader>
      <Skeleton className="h-8 w-full" />
      <ListSkeleton />
    </div>
  );
}
