import { describe, expect, it } from 'vitest';
import { JOB_LIST_STATES, type JobListRow, type JobListState } from '@jobhunter/core/inspection';
import { rowTitle, toJobRowViewModel } from './job-row-view-model';

const NOW = Date.parse('2026-12-22T12:00:00.000Z');
const DISCOVERED = '2026-12-19T12:00:00.000Z';
const ATTEMPTED = '2026-12-21T12:00:00.000Z';
const NO_DECISION = { status: null, seen: false, hasNote: false } as const;
const SAVED = { status: 'saved', seen: true, hasNote: true } as const;

type JobShapedState = Exclude<JobListState, 'failed'>;
type JobShapedRow = Exclude<JobListRow, { state: 'failed' }>;

const JOB_ROWS: Record<JobShapedState, JobShapedRow> = {
  all: {
    state: 'all',
    id: 'job_1',
    internalId: 1,
    sourceJobId: 'src-1',
    extraction: 'complete',
    filter: 'rejected',
    rejectionReasons: ['excluded_company:Acme'],
    scoreStatus: 'complete',
    score: 85,
    displayScore: '85.0',
    decision: SAVED,
    title: 'Senior Engineer',
    company: 'Acme',
    location: 'Rotterdam',
    firstDiscoveredAt: DISCOVERED,
  },
  scored: {
    state: 'scored',
    id: 'job_2',
    internalId: 2,
    sourceJobId: 'src-2',
    title: 'Staff Engineer',
    company: 'Globex',
    location: 'Amsterdam',
    overallScore: 92,
    score: 92,
    displayScore: '92.0',
    decision: NO_DECISION,
    extraction: 'complete',
    firstDiscoveredAt: DISCOVERED,
  },
  accepted: {
    state: 'accepted',
    id: 'job_3',
    internalId: 3,
    sourceJobId: 'src-3',
    title: 'Backend Engineer',
    company: 'Initech',
    location: 'Berlin',
    scoreStatus: 'complete',
    filteredAt: DISCOVERED,
    firstDiscoveredAt: DISCOVERED,
    score: 85,
    displayScore: '85.0',
    decision: NO_DECISION,
    extraction: 'complete',
  },
  rejected: {
    state: 'rejected',
    id: 'job_4',
    internalId: 4,
    sourceJobId: 'src-4',
    title: 'Junior Engineer',
    company: 'Acme',
    location: 'Berlin',
    scoreStatus: 'skipped',
    rejectionReason: 'excluded_company:Acme; title_excluded_keyword:junior:junior',
    rejectionReasons: ['excluded_company:Acme', 'title_excluded_keyword:junior:junior'],
    filteredAt: DISCOVERED,
    firstDiscoveredAt: DISCOVERED,
    score: null,
    displayScore: null,
    decision: NO_DECISION,
    extraction: 'complete',
  },
  unscored: {
    state: 'unscored',
    id: 'job_5',
    internalId: 5,
    sourceJobId: 'src-5',
    title: 'DevOps Engineer',
    company: 'Umbrella',
    location: 'Madrid',
    scoringStatus: 'pending',
    lastAttemptAt: null,
    firstDiscoveredAt: DISCOVERED,
    score: null,
    displayScore: null,
    decision: NO_DECISION,
    extraction: 'complete',
  },
  partial: {
    state: 'partial',
    id: 'job_6',
    internalId: 6,
    linkedinJobId: 'src-partial',
    availableTitle: 'Partial Engineer',
    missingFields: ['description', 'company'],
    errorCode: 'partial_extraction',
    discoveredAt: DISCOVERED,
    score: null,
    displayScore: null,
    decision: NO_DECISION,
    extraction: 'partial',
  },
  'filter-errors': {
    state: 'filter-errors',
    id: 'job_7',
    internalId: 7,
    sourceJobId: 'src-7',
    title: 'Platform Engineer',
    company: 'Hooli',
    errorCode: 'filter_error',
    lastAttemptAt: ATTEMPTED,
    firstDiscoveredAt: DISCOVERED,
    score: null,
    displayScore: null,
    decision: NO_DECISION,
    extraction: 'complete',
  },
  'scoring-errors': {
    state: 'scoring-errors',
    id: 'job_8',
    internalId: 8,
    sourceJobId: 'src-8',
    title: 'Data Engineer',
    company: 'Soylent',
    errorCode: 'ai_provider_request_failed',
    attempts: 2,
    lastAttemptAt: ATTEMPTED,
    firstDiscoveredAt: DISCOVERED,
    score: null,
    displayScore: null,
    decision: NO_DECISION,
    extraction: 'complete',
  },
};

