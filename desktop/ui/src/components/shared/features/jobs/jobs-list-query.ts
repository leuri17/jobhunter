import { JOB_SORTS, JOB_STATES, JOB_TRIAGE_FILTERS, type JobsSearch } from './jobs-search-schema';
import type { ListJobsParams } from '@/lib/types';

/** Rows per page. The sidecar defaults to the same limit. */
export const JOBS_PAGE_SIZE = 50;

/**
 * The `GET /api/jobs` parameters for a validated search. Every absent
 * refinement is omitted rather than sent as `undefined`, so the request URL
 * carries only what the user actually set.
 */
export function listJobsParams(search: JobsSearch): ListJobsParams {
  return {
    state: search.state,
    limit: JOBS_PAGE_SIZE,
    page: search.page,
    sort: search.sort,
    ...(search.q !== undefined ? { q: search.q } : {}),
    ...(search.run !== undefined ? { run: search.run } : {}),
    ...(search.triage !== undefined ? { triage: search.triage } : {}),
    ...(search.minScore !== undefined ? { minScore: search.minScore } : {}),
  };
}

/**
 * The one query key every consumer of a jobs page uses. The list page and the
 * detail page's prev/next must produce a byte-identical key, or the detail page
 * would refetch a result set the list already has in cache.
 */
export function jobsListQueryKey(search: JobsSearch): readonly ['jobs', JobsSearch] {
  return ['jobs', search];
}

const JOB_STATE_SET: ReadonlySet<string> = new Set(JOB_STATES);
const JOB_SORT_SET: ReadonlySet<string> = new Set(JOB_SORTS);
const JOB_TRIAGE_SET: ReadonlySet<string> = new Set(JOB_TRIAGE_FILTERS);

function isJobsSearch(value: unknown): value is JobsSearch {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (typeof record['state'] !== 'string' || !JOB_STATE_SET.has(record['state'])) return false;
  if (typeof record['sort'] !== 'string' || !JOB_SORT_SET.has(record['sort'])) return false;
  if (typeof record['page'] !== 'number' || !Number.isInteger(record['page'])) return false;
  if (record['page'] < 1) return false;
  const triage = record['triage'];
  if (triage !== undefined && (typeof triage !== 'string' || !JOB_TRIAGE_SET.has(triage))) {
    return false;
  }
  return true;
}

/**
 * The search a cached `['jobs', …]` entry was fetched for, or `null` when the
 * entry is not a real list page — the `['jobs', 'probe', …]` empty-state probes
 * and any other prefix match must never be patched as if they were a page.
 */
export function jobsListSearchFromKey(key: readonly unknown[]): JobsSearch | null {
  if (key.length !== 2 || key[0] !== 'jobs') return null;
  const search = key[1];
  return isJobsSearch(search) ? search : null;
}
