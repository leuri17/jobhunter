import { z } from 'zod';

/** Every state the list can ask for; the last four are the Problems tab. */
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

/** The triage states, shown as chips inside the Jobs tab. */
export const JOBS_TAB_STATES = ['accepted', 'rejected', 'all', 'scored', 'unscored'] as const;

/** The problem states, shown as chips inside the Problems tab. */
export const PROBLEMS_TAB_STATES = ['partial', 'filter-errors', 'scoring-errors'] as const;

export type JobState = (typeof JOB_STATES)[number];
export type JobSort = (typeof JOB_SORTS)[number];
export type JobTriageFilter = (typeof JOB_TRIAGE_FILTERS)[number];
export type JobsTab = 'jobs' | 'problems';

export const JOB_STATE_LABELS: Readonly<Record<JobState, string>> = {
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

const DEFAULT_STATE: JobState = 'accepted';
const DEFAULT_SORT: JobSort = 'newest';
const DEFAULT_PAGE = 1;

/**
 * The `/jobs` search contract. Every field degrades to its default instead of
 * failing, so a hand-edited URL never 500s; unknown keys are dropped.
 */
export const JobsSearchSchema = z.object({
  state: z.enum(JOB_STATES).catch(DEFAULT_STATE),
  q: z.string().trim().max(120).optional().catch(undefined),
  sort: z.enum(JOB_SORTS).catch(DEFAULT_SORT),
  page: z.coerce.number().int().min(1).catch(DEFAULT_PAGE),
  run: z
    .string()
    .regex(/^run_\d+$/)
    .optional()
    .catch(undefined),
  triage: z.enum(JOB_TRIAGE_FILTERS).optional().catch(undefined),
  minScore: z.coerce.number().int().min(0).max(100).optional().catch(undefined),
});

export type JobsSearch = z.infer<typeof JobsSearchSchema>;

/** The subset of the search a navigation writes — everything else stays default. */
export type JobsSearchPatch = Partial<JobsSearch>;

/** Which tab a state belongs to. */
export function tabForState(state: JobState): JobsTab {
  return (PROBLEMS_TAB_STATES as readonly JobState[]).includes(state) || state === 'failed'
    ? 'problems'
    : 'jobs';
}

/**
 * The search a link or a navigation writes. The router's types ask for the
 * full validated shape, while the URL must only carry what differs from the
 * defaults — `validateSearch` fills the rest back in on the next parse.
 */
export function toRouterSearch(patch: JobsSearchPatch): JobsSearch {
  return patch as JobsSearch;
}

/**
 * Drop every default so the untouched view is a clean `/jobs` and a change
 * writes only what differs. A missing key counts as its default, so a partial
 * search (what the router hands a navigation) never writes `undefined` into the
 * URL.
 */
export function buildJobsSearch(next: JobsSearchPatch): JobsSearchPatch {
  const out: JobsSearchPatch = {};
  if (next.state !== undefined && next.state !== DEFAULT_STATE) out.state = next.state;
  if (next.sort !== undefined && next.sort !== DEFAULT_SORT) out.sort = next.sort;
  if (next.page !== undefined && next.page !== DEFAULT_PAGE) out.page = next.page;
  if (next.q !== undefined) out.q = next.q;
  if (next.run !== undefined) out.run = next.run;
  if (next.triage !== undefined) out.triage = next.triage;
  if (next.minScore !== undefined) out.minScore = next.minScore;
  return out;
}
