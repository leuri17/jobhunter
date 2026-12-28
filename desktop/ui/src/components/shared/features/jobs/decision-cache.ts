import type { JobListRow } from '@jobhunter/core/inspection';
import type { GetJobResponse, ListJobsResponse, TriageStatus } from '@/lib/types';
import type { JobTriageFilter } from './jobs-search-schema';

/**
 * Mirrors the list query's server-side visibility rule, so an optimistic write
 * leaves a page in the state the next refetch would.
 */
export function isRowVisible(
  triage: JobTriageFilter | undefined,
  status: TriageStatus | null,
  seen: boolean,
): boolean {
  switch (triage) {
    case 'hidden':
    case 'saved':
    case 'applied':
      return status === triage;
    case 'new':
      return !seen;
    default:
      return status !== 'hidden';
  }
}

function isJobShaped(row: JobListRow): row is Exclude<JobListRow, { state: 'failed' }> {
  return row.state !== 'failed';
}

/**
 * Apply a triage write to one cached list page. Rows that stop matching the
 * page's filter leave it and `total` / `returned` drop with them; the rows that
 * stay get the new status and are marked seen, because every decision write
 * marks the job seen. The input is not mutated.
 */
export function applyDecisionToListPage(
  data: ListJobsResponse,
  triage: JobTriageFilter | undefined,
  internalIds: ReadonlySet<number>,
  status: TriageStatus | null,
): ListJobsResponse {
  let dropped = 0;
  const jobs: JobListRow[] = [];

  for (const row of data.jobs) {
    if (!isJobShaped(row) || !internalIds.has(row.internalId)) {
      jobs.push(row);
      continue;
    }
    const decision = { ...row.decision, status, seen: true };
    if (!isRowVisible(triage, decision.status, decision.seen)) {
      dropped += 1;
      continue;
    }
    jobs.push({ ...row, decision });
  }

  if (dropped === 0 && jobs.length === data.jobs.length) {
    // Nothing left the page; still return the patched rows.
    return { ...data, jobs };
  }

  return {
    ...data,
    jobs,
    total: Math.max(0, data.total - dropped),
    returned: jobs.length,
  };
}

/** Apply a triage write to the cached detail payload. The input is not mutated. */
export function applyDecisionToJob(
  payload: GetJobResponse,
  status: TriageStatus | null,
): GetJobResponse {
  const now = new Date().toISOString();
  return {
    ...payload,
    decision: { ...payload.decision, status, seenAt: now, updatedAt: now },
  };
}

/**
 * Each id's status before a write, read from the cached list pages first and the
 * cached detail payloads second. An id found in neither answers `null` — "no
 * decision" — which is the safe assumption for a restore.
 */
export function collectPriorStatuses(
  listPages: readonly (readonly [readonly unknown[], ListJobsResponse | undefined])[],
  jobPayloads: readonly (GetJobResponse | undefined)[],
  internalIds: readonly number[],
): ReadonlyMap<number, TriageStatus | null> {
  const fromLists = new Map<number, TriageStatus | null>();
  for (const [, data] of listPages) {
    if (data === undefined) continue;
    for (const row of data.jobs) {
      if (!isJobShaped(row)) continue;
      if (!fromLists.has(row.internalId)) fromLists.set(row.internalId, row.decision.status);
    }
  }

  const fromPayloads = new Map<number, TriageStatus | null>();
  for (const payload of jobPayloads) {
    if (payload === undefined) continue;
    if (!fromPayloads.has(payload.internalId)) {
      fromPayloads.set(payload.internalId, payload.decision.status);
    }
  }

  const prior = new Map<number, TriageStatus | null>();
  for (const internalId of internalIds) {
    prior.set(internalId, fromLists.get(internalId) ?? fromPayloads.get(internalId) ?? null);
  }
  return prior;
}

const GROUP_ORDER: readonly (TriageStatus | null)[] = ['saved', 'applied', 'hidden', null];

/**
 * Group ids by the status they have to be restored to. The bulk endpoint sets
 * one status for every id, so a selection with mixed prior statuses needs one
 * call per group.
 */
export function groupByPriorStatus(
  prior: ReadonlyMap<number, TriageStatus | null>,
): readonly { readonly status: TriageStatus | null; readonly internalIds: readonly number[] }[] {
  const groups = new Map<TriageStatus | null, number[]>();
  for (const status of GROUP_ORDER) groups.set(status, []);
  for (const [internalId, status] of prior) {
    const bucket = groups.get(status);
    if (bucket !== undefined) bucket.push(internalId);
  }
  return GROUP_ORDER.flatMap((status) => {
    const internalIds = groups.get(status) ?? [];
    return internalIds.length === 0 ? [] : [{ status, internalIds }];
  });
}
