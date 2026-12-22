import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { ACTION_GUIDANCE } from '@/lib/error-surfaces';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, PageHeaderTitle } from '@/components/shared/layout/page-header';
import { ApiErrorDialog } from '@/components/shared/ui/api-error-dialog';
import { ListErrorState, ListSkeleton } from '@/components/shared/ui/list-states';
import { JobBulkBar } from '@/components/shared/features/jobs/job-bulk-bar';
import { JobListTable } from '@/components/shared/features/jobs/job-list-table';
import {
  rowTitle,
  toJobRowViewModel,
  type JobRowViewModel,
} from '@/components/shared/features/jobs/job-row-view-model';
import { JobsEmptyState } from '@/components/shared/features/jobs/jobs-list-states';
import { JobsToolbar, type NavigateOptions } from '@/components/shared/features/jobs/jobs-toolbar';
import { useJobDecision } from '@/components/shared/features/jobs/use-job-decision';
import { useJobListKeyboard } from '@/components/shared/features/jobs/use-job-list-keyboard';
import {
  consumeReturnFocusJobId,
  jobsListSession,
} from '@/components/shared/features/jobs/jobs-list-session';
import { useJobsScrollRestoration } from '@/components/shared/features/jobs/use-jobs-scroll-restoration';
import {
  JobsSearchSchema,
  buildJobsSearch,
  withSearchDefaults,
  type JobsSearch,
  type JobsSearchPatch,
} from '@/components/shared/features/jobs/jobs-search-schema';
import {
  JOBS_PAGE_SIZE,
  jobsListQueryKey,
  listJobsParams,
} from '@/components/shared/features/jobs/jobs-list-query';
import type { TriageStatus } from '@/lib/types';

const SUBTITLE = 'Jobs your filters accepted, and the ones you decided about.';

const STATUS_LABELS: Readonly<Record<TriageStatus, string>> = {
  saved: 'Saved',
  applied: 'Applied',
  hidden: 'Hidden',
};

export const Route = createFileRoute('/jobs')({
  // The router writes the validated search back into the URL on every
  // transition, so the validator returns only what differs from the defaults —
  // otherwise a clean `/jobs` would grow `?state=accepted&sort=newest&page=1`.
  validateSearch: (search) => buildJobsSearch(JobsSearchSchema.parse(search)),
  component: JobsRoute,
  pendingComponent: JobsSkeleton,
});

function JobsRoute() {
  const search = withSearchDefaults(Route.useSearch());
  const navigate = useNavigate();
  const onNavigate = useCallback(
    (patch: JobsSearchPatch, options?: NavigateOptions) => {
      void navigate({
        to: '/jobs',
        search: (previous: JobsSearchPatch) => buildJobsSearch({ ...previous, ...patch }),
        ...(options?.replace === true ? { replace: true } : {}),
      });
    },
    [navigate],
  );
  return <JobsPage search={search} onNavigate={onNavigate} />;
}

export interface JobsPageProps {
  readonly search: JobsSearch;
  readonly onNavigate: (patch: JobsSearchPatch, options?: NavigateOptions) => void;
}

interface JobsPagerProps {
  readonly offset: number;
  readonly returned: number;
  readonly total: number;
  readonly page: number;
  readonly lastPage: number;
  readonly canUndo: boolean;
  readonly onNavigate: (patch: JobsSearchPatch) => void;
}

function JobsPager({
  offset,
  returned,
  total,
  page,
  lastPage,
  canUndo,
  onNavigate,
}: JobsPagerProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          {`${total === 0 ? 0 : offset + 1}–${offset + returned} of ${total}`}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => onNavigate({ page: page - 1 })}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= lastPage}
            onClick={() => onNavigate({ page: page + 1 })}
          >
            Next
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {`j/k move · Enter open · x select · s save · a applied · h hide · c clear · / search · Esc clear selection${
          canUndo ? ' · u undo' : ''
        }`}
      </p>
    </div>
  );
}

