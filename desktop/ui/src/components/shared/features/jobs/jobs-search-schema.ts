import { z } from 'zod';

/**
 * The URL contract of the Jobs page.
 *
 * Every filter the list understands lives in the query string, so a view can
 * be shared, reloaded and restored. A value the page does not understand is
 * dropped, and the defaults stay implicit: the default view is a clean
 * `/jobs`, and the URL only carries what the user actually chose.
 */

export const JOB_STATES = [
  'accepted',
  'rejected',
  'all',
  'scored',
  'unscored',
  'partial',
  'filter-errors',
  'scoring-errors',
  'failed',
] as const;

export const JOB_SORTS = ['newest', 'oldest', 'score', 'company'] as const;

export const JOB_TRIAGE_FILTERS = ['saved', 'applied', 'hidden', 'new'] as const;

/** The states the triage list offers (the problem states live in their own tab). */
export const JOB_LIST_STATES = ['accepted', 'rejected', 'all', 'scored', 'unscored'] as const;

/** The states the problems tab offers. */
export const JOB_PROBLEM_STATES = ['partial', 'filter-errors', 'scoring-errors'] as const;

/** The longest search string the list accepts. */
export const MAX_JOB_QUERY_LENGTH = 120;

/** The default view: the accepted jobs, newest first. */
export const DEFAULT_JOB_STATE = 'accepted';
export const DEFAULT_JOB_SORT = 'newest';

export const JobsSearchSchema = z.object({
  state: z.enum(JOB_STATES).optional().catch(undefined),
  q: z.string().trim().max(MAX_JOB_QUERY_LENGTH).optional().catch(undefined),
  sort: z.enum(JOB_SORTS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  run: z
    .string()
    .regex(/^run_\d+$/)
    .optional()
    .catch(undefined),
  triage: z.enum(JOB_TRIAGE_FILTERS).optional().catch(undefined),
  minScore: z.coerce.number().int().min(0).max(100).optional().catch(undefined),
});

export type JobsSearch = z.infer<typeof JobsSearchSchema>;

export type JobState = NonNullable<JobsSearch['state']>;
export type JobSort = NonNullable<JobsSearch['sort']>;
export type JobTriageFilter = NonNullable<JobsSearch['triage']>;

/** The search with its defaults applied — what the list actually renders. */
export interface ResolvedJobsSearch {
  readonly state: JobState;
  readonly sort: JobSort;
  readonly page: number;
  readonly q: string | undefined;
  readonly run: string | undefined;
  readonly triage: JobTriageFilter | undefined;
  readonly minScore: number | undefined;
}

/** Apply the defaults the URL leaves implicit. */
export function resolveJobsSearch(search: JobsSearch): ResolvedJobsSearch {
  return {
    state: search.state ?? DEFAULT_JOB_STATE,
    sort: search.sort ?? DEFAULT_JOB_SORT,
    page: search.page ?? 1,
    q: search.q,
    run: search.run,
    triage: search.triage,
    minScore: search.minScore,
  };
}

/** The labels the state chips and selects use. */
export const JOB_STATE_LABELS: Record<JobState, string> = {
  accepted: 'Accepted',
  rejected: 'Rejected',
  all: 'All',
  scored: 'Scored',
  unscored: 'Unscored',
  partial: 'Partial extraction',
  'filter-errors': 'Filter errors',
  'scoring-errors': 'Scoring errors',
  failed: 'Discovery errors',
};

export const JOB_SORT_LABELS: Record<JobSort, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  score: 'Highest score',
  company: 'Company A–Z',
};

export const JOB_TRIAGE_LABELS: Record<JobTriageFilter, string> = {
  saved: 'Saved',
  applied: 'Applied',
  hidden: 'Hidden',
  new: 'Not opened yet',
};

/** The problem states live in their own tab; everything else is the job list. */
export function isProblemState(state: JobState): boolean {
  return state === 'partial' || state === 'filter-errors' || state === 'scoring-errors';
}
