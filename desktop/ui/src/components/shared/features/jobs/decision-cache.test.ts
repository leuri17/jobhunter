import { describe, expect, it } from 'vitest';
import type { JobListRow } from '@jobhunter/core/inspection';
import type { GetJobResponse, ListJobsResponse, TriageStatus } from '@/lib/types';
import {
  applyDecisionToJob,
  applyDecisionToListPage,
  collectPriorStatuses,
  groupByPriorStatus,
  isRowVisible,
} from './decision-cache';

const TS = '2026-12-20T09:00:00.000Z';

type JobShapedRow = Exclude<JobListRow, { state: 'failed' }>;

function jobRow(rows: readonly JobListRow[], internalId: number): JobShapedRow | undefined {
  return rows.find(
    (row): row is JobShapedRow => row.state !== 'failed' && row.internalId === internalId,
  );
}

function idsOf(rows: readonly JobListRow[]): readonly number[] {
  return rows.flatMap((row) => (row.state === 'failed' ? [] : [row.internalId]));
}

function row(
  internalId: number,
  status: TriageStatus | null,
  seen: boolean,
): Extract<JobListRow, { state: 'accepted' }> {
  return {
    state: 'accepted',
    id: `job_${internalId}`,
    internalId,
    sourceJobId: `li_${internalId}`,
    title: `Job ${internalId}`,
    company: 'Acme',
    location: 'Remote',
    scoreStatus: '—',
    filteredAt: TS,
    firstDiscoveredAt: TS,
    decision: { status, seen, hasNote: false },
    score: null,
    displayScore: null,
    extraction: 'complete',
  };
}

function page(
  rows: readonly Extract<JobListRow, { state: 'accepted' }>[],
  total = rows.length,
): ListJobsResponse {
  return {
    schemaVersion: 1,
    state: 'accepted',
    limit: 50,
    offset: 0,
    total,
    returned: rows.length,
    jobs: rows,
  };
}

function jobPayload(internalId: number, status: TriageStatus | null): GetJobResponse {
  return {
    schemaVersion: 1,
    id: `job_${internalId}`,
    internalId,
    sourceJobId: `li_${internalId}`,
    linkedinUrl: `https://www.linkedin.com/jobs/view/li_${internalId}`,
    title: `Job ${internalId}`,
    company: 'Acme',
    location: 'Remote',
    description: null,
    extractionStatus: 'complete',
    successfulMethod: null,
    discoveryHistory: [],
    currentFilter: {
      outcome: null,
      fingerprint: null,
      rejectionReasons: [],
      filteredAt: null,
      hasHistory: false,
      configVersionId: null,
      rules: [],
    },
    currentScore: {
      overallScore: null,
      displayScore: null,
      categoryScores: [],
      explanation: null,
      matches: [],
      gaps: [],
      concerns: [],
      inferredSeniority: null,
      recommendationSummary: null,
      timestamp: null,
      hasHistory: false,
      success: false,
      errorCode: null,
      model: null,
      reasoningEffort: null,
      promptVersion: null,
      rubricVersion: null,
    },
    decision: { status, note: null, seenAt: null, updatedAt: null },
    timestamps: {
      firstDiscoveredAt: TS,
      lastRediscoveryAt: TS,
      lastExtractionAttemptAt: null,
      createdAt: TS,
      updatedAt: TS,
    },
  };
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
    const data = page([row(1, null, true), row(2, 'saved', true), row(3, null, true)], 3);

    const next = applyDecisionToListPage(data, undefined, new Set([2]), 'hidden');

    expect(idsOf(next.jobs)).toEqual([1, 3]);
    expect(next.total).toBe(2);
    expect(next.returned).toBe(2);
    expect(next.offset).toBe(0);
    expect(next.limit).toBe(50);
    expect(next.state).toBe('accepted');
  });

  it('keeps a hidden job on the hidden page and drops it when it leaves', () => {
    const data = page([row(2, 'hidden', true), row(5, 'hidden', true)], 2);

    expect(idsOf(applyDecisionToListPage(data, 'hidden', new Set([2]), 'hidden').jobs)).toEqual([
      2, 5,
    ]);

    const cleared = applyDecisionToListPage(data, 'hidden', new Set([2]), 'saved');
    expect(idsOf(cleared.jobs)).toEqual([5]);
    expect(cleared.total).toBe(1);
  });

  it('drops a job that stops matching a status filter', () => {
    const data = page([row(1, 'saved', true), row(2, 'saved', true)], 2);

    const next = applyDecisionToListPage(data, 'saved', new Set([1]), 'applied');

    expect(idsOf(next.jobs)).toEqual([2]);
    expect(next.total).toBe(1);
  });

  it('drops a job from the new filter because a decision write marks it seen', () => {
    const data = page([row(1, null, false), row(2, null, false)], 2);

    const next = applyDecisionToListPage(data, 'new', new Set([1]), 'saved');

    expect(idsOf(next.jobs)).toEqual([2]);
    expect(next.total).toBe(1);
  });

  it('patches the status and the seen flag on the rows that stay', () => {
    const data = page([row(1, null, false), row(2, null, true)], 2);

    const next = applyDecisionToListPage(data, undefined, new Set([1]), 'applied');

    expect(jobRow(next.jobs, 1)?.decision).toEqual({
      status: 'applied',
      seen: true,
      hasNote: false,
    });
  });

  it('leaves rows it was not asked about untouched', () => {
    const data = page([row(1, null, true), row(2, 'saved', true)], 2);

    const next = applyDecisionToListPage(data, undefined, new Set([1]), 'applied');

    expect(jobRow(next.jobs, 2)?.decision).toEqual({
      status: 'saved',
      seen: true,
      hasNote: false,
    });
  });

  it('does not mutate the page it was given', () => {
    const data = page([row(1, null, true), row(2, null, true)], 2);

    applyDecisionToListPage(data, undefined, new Set([1]), 'hidden');

    expect(idsOf(data.jobs)).toEqual([1, 2]);
    expect(data.total).toBe(2);
  });

  it('clears a status without dropping the row', () => {
    const data = page([row(1, 'saved', true)], 1);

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
      page([row(1, 'saved', true)]),
    ] as const,
    [['jobs', { state: 'all', sort: 'newest', page: 1 }], page([row(2, 'hidden', true)])] as const,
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