type LastWrite =
  | { readonly kind: 'single'; readonly internalId: number; readonly status: TriageStatus | null }
  | {
      readonly kind: 'bulk';
      readonly ids: readonly number[];
      readonly status: TriageStatus | null;
    };

export function JobsPage({ search, onNavigate: navigateProp }: JobsPageProps) {
  const onNavigate = useCallback(
    (patch: JobsSearchPatch, options?: NavigateOptions) => {
      // A minimum score only means something in the scored view.
      const next =
        patch.state !== undefined && patch.state !== 'scored' && search.minScore !== undefined
          ? { ...patch, minScore: undefined }
          : patch;
      if (options === undefined) navigateProp(next);
      else navigateProp(next, options);
    },
    [navigateProp, search.minScore],
  );

  const navigate = useNavigate();
  const { setStatus, bulkSetStatus, pending, error, clearError, undo, canUndo } = useJobDecision();

  const searchInputRef = useRef<HTMLInputElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const arrivalFocusRef = useRef(false);
  const lastToggledRef = useRef<number | null>(null);
  const lastWriteRef = useRef<LastWrite | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());
  const [announcement, setAnnouncement] = useState('');
  const [triageAnnouncement, setTriageAnnouncement] = useState('');

  const list = useQuery({
    queryKey: jobsListQueryKey(search),
    queryFn: () => api.listJobs(listJobsParams(search)),
    enabled: search.state !== 'failed',
  });

  const rows = useMemo(
    () => (list.data?.jobs ?? []).map((row) => toJobRowViewModel(row)),
    [list.data],
  );
  const total = list.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / JOBS_PAGE_SIZE));
  const empty = list.isSuccess && rows.length === 0;
  const hasFilters =
    search.q !== undefined ||
    search.run !== undefined ||
    search.triage !== undefined ||
    search.minScore !== undefined;

  const probe = useQuery({
    queryKey: ['jobs', 'probe', 'all'],
    queryFn: () => api.listJobs({ state: 'all', limit: 1 }),
    enabled: empty && (search.state !== 'all' || hasFilters),
  });
  const visibleTotal = search.state === 'all' && !hasFilters ? total : (probe.data?.total ?? null);

  // A library that only holds hidden jobs looks empty in every default view;
  // one more cheap probe keeps the empty state from claiming the library is empty.
  const hiddenProbe = useQuery({
    queryKey: ['jobs', 'probe', 'hidden'],
    queryFn: () => api.listJobs({ state: 'all', limit: 1, triage: 'hidden' }),
    enabled: empty && visibleTotal === 0 && search.triage !== 'hidden',
  });
  const hiddenTotal = hiddenProbe.data?.total ?? null;
  const probesFailed = probe.isError || hiddenProbe.isError;

  useEffect(() => {
    if (list.data === undefined) return;
    const count = list.data.total;
    setAnnouncement(`${count} ${count === 1 ? 'job' : 'jobs'}, page ${search.page} of ${lastPage}`);
  }, [list.data, search.page, lastPage]);

  useEffect(() => {
    if (list.data === undefined) return;
    if (list.data.jobs.length === 0 && list.data.total > 0 && search.page > lastPage) {
      onNavigate({ page: lastPage }, { replace: true });
    }
  }, [list.data, lastPage, onNavigate, search.page]);

  const rowIds = useMemo(
    () =>
      rows
        .filter(
          (row): row is Exclude<JobRowViewModel, { kind: 'excluded' }> => row.kind !== 'excluded',
        )
        .map((row) => row.internalId),
    [rows],
  );

  const toggleRow = useCallback(
    (internalId: number, shiftKey: boolean) => {
      const anchor = lastToggledRef.current;
      lastToggledRef.current = internalId;
      setSelected((current) => {
        const next = new Set(current);
        const from = anchor === null ? -1 : rowIds.indexOf(anchor);
        const to = rowIds.indexOf(internalId);
        if (shiftKey && from !== -1 && to !== -1) {
          for (const id of rowIds.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(id);
          return next;
        }
        if (next.has(internalId)) next.delete(internalId);
        else next.add(internalId);
        return next;
      });
    },
    [rowIds],
  );

  const toggleAll = useCallback(() => {
    setSelected((current) =>
      rowIds.length > 0 && rowIds.every((id) => current.has(id)) ? new Set() : new Set(rowIds),
    );
  }, [rowIds]);

  const openJob = useCallback(
    (row: JobRowViewModel) => {
      if (row.kind === 'excluded') return;
      jobsListSession.returnFocusJobId = row.id;
      void navigate({
        to: '/jobs/$jobId',
        params: { jobId: row.id },
        search: buildJobsSearch(search),
      });
    },
    [navigate, search],
  );

  const applySingle = useCallback(
    async (internalId: number, status: TriageStatus | null) => {
      lastWriteRef.current = { kind: 'single', internalId, status };
      const ok = await setStatus(`job_${internalId}`, status);
      if (!ok) return;
      const row = rows.find(
        (candidate): candidate is Exclude<JobRowViewModel, { kind: 'excluded' }> =>
          candidate.kind !== 'excluded' && candidate.internalId === internalId,
      );
      const label = status === null ? 'Decision cleared' : STATUS_LABELS[status];
      const title = row === undefined ? 'job' : rowTitle(row);
      setTriageAnnouncement(
        status === 'hidden'
          ? `${label}: ${title}. Undo available — press u.`
          : `${label}: ${title}`,
      );
    },
    [rows, setStatus],
  );

  const applyBulk = useCallback(
    async (ids: readonly number[], status: TriageStatus | null) => {
      lastWriteRef.current = { kind: 'bulk', ids, status };
      const ok = await bulkSetStatus(ids, status);
      // A failed write keeps the selection so the user can retry.
      if (!ok) return;
      setSelected(new Set());
      const count = ids.length;
      const message =
        status === null
          ? `${count} ${count === 1 ? 'decision' : 'decisions'} cleared`
          : `${count} ${count === 1 ? 'job' : 'jobs'} marked as ${status}`;
      setTriageAnnouncement(
        status === 'hidden' ? `${message}. Undo available — press u.` : message,
      );
    },
    [bulkSetStatus],
  );

  const retryLastWrite = useCallback(() => {
    const last = lastWriteRef.current;
    if (last === null) return;
    if (last.kind === 'single') void applySingle(last.internalId, last.status);
    else void applyBulk(last.ids, last.status);
  }, [applyBulk, applySingle]);

  const focusRow = useCallback((index: number) => {
    document.querySelector<HTMLElement>(`[data-job-row-index="${index}"]`)?.focus();
  }, []);

  const onUndo = useCallback(() => {
    void undo();
  }, [undo]);

  const keyboard = useJobListKeyboard({
    rowCount: rows.length,
    onOpen: (index) => {
      const row = rows[index];
      if (row !== undefined) openJob(row);
    },
    onToggleSelected: (index) => {
      const row = rows[index];
      if (row !== undefined && row.kind !== 'excluded') toggleRow(row.internalId, false);
    },
    onSetStatus: (index, status) => {
      const row = rows[index];
      if (row !== undefined && row.kind !== 'excluded') void applySingle(row.internalId, status);
    },
    onFocusSearch: () => searchInputRef.current?.focus(),
    onClearSelection: () => setSelected(new Set()),
    focusRow,
    ...(canUndo ? { onUndo } : {}),
  });

  const { setFocusedIndex } = keyboard;
  const searchKey = JSON.stringify(search);
  useJobsScrollRestoration(searchKey, pageRef);

  // Focus on arrival (§6.6): the row the user came back from, or the `h1` when
  // they arrived from somewhere else or that row is no longer on the page.
  // Waits for the first settled list so the row exists to be focused.
  useEffect(() => {
    if (arrivalFocusRef.current) return;
    if (list.isPending && search.state !== 'failed') return;
    arrivalFocusRef.current = true;

    const returnJobId = consumeReturnFocusJobId();
    const container = pageRef.current;
    if (container === null) return;

    if (returnJobId !== null) {
      const index = rows.findIndex(
        (row): row is Exclude<JobRowViewModel, { kind: 'excluded' }> =>
          row.kind !== 'excluded' && row.id === returnJobId,
      );
      const link =
        index === -1
          ? null
          : container.querySelector<HTMLElement>(`[data-job-row-index="${index}"]`);
      if (link !== null) {
        link.scrollIntoView?.({ block: 'nearest' });
        link.focus({ preventScroll: true });
        return;
      }
    }
    headingRef.current?.focus();
  }, [list.isPending, rows, search.state]);

  useEffect(() => {
    setSelected(new Set());
    lastToggledRef.current = null;
    setFocusedIndex(-1);
  }, [searchKey, setFocusedIndex]);

  const clearFilters = useCallback(() => {
    onNavigate({ q: undefined, run: undefined, triage: undefined, minScore: undefined, page: 1 });
  }, [onNavigate]);

  let content: ReactNode;
  if (search.state === 'failed') {
    content = (
      <JobsEmptyState
        search={search}
        allTotal={null}
        hiddenTotal={null}
        onClearFilters={clearFilters}
      />
    );
  } else if (list.isPending) {
    content = <ListSkeleton rows={8} />;
  } else if (list.isError) {
    content = (
      <ListErrorState
        title="Couldn't load your jobs"
        description="The job list didn't load, so JobHunter can't show your jobs."
        onRetry={() => void list.refetch()}
      />
    );
  } else if (empty) {
    const waitingForProbes =
      !probesFailed &&
      (visibleTotal === null ||
        (visibleTotal === 0 && hiddenTotal === null && search.triage !== 'hidden'));
    content = waitingForProbes ? (
      <ListSkeleton rows={3} />
    ) : (
      <JobsEmptyState
        search={search}
        allTotal={probesFailed ? null : visibleTotal}
        hiddenTotal={probesFailed ? null : hiddenTotal}
        onClearFilters={clearFilters}
      />
    );
  } else {
    content = (
      <>
        <JobListTable
          rows={rows}
          state={search.state}
          selected={selected}
          linkSearch={buildJobsSearch(search)}
          onToggleRow={toggleRow}
          onToggleAll={toggleAll}
          onRowFocus={setFocusedIndex}
        />
        {selected.size > 0 ? (
          <JobBulkBar
            count={selected.size}
            pending={pending}
            onSetStatus={(status) => void applyBulk([...selected], status)}
            onClearSelection={() => setSelected(new Set())}
          />
        ) : (
          <JobsPager
            offset={list.data?.offset ?? 0}
            returned={list.data?.returned ?? 0}
            total={total}
            page={search.page}
            lastPage={lastPage}
            canUndo={canUndo}
            onNavigate={onNavigate}
          />
        )}
      </>
    );
  }

  return (
    <div ref={pageRef} className="flex flex-col gap-6">
      <PageHeader>
        <PageHeaderTitle headingRef={headingRef} subtitle={SUBTITLE}>
          Jobs
        </PageHeaderTitle>
      </PageHeader>

      <JobsToolbar
        search={search}
        onNavigate={onNavigate}
        searchInputRef={searchInputRef}
        onSearchEscape={() => {
          if (rows.length === 0) return;
          setFocusedIndex(0);
          focusRow(0);
        }}
      />

      {content}

      <p role="status" data-testid="jobs-live-region" className="sr-only">
        {announcement}
      </p>
      <p role="status" data-testid="jobs-triage-live-region" className="sr-only">
        {triageAnnouncement}
      </p>

      <ApiErrorDialog
        error={error}
        title="Couldn't save your decision"
        guidance={ACTION_GUIDANCE.jobsTriage}
        onAction={retryLastWrite}
        onDismiss={clearError}
      />
    </div>
  );
}

export function JobsSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader>
        <PageHeaderTitle subtitle={SUBTITLE}>Jobs</PageHeaderTitle>
      </PageHeader>
      <Skeleton className="h-8 w-full" />
      <ListSkeleton rows={8} />
    </div>
  );
}