const FAILED_ROW: Extract<JobListRow, { state: 'failed' }> = {
  state: 'failed',
  errorId: 9,
  searchQuery: 'software engineer',
  locationName: 'Rotterdam',
  cardIndex: 3,
  errorCode: 'card_unavailable',
  diagnosticMessage: 'LinkedIn returned an error card',
  discoveredAt: DISCOVERED,
};

const ROWS: Record<JobListState, JobListRow> = { ...JOB_ROWS, failed: FAILED_ROW };

describe('toJobRowViewModel', () => {
  it('renders every job list state or documents its exclusion', () => {
    const kinds: Record<string, string> = {};
    for (const state of JOB_LIST_STATES) {
      kinds[state] = toJobRowViewModel(ROWS[state], NOW).kind;
    }
    expect(kinds).toEqual({
      all: 'job',
      scored: 'job',
      accepted: 'job',
      rejected: 'job',
      unscored: 'job',
      partial: 'problem',
      failed: 'excluded',
      'filter-errors': 'problem',
      'scoring-errors': 'problem',
    });
  });

  it('explains why discovery errors are excluded', () => {
    expect(toJobRowViewModel(FAILED_ROW, NOW)).toEqual({
      kind: 'excluded',
      state: 'failed',
      reason: expect.stringContaining('run'),
    });
  });

  it('gives every job-shaped row an age, a decision and an extraction status', () => {
    for (const state of Object.keys(JOB_ROWS) as JobShapedState[]) {
      const model = toJobRowViewModel(JOB_ROWS[state], NOW);
      if (model.kind === 'excluded') throw new Error(`${state} must render`);
      expect(model.age).toBe('3 days ago');
      expect(model.decision).toEqual(JOB_ROWS[state].decision);
      expect(model.extraction).toBe(JOB_ROWS[state].extraction);
    }
  });

  it('keeps a missing score null instead of a placeholder', () => {
    expect(toJobRowViewModel(JOB_ROWS.unscored, NOW)).toMatchObject({
      kind: 'job',
      score: null,
      displayScore: null,
    });
  });

  it('carries the score and its display form when one exists', () => {
    expect(toJobRowViewModel(JOB_ROWS.accepted, NOW)).toMatchObject({
      kind: 'job',
      score: 85,
      displayScore: '85.0',
    });
  });

  it('carries the verdict and the rejection reasons of a rejected row', () => {
    expect(toJobRowViewModel(JOB_ROWS.rejected, NOW)).toMatchObject({
      kind: 'job',
      verdict: 'rejected',
      rejectionReasons: ['excluded_company:Acme', 'title_excluded_keyword:junior:junior'],
    });
    expect(toJobRowViewModel(JOB_ROWS.all, NOW)).toMatchObject({
      kind: 'job',
      verdict: 'rejected',
      rejectionReasons: ['excluded_company:Acme'],
    });
    expect(toJobRowViewModel(JOB_ROWS.accepted, NOW)).toMatchObject({
      kind: 'job',
      verdict: 'accepted',
      rejectionReasons: [],
    });
  });

  it('maps a problem row to its diagnostics', () => {
    expect(toJobRowViewModel(JOB_ROWS.partial, NOW)).toMatchObject({
      kind: 'problem',
      title: 'Partial Engineer',
      diagnostics: [
        { label: 'LinkedIn id', value: 'src-partial' },
        { label: 'Missing', value: 'description, company' },
        { label: 'Error', value: 'partial_extraction' },
      ],
    });
    expect(toJobRowViewModel(JOB_ROWS['filter-errors'], NOW)).toMatchObject({
      kind: 'problem',
      diagnostics: [
        { label: 'Error', value: 'filter_error' },
        { label: 'Last attempt', value: 'yesterday' },
      ],
    });
    expect(toJobRowViewModel(JOB_ROWS['scoring-errors'], NOW)).toMatchObject({
      kind: 'problem',
      diagnostics: [
        { label: 'Error', value: 'ai_provider_request_failed' },
        { label: 'Attempts', value: '2' },
        { label: 'Last attempt', value: 'yesterday' },
      ],
    });
  });

  it('names a partial row whose stored title is the placeholder', () => {
    const partial = JOB_ROWS.partial as Extract<JobListRow, { state: 'partial' }>;
    const model = toJobRowViewModel({ ...partial, availableTitle: '—' }, NOW);
    expect(rowTitle(model)).toBe('Untitled job');
  });

  it('keeps the company and location of a job row, and omits nothing for a missing one', () => {
    expect(toJobRowViewModel(JOB_ROWS.accepted, NOW)).toMatchObject({
      kind: 'job',
      title: 'Backend Engineer',
      company: 'Initech',
      location: 'Berlin',
      firstDiscoveredAt: DISCOVERED,
    });
  });
});
