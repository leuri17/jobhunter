import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/shared/ui/list-states';
import { buildJobsSearch, type JobsSearch } from './jobs-search-schema';

const linkClass = buttonVariants({ variant: 'outline', size: 'sm' });

export interface JobsEmptyStateProps {
  readonly search: JobsSearch;
  /** Total of the unfiltered `all` view; `null` while it is still loading. */
  readonly allTotal: number | null;
  /** Total of the hidden jobs; `null` while it is still loading or not probed. */
  readonly hiddenTotal: number | null;
  readonly onClearFilters: () => void;
}

function stateLink(state: JobsSearch['state'], label: string): ReactNode {
  return (
    <Link
      to="/jobs"
      search={buildJobsSearch({ state, sort: 'newest', page: 1 })}
      className={linkClass}
    >
      {label}
    </Link>
  );
}

/**
 * The empty state of the list. The copy depends on why the list is empty: no
 * jobs at all, nothing in this view, or nothing matching the active filters.
 */
export function JobsEmptyState({
  search,
  allTotal,
  hiddenTotal,
  onClearFilters,
}: JobsEmptyStateProps) {
  if (search.state === 'failed') {
    return (
      <EmptyState
        title="Discovery errors belong to their run"
        description="A search result that could not be identified has no job to show here. The run that hit it lists what went wrong."
        actions={
          <Link to="/runs" className={linkClass}>
            Open runs
          </Link>
        }
      />
    );
  }

  if (allTotal === 0) {
    // A library that only holds hidden jobs is not an empty library.
    if (hiddenTotal !== null && hiddenTotal > 0) {
      return (
        <EmptyState
          title="Nothing left in this view"
          description="Every job in your library is hidden."
          actions={
            <Link
              to="/jobs"
              search={buildJobsSearch({ state: 'all', sort: 'newest', page: 1, triage: 'hidden' })}
              className={linkClass}
            >
              Show hidden jobs
            </Link>
          }
        />
      );
    }
    // `triage=hidden` with nothing visible and nothing hidden is an empty library;
    // otherwise the hidden total is still loading.
    if (hiddenTotal !== 0 && search.triage !== 'hidden') return null;
    return (
      <EmptyState
        title="No jobs yet"
        description="Start a run to collect jobs, then come back here."
        actions={
          <Link to="/pipeline" className={linkClass}>
            Start a run
          </Link>
        }
      />
    );
  }

  if (search.triage === 'hidden') {
    return (
      <EmptyState
        title="No hidden jobs"
        description="Nothing is hidden right now."
        actions={stateLink('accepted', 'Back to accepted jobs')}
      />
    );
  }

  const hasFilters =
    search.q !== undefined ||
    search.run !== undefined ||
    search.triage !== undefined ||
    search.minScore !== undefined;

  if (hasFilters) {
    return (
      <EmptyState
        title="No jobs match these filters"
        description="The search or the filters you picked left nothing in this view."
        actions={
          <button type="button" className={linkClass} onClick={onClearFilters}>
            Clear filters
          </button>
        }
      />
    );
  }

  switch (search.state) {
    case 'accepted':
      return (
        <EmptyState
          title="No accepted jobs"
          description="Your filters rejected everything so far. Review the rules or check the Rejected view."
          actions={
            <>
              <Link to="/filters" className={linkClass}>
                Review the rules
              </Link>
              {stateLink('rejected', 'See rejected jobs')}
            </>
          }
        />
      );
    case 'rejected':
      return (
        <EmptyState
          title="No rejected jobs"
          description="Every job so far passed your filters."
          actions={stateLink('accepted', 'Back to accepted jobs')}
        />
      );
    case 'scored':
      return (
        <EmptyState
          title="No scored jobs"
          description="Nothing has been scored yet. The accepted jobs are still there to review."
          actions={stateLink('accepted', 'Back to accepted jobs')}
        />
      );
    case 'unscored':
      return (
        <EmptyState
          title="No unscored jobs"
          description="Every accepted job already has a score."
          actions={stateLink('scored', 'See scored jobs')}
        />
      );
    case 'partial':
      return (
        <EmptyState
          title="No partial extractions"
          description="Every job was extracted completely."
          actions={stateLink('accepted', 'Back to accepted jobs')}
        />
      );
    case 'filter-errors':
      return (
        <EmptyState
          title="No filter errors"
          description="Every job was filtered without errors."
          actions={stateLink('accepted', 'Back to accepted jobs')}
        />
      );
    case 'scoring-errors':
      return (
        <EmptyState
          title="No scoring errors"
          description="No scoring attempt has failed."
          actions={stateLink('accepted', 'Back to accepted jobs')}
        />
      );
    case 'all':
      return (
        <EmptyState
          title="No jobs yet"
          description="Start a run to collect jobs, then come back here."
          actions={
            <Link to="/pipeline" className={linkClass}>
              Start a run
            </Link>
          }
        />
      );
    default: {
      const exhaustive: never = search.state;
      void exhaustive;
      return null;
    }
  }
}
