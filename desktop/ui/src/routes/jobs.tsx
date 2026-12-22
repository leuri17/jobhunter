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
  const clearSelection = selection.clear;

  useEffect(() => {
    clearSelection();
  }, [search.state, search.q, search.sort, search.page, search.run, search.triage, clearSelection]);

  useEffect(() => {
    if (jobs.data === undefined) return;
    const pages = Math.max(1, Math.ceil(jobs.data.total / PAGE_SIZE));
    setLiveMessage(`${jobs.data.total} jobs, page ${resolved.page} of ${pages}`);
  }, [jobs.data, resolved.page]);

  useEffect(() => {
    if (selectedId !== null) return;
    const index = lastOpenedIndex.current;
    if (index === null) return;
    focusRowButton(listRef.current, index);
  }, [selectedId]);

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
  const hasFilters =
    resolved.q !== undefined ||
    resolved.triage !== undefined ||
    resolved.minScore !== undefined ||
    resolved.run !== undefined;

  return (
    <div className="flex flex-col gap-6">
      {header}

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
        onClearRun={controls.clearRun}
      />

      {rows.length === 0 ? (
        <EmptyState
          title={emptyTitle(resolved.state, hasFilters)}
          description={emptyDescription(resolved.state, hasFilters)}
          action={
            hasFilters ? (
              <Button variant="outline" size="sm" onClick={() => controls.clearFilters()}>
                Clear filters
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

function emptyTitle(state: JobState, hasFilters: boolean): string {
  if (hasFilters) return 'No jobs match these filters';
  if (state === 'accepted') return 'No accepted jobs';
  if (state === 'rejected') return 'No rejected jobs';
  if (isProblemState(state)) return 'No problems';
  return 'No jobs yet';
}

function emptyDescription(state: JobState, hasFilters: boolean): string {
  if (hasFilters) return 'Nothing in the list matches the search and filters you picked.';
  if (state === 'accepted') {
    return 'Your filters rejected everything so far. Look at the rejected jobs to see why.';
  }
  if (state === 'rejected') return 'Every job so far passed your filters.';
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
