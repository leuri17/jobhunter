/**
 * Builders for the job payloads the triage tests share. Test-only: no
 * production module imports this file.
 */
import type { JobListRow } from '@jobhunter/core/inspection';
import type { GetJobResponse, ListJobsResponse, TriageStatus } from '@/lib/types';

export const FIXTURE_TS = '2026-12-20T09:00:00.000Z';

export type JobShapedRow = Exclude<JobListRow, { state: 'failed' }>;
export type AcceptedRow = Extract<JobListRow, { state: 'accepted' }>;

export function acceptedRow(
  internalId: number,
  status: TriageStatus | null,
  seen: boolean,
): AcceptedRow {
  return {
    state: 'accepted',
    id: `job_${internalId}`,
    internalId,
    sourceJobId: `li_${internalId}`,
    title: `Job ${internalId}`,
    company: 'Acme',
    location: 'Remote',
    scoreStatus: '—',
    filteredAt: FIXTURE_TS,
    firstDiscoveredAt: FIXTURE_TS,
    decision: { status, seen, hasNote: false },
    score: null,
    displayScore: null,
    extraction: 'complete',
  };
}

export function listPage(
  rows: readonly JobListRow[],
  options: { readonly total?: number; readonly offset?: number } = {},
): ListJobsResponse {
  return {
    schemaVersion: 1,
    state: 'accepted',
    limit: 50,
    offset: options.offset ?? 0,
    total: options.total ?? rows.length,
    returned: rows.length,
    jobs: rows,
  };
}

export function jobPayload(internalId: number, status: TriageStatus | null): GetJobResponse {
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
      firstDiscoveredAt: FIXTURE_TS,
      lastRediscoveryAt: FIXTURE_TS,
      lastExtractionAttemptAt: null,
      createdAt: FIXTURE_TS,
      updatedAt: FIXTURE_TS,
    },
  };
}

export function idsOf(rows: readonly JobListRow[]): readonly number[] {
  return rows.flatMap((row) => (row.state === 'failed' ? [] : [row.internalId]));
}

export function jobRow(rows: readonly JobListRow[], internalId: number): JobShapedRow | undefined {
  return rows.find(
    (row): row is JobShapedRow => row.state !== 'failed' && row.internalId === internalId,
  );
}
