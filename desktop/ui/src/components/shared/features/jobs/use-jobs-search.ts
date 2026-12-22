import { useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';

import type { JobSort, JobState, JobTriageFilter, JobsSearch } from './jobs-search-schema';

/**
 * The URL is the only place the list's state lives.
 *
 * Every control writes to the query string; nothing keeps a copy in component
 * state, so a reload, a shared link and the browser's back button all restore
 * the same view. Changing a filter returns to the first page.
 */
export interface JobsSearchControls {
  readonly setState: (state: JobState) => void;
  readonly setQuery: (query: string) => void;
  readonly setSort: (sort: JobSort) => void;
  readonly setTriage: (triage: JobTriageFilter | undefined) => void;
  readonly setMinScore: (minScore: number | undefined) => void;
  readonly setPage: (page: number) => void;
  readonly clearFilters: () => void;
  readonly clearRun: () => void;
}

export function useJobsSearch(): JobsSearchControls {
  const navigate = useNavigate();

  const apply = useCallback(
    (patch: Partial<JobsSearch>, options?: { readonly keepPage?: boolean }) => {
      void navigate({
        to: '/jobs',
        search: (previous) => ({
          state: 'state' in patch ? patch.state : previous.state,
          sort: 'sort' in patch ? patch.sort : previous.sort,
          page: options?.keepPage === true ? (patch.page ?? previous.page ?? 1) : (patch.page ?? 1),
          q: 'q' in patch ? patch.q : previous.q,
          run: 'run' in patch ? patch.run : previous.run,
          triage: 'triage' in patch ? patch.triage : previous.triage,
          minScore: 'minScore' in patch ? patch.minScore : previous.minScore,
        }),
      });
    },
    [navigate],
  );

  return {
    // Changing the view drops the minimum score: it only means something in
    // the scored view, and a filter the user cannot see would silently
    // hide jobs.
    setState: (state) => apply({ state, minScore: undefined }),
    setQuery: (query) => apply({ q: query.trim().length === 0 ? undefined : query }),
    setSort: (sort) => apply({ sort }),
    setTriage: (triage) => apply({ triage }),
    setMinScore: (minScore) => apply({ minScore }),
    setPage: (page) => apply({ page: Math.max(1, page) }, { keepPage: true }),
    clearFilters: () =>
      apply({ q: undefined, triage: undefined, minScore: undefined, run: undefined }),
    clearRun: () => apply({ run: undefined }),
  };
}
