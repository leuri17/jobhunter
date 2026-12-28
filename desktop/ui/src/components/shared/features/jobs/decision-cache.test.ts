import { describe, expect, it } from 'vitest';
import type { GetJobResponse, ListJobsResponse, TriageStatus } from '@/lib/types';
import {
  applyDecisionToJob,
  applyDecisionToListPage,
  collectPriorStatuses,
  groupByPriorStatus,
  isRowVisible,
} from './decision-cache';
import {
  acceptedRow,
  idsOf,
  jobPayload,
  jobRow,
  listPage,
  type AcceptedRow,
} from './job-test-fixtures';

function page(rows: readonly AcceptedRow[], total = rows.length): ListJobsResponse {
  return listPage(rows, { total });
}

describe('isRowVisible', () => {
  it('excludes hidden jobs from the default view', () => {
    expect(isRowVisible(undefined, null, true)).toBe(true);
    expect(isRowVisible(undefined, 'saved', true)).toBe(true);
    expect(isRowVisible(undefined, 'applied', true)).toBe(true);
    expect(isRowVisible(undefined, 'hidden', true)).toBe(false);
  });

  it('shows only the matching status for a status filter', () => {
    expect(isRowVisible('hidden', 'hidden', true)).toBe(true);
    expect(isRowVisible('hidden', 'saved', true)).toBe(false);
    expect(isRowVisible('saved', 'saved', true)).toBe(true);
    expect(isRowVisible('saved', 'applied', true)).toBe(false);
    expect(isRowVisible('applied', 'applied', true)).toBe(true);
    expect(isRowVisible('applied', null, true)).toBe(false);
  });

  it('shows only unseen jobs for the new filter', () => {
    expect(isRowVisible('new', null, false)).toBe(true);
    expect(isRowVisible('new', null, true)).toBe(false);
    expect(isRowVisible('new', 'saved', true)).toBe(false);
  });
});

describe('applyDecisionToListPage', () => {
  it('drops a job that becomes hidden and lowers total and returned', () => {
    const data = page(
      [acceptedRow(1, null, true), acceptedRow(2, 'saved', true), acceptedRow(3, null, true)],
      3,
    );

    const next = applyDecisionToListPage(data, undefined, new Set([2]), 'hidden');

    expect(idsOf(next.jobs)).toEqual([1, 3]);
    expect(next.total).toBe(2);
    expect(next.returned).toBe(2);
    expect(next.offset).toBe(0);
    expect(next.limit).toBe(50);
    expect(next.state).toBe('accepted');
  });

  it('keeps a hidden job on the hidden page and drops it when it leaves', () => {
    const data = page([acceptedRow(2, 'hidden', true), acceptedRow(5, 'hidden', true)], 2);

    expect(idsOf(applyDecisionToListPage(data, 'hidden', new Set([2]), 'hidden').jobs)).toEqual([
      2, 5,
    ]);

    const cleared = applyDecisionToListPage(data, 'hidden', new Set([2]), 'saved');
    expect(idsOf(cleared.jobs)).toEqual([5]);
    expect(cleared.total).toBe(1);
  });

  it('drops a job that stops matching a status filter', () => {
    const data = page([acceptedRow(1, 'saved', true), acceptedRow(2, 'saved', true)], 2);

    const next = applyDecisionToListPage(data, 'saved', new Set([1]), 'applied');

    expect(idsOf(next.jobs)).toEqual([2]);
    expect(next.total).toBe(1);
  });

  it('drops a job from the new filter because a decision write marks it seen', () => {
    const data = page([acceptedRow(1, null, false), acceptedRow(2, null, false)], 2);

    const next = applyDecisionToListPage(data, 'new', new Set([1]), 'saved');

    expect(idsOf(next.jobs)).toEqual([2]);
    expect(next.total).toBe(1);
  });

  it('patches the status and the seen flag on the rows that stay', () => {
    const data = page([acceptedRow(1, null, false), acceptedRow(2, null, true)], 2);

    const next = applyDecisionToListPage(data, undefined, new Set([1]), 'applied');

    expect(jobRow(next.jobs, 1)?.decision).toEqual({
      status: 'applied',
      seen: true,
      hasNote: false,
    });
  });

  it('leaves rows it was not asked about untouched', () => {
    const data = page([acceptedRow(1, null, true), acceptedRow(2, 'saved', true)], 2);

    const next = applyDecisionToListPage(data, undefined, new Set([1]), 'applied');

    expect(jobRow(next.jobs, 2)?.decision).toEqual({
      status: 'saved',
      seen: true,
      hasNote: false,
    });
  });

  it('does not mutate the page it was given', () => {
    const data = page([acceptedRow(1, null, true), acceptedRow(2, null, true)], 2);

    applyDecisionToListPage(data, undefined, new Set([1]), 'hidden');

    expect(idsOf(data.jobs)).toEqual([1, 2]);
    expect(data.total).toBe(2);
  });

  it('clears a status without dropping the row', () => {
    const data = page([acceptedRow(1, 'saved', true)], 1);

    const next = applyDecisionToListPage(data, undefined, new Set([1]), null);

    expect(next.jobs).toHaveLength(1);
    expect(jobRow(next.jobs, 1)?.decision).toEqual({ status: null, seen: true, hasNote: false });
  });
});

