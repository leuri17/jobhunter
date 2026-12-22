import { describe, expect, it } from 'vitest';
import type { JobListRow } from '@jobhunter/core/inspection';

import { relativeAge, toJobRowViewModel } from './job-row-view-model';
import { JOB_LIST_STATES } from './jobs-search-schema';

const NOW = new Date('2026-12-20T12:00:00.000Z');
const DECISION = { status: null, seen: false, hasNote: false };

const ROWS: Record<string, JobListRow> = {
  all: {
    state: 'all',
    id: 'job_1',
    internalId: 1,
    sourceJobId: 'src-1',
    extraction: 'complete',
    filter: 'accepted',
    scoreStatus: 'complete',
    score: 85,
    displayScore: '85.0',
    decision: DECISION,
    title: 'Senior Engineer',
    company: 'Acme',
    location: 'Rotterdam',
    firstDiscoveredAt: '2026-12-17T12:00:00.000Z',
  },
  scored: {
    state: 'scored',
    id: 'job_2',
    internalId: 2,
    sourceJobId: 'src-2',
    title: 'Staff Engineer',
    company: 'Beta',
    location: 'Amsterdam',
    overallScore: 92,
    displayScore: '92.0',
    decision: DECISION,
    firstDiscoveredAt: '2026-12-18T12:00:00.000Z',
  },
  accepted: {
    state: 'accepted',
    id: 'job_3',
    internalId: 3,
    sourceJobId: 'src-3',
    title: 'Backend Engineer',
    company: 'Gamma',
    location: 'Utrecht',
    scoreStatus: 'complete',
    score: null,
    displayScore: null,
    decision: { status: 'saved', seen: true, hasNote: false },
    filteredAt: '2026-12-19T12:00:00.000Z',
  },
  rejected: {
    state: 'rejected',
    id: 'job_4',
    internalId: 4,
    sourceJobId: 'src-4',
    title: 'Junior Engineer',
    company: 'Delta',
    location: 'Eindhoven',
    scoreStatus: 'skipped',
    score: null,
    displayScore: null,
    decision: DECISION,
    rejectionReason: 'excluded_company:Globex; title_excluded_keyword:intern:intern',
    filteredAt: '2026-12-20T08:00:00.000Z',
  },
  unscored: {
    state: 'unscored',
    id: 'job_5',
    internalId: 5,
    sourceJobId: 'src-5',
    title: 'DevOps Engineer',
    company: 'Epsilon',
    location: 'Rotterdam',
    scoringStatus: 'pending',
    score: null,
    displayScore: null,
    decision: DECISION,
    firstDiscoveredAt: '2026-12-18T12:00:00.000Z',
    lastAttemptAt: null,
  },
  partial: {
    state: 'partial',
    id: 'job_6',
    internalId: 6,
    linkedinJobId: 'linkedin-6',
    availableTitle: 'Senior Engineer (partial)',
    missingFields: ['description'],
    errorCode: 'partial_extraction',
    score: null,
    displayScore: null,
    decision: DECISION,
    discoveredAt: '2026-12-19T12:00:00.000Z',
  },
  failed: {
    state: 'failed',
    errorId: 7,
    searchQuery: 'software engineer',
    locationName: 'Rotterdam',
    cardIndex: 3,
    errorCode: 'card_unavailable',
    diagnosticMessage: 'LinkedIn returned an error card',
    discoveredAt: '2026-12-20T08:00:00.000Z',
  },
  'filter-errors': {
    state: 'filter-errors',
    id: 'job_8',
    internalId: 8,
    sourceJobId: 'src-8',
    title: 'Platform Engineer',
    company: 'Zeta',
    errorCode: 'filter_error',
    score: null,
    displayScore: null,
    decision: DECISION,
    lastAttemptAt: '2026-12-20T08:00:00.000Z',
  },
  'scoring-errors': {
    state: 'scoring-errors',
    id: 'job_9',
    internalId: 9,
    sourceJobId: 'src-9',
    title: 'Data Engineer',
    company: 'Eta',
    errorCode: 'ai_provider_request_failed',
    attempts: 2,
    score: null,
    displayScore: null,
    decision: DECISION,
    lastAttemptAt: '2026-12-20T08:00:00.000Z',
  },
};

describe('toJobRowViewModel', () => {
  it('maps every row state — nothing is dropped', () => {
    // The vocabulary drives the loop: a new row state fails this test until it
    // has a fixture.
    for (const state of JOB_LIST_STATES) {
      const fixture = ROWS[state];
      expect(fixture, `no fixture for the ${state} state`).toBeDefined();
      const view = toJobRowViewModel(fixture!, NOW);
      expect(view.id.length).toBeGreaterThan(0);
      expect(view.title.length).toBeGreaterThan(0);
    }
  });

  it('maps a job row with its verdict and age', () => {
    const view = toJobRowViewModel(ROWS['all']!, NOW);
    expect(view.kind).toBe('job');
    if (view.kind !== 'job') return;
    expect(view.verdict).toBe('accepted');
    expect(view.score?.value).toBe(85);
    expect(view.score?.display).toBe('85.0');
    expect(view.age).toBe('3 days ago');
    expect(view.company).toBe('Acme');
  });

  it('keeps a missing score missing — never a placeholder', () => {
    const view = toJobRowViewModel(ROWS['accepted']!, NOW);
    expect(view.kind).toBe('job');
    if (view.kind !== 'job') return;
    expect(view.score).toBeNull();
    expect(view.decision.status).toBe('saved');
  });

  it('humanizes the rejection reasons of a rejected job', () => {
    const view = toJobRowViewModel(ROWS['rejected']!, NOW);
    expect(view.kind).toBe('job');
    if (view.kind !== 'job') return;
    expect(view.verdict).toBe('rejected');
    expect(view.rejectionReasons).toEqual([
      'Excluded company: Globex',
      "Title contains excluded keyword 'intern'",
    ]);
  });

  it('maps a problem row with its diagnostics', () => {
    const view = toJobRowViewModel(ROWS['partial']!, NOW);
    expect(view.kind).toBe('problem');
    if (view.kind !== 'problem') return;
    expect(view.detail).toContain('description');
    expect(view.errorCode).toBe('partial_extraction');
  });

  it('maps the discovery-error row to a problem row', () => {
    const view = toJobRowViewModel(ROWS['failed']!, NOW);
    expect(view.kind).toBe('problem');
    if (view.kind !== 'problem') return;
    expect(view.id).toBe('discovery_error_7');
    expect(view.detail).toBe('LinkedIn returned an error card');
  });

  it('names an untitled job instead of rendering an empty title', () => {
    const untitled: JobListRow = {
      state: 'accepted',
      id: 'job_3',
      internalId: 3,
      sourceJobId: 'src-3',
      title: '',
      company: 'Gamma',
      location: 'Utrecht',
      scoreStatus: 'complete',
      score: null,
      displayScore: null,
      decision: DECISION,
      filteredAt: '2026-12-19T12:00:00.000Z',
    };
    expect(toJobRowViewModel(untitled, NOW).title).toBe('Untitled job');
  });
});

describe('relativeAge', () => {
  it('reports days, hours and nothing for an unusable timestamp', () => {
    expect(relativeAge('2026-12-17T12:00:00.000Z', NOW)).toBe('3 days ago');
    expect(relativeAge('2026-12-20T09:00:00.000Z', NOW)).toBe('3 hours ago');
    expect(relativeAge('not a date', NOW)).toBe('');
  });
});