describe('applyDecisionToJob', () => {
  it('patches the status and stamps the seen and updated times', () => {
    const next = applyDecisionToJob(jobPayload(7, null), 'saved');

    expect(next.decision.status).toBe('saved');
    expect(next.decision.seenAt).not.toBeNull();
    expect(Number.isNaN(Date.parse(next.decision.seenAt ?? ''))).toBe(false);
    expect(next.decision.updatedAt).not.toBeNull();
  });

  it('keeps the note and every other field', () => {
    const payload = jobPayload(7, 'saved');
    const withNote: GetJobResponse = {
      ...payload,
      decision: { ...payload.decision, note: 'call back' },
    };

    const next = applyDecisionToJob(withNote, 'hidden');

    expect(next.decision.note).toBe('call back');
    expect(next.title).toBe('Job 7');
  });

  it('does not mutate the payload it was given', () => {
    const payload = jobPayload(7, null);

    applyDecisionToJob(payload, 'saved');

    expect(payload.decision.status).toBeNull();
    expect(payload.decision.seenAt).toBeNull();
  });
});

describe('collectPriorStatuses', () => {
  const listPages = [
    [
      ['jobs', { state: 'accepted', sort: 'newest', page: 1 }],
      page([acceptedRow(1, 'saved', true)]),
    ] as const,
    [
      ['jobs', { state: 'all', sort: 'newest', page: 1 }],
      page([acceptedRow(2, 'hidden', true)]),
    ] as const,
  ];

  it('reads a prior status from a list row', () => {
    const prior = collectPriorStatuses(listPages, [], [1, 2]);

    expect(prior.get(1)).toBe('saved');
    expect(prior.get(2)).toBe('hidden');
  });

  it('falls back to the detail payload', () => {
    const prior = collectPriorStatuses(listPages, [jobPayload(9, 'applied')], [9]);

    expect(prior.get(9)).toBe('applied');
  });

  it('prefers a list row over a detail payload', () => {
    const prior = collectPriorStatuses(listPages, [jobPayload(1, 'applied')], [1]);

    expect(prior.get(1)).toBe('saved');
  });

  it('answers no decision for an id it cannot find', () => {
    const prior = collectPriorStatuses(listPages, [undefined], [42]);

    expect(prior.has(42)).toBe(true);
    expect(prior.get(42)).toBeNull();
  });
});

describe('groupByPriorStatus', () => {
  it('makes one group per distinct prior status, in a stable order', () => {
    const prior = new Map<number, TriageStatus | null>([
      [1, 'saved'],
      [2, 'applied'],
      [3, null],
      [4, 'saved'],
      [5, 'hidden'],
    ]);

    expect(groupByPriorStatus(prior)).toEqual([
      { status: 'saved', internalIds: [1, 4] },
      { status: 'applied', internalIds: [2] },
      { status: 'hidden', internalIds: [5] },
      { status: null, internalIds: [3] },
    ]);
  });

  it('answers no groups for an empty map', () => {
    expect(groupByPriorStatus(new Map())).toEqual([]);
  });
});
