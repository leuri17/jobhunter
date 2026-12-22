import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../../src/persistence/migrations.js';
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from '../../../src/persistence/connection.js';
import { FilterConfigurationRepository } from '../../../src/persistence/repositories/filter-configurations.js';
import { FilterResultRepository } from '../../../src/persistence/repositories/filter-results.js';
import { JobDecisionRepository } from '../../../src/persistence/repositories/job-decisions.js';
import { JobRepository } from '../../../src/persistence/repositories/jobs.js';
import { PipelineRunRepository } from '../../../src/persistence/repositories/pipeline-runs.js';
import { ScoreResultRepository } from '../../../src/persistence/repositories/score-results.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');

function ctxFrom(c: DatabaseConnection) {
  return { db: c.db };
}

function ts(day: number): string {
  return `2026-08-0${day}T10:00:00.000Z`;
}

/**
 * `listPage` fixture. Eight jobs, each with a distinct `firstDiscoveryTimestamp`,
 * spread over the job-shaped states, the triage statuses and two runs:
 *
 * | key | title            | company    | location    | day | filter   | score        | decision        |
 * |-----|------------------|------------|-------------|-----|----------|--------------|-----------------|
 * | j1  | Alpha Engineer   | Acme       | Rotterdam   | 1   | accepted | 85           | note + seen     |
 * | j2  | Beta Engineer    | Globex     | Amsterdam   | 2   | accepted | 95           | hidden + seen   |
 * | j3  | Gamma Engineer   | acme corp  | Berlin      | 3   | rejected | —            | saved + seen    |
 * | j4  | Delta Engineer   | Initech    | Remote      | 4   | accepted | —            | applied + seen  |
 * | j5  | Epsilon Engineer | Umbrella   | Madrid      | 5   | error    | —            | —               |
 * | j6  | Zeta Engineer    | Hooli      | NYC         | 6   | accepted | failed       | —               |
 * | j7  | Eta Engineer     | Soylent    | Boston      | 7   | —        | —            | —  (partial)    |
 * | j8  | Theta Engineer   | Acme       | 100% Remote | 8   | accepted | 70           | —  (run 2)      |
 */
describe('JobRepository.listPage', () => {
  let directory: string;
  let connection: DatabaseConnection;
  let jobRepo: JobRepository;
  let filterRepo: FilterResultRepository;
  let scoreRepo: ScoreResultRepository;
  let decisionRepo: JobDecisionRepository;
  let runId: number;
  let otherRunId: number;
  let searchId: number;
  let otherSearchId: number;
  let filterConfigVersionId: number;
  const jobIdByKey: Record<string, number> = {};

  async function seedJob(
    key: string,
    options: {
      readonly title: string;
      readonly company: string;
      readonly location: string;
      readonly day: number;
      readonly extractionStatus?: 'complete' | 'partial';
      readonly run?: 'first' | 'second';
    },
  ): Promise<number> {
    const timestamp = ts(options.day);
    const result = await jobRepo.recordNewJob({
      job: {
        sourceJobId: key,
        extractionStatus: options.extractionStatus ?? 'complete',
        firstDiscoveryTimestamp: timestamp,
        lastRediscoveryTimestamp: timestamp,
        title: options.title,
        company: options.company,
        location: options.location,
        description: 'desc',
        successfulMethod: options.extractionStatus === 'partial' ? null : 'search_detail_panel',
        createdTimestamp: timestamp,
        updatedTimestamp: timestamp,
      },
      discoveryEvent: {
        jobId: 0,
        pipelineRunId: options.run === 'second' ? otherRunId : runId,
        searchExecutionId: options.run === 'second' ? otherSearchId : searchId,
        timestamp,
        isNew: true,
        currentExtractionState: options.extractionStatus ?? 'complete',
        extractionAttempted: true,
        skipReason: null,
      },
    });
    jobIdByKey[key] = result.jobId;
    return result.jobId;
  }

  async function seedFilter(
    key: string,
    outcome: 'accepted' | 'rejected' | 'error',
    rejectionReasons?: readonly string[],
  ): Promise<number> {
    return filterRepo.activateResult({
      jobId: jobIdByKey[key]!,
      pipelineRunId: runId,
      filterConfigVersionId,
      filterConfigHash: 'filter-hash',
      filterImplementationVersion: 'filter-impl-1',
      fingerprint: `fp-${key}`,
      timestamp: ts(9),
      overallOutcome: outcome,
      rulesEvaluated: ['rule-1'],
      rulesPassed: outcome === 'accepted' ? ['rule-1'] : [],
      rulesFailed: outcome === 'accepted' ? [] : ['rule-1'],
      ...(rejectionReasons !== undefined ? { rejectionReasons } : {}),
    });
  }

  async function seedScore(
    key: string,
    overallScore: number,
    success = true,
    errorCode?: string,
  ): Promise<void> {
    await scoreRepo.activateResult({
      jobId: jobIdByKey[key]!,
      pipelineRunId: runId,
      fingerprint: `score-fp-${key}`,
      timestamp: ts(9),
      promptVersion: 'prompt-v1',
      rubricVersion: 'rubric-v1',
      model: 'gpt-5.6-sol',
      reasoningEffort: 'medium',
      scorerImplementationVersion: 'scorer-impl-1',
      categoryScores: [],
      overallScore,
      success,
      ...(errorCode !== undefined ? { errorCode } : {}),
    });
  }

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'jobhunter-jobs-list-page-'));
    connection = createDatabaseConnection(join(directory, 'jobhunter.sqlite'));
    runMigrations(connection, { migrationsFolder: join(REPO_ROOT, 'drizzle') });
    const ctx = ctxFrom(connection);
    jobRepo = new JobRepository(ctx);
    filterRepo = new FilterResultRepository(ctx);
    scoreRepo = new ScoreResultRepository(ctx);
    decisionRepo = new JobDecisionRepository(ctx);
    const runRepo = new PipelineRunRepository(ctx);
    filterConfigVersionId = await new FilterConfigurationRepository(ctx).insert({
      schemaVersion: 1,
      contentHash: 'filter-hash',
      configJson: { excludedCompanies: [] },
      createdAt: ts(1),
      active: true,
    });

    const first = await runRepo.createRunWithSearches(
      {
        startTimestamp: ts(1),
        configSnapshotJson: {},
        configSchemaVersion: 1,
        configHash: 'h',
        applicationVersion: '0.1.0',
      },
      [
        {
          pipelineRunId: 0,
          searchQuery: 'engineer',
          locationName: 'Rotterdam',
          geoId: '1',
          generatedUrl: 'https://www.linkedin.com/jobs/search/?q=engineer',
          startTimestamp: ts(1),
        },
      ],
    );
    runId = first.runId;
    searchId = first.searchIds[0]!;
    const second = await runRepo.createRunWithSearches(
      {
        startTimestamp: ts(2),
        configSnapshotJson: {},
        configSchemaVersion: 1,
        configHash: 'h2',
        applicationVersion: '0.1.0',
      },
      [
        {
          pipelineRunId: 0,
          searchQuery: 'engineer',
          locationName: 'Lisbon',
          geoId: '2',
          generatedUrl: 'https://www.linkedin.com/jobs/search/?q=engineer&geoId=2',
          startTimestamp: ts(2),
        },
      ],
    );
    otherRunId = second.runId;
    otherSearchId = second.searchIds[0]!;

    await seedJob('j1', {
      title: 'Alpha Engineer',
      company: 'Acme',
      location: 'Rotterdam',
      day: 1,
    });
    await seedJob('j2', {
      title: 'Beta Engineer',
      company: 'Globex',
      location: 'Amsterdam',
      day: 2,
    });
    await seedJob('j3', {
      title: 'Gamma Engineer',
      company: 'acme corp',
      location: 'Berlin',
      day: 3,
    });
    await seedJob('j4', {
      title: 'Delta Engineer',
      company: 'Initech',
      location: 'Remote',
      day: 4,
    });
    await seedJob('j5', {
      title: 'Epsilon Engineer',
      company: 'Umbrella',
      location: 'Madrid',
      day: 5,
    });
    await seedJob('j6', {
      title: 'Zeta Engineer',
      company: 'Hooli',
      location: 'NYC',
      day: 6,
    });
    await seedJob('j7', {
      title: 'Eta Engineer',
      company: 'Soylent',
      location: 'Boston',
      day: 7,
      extractionStatus: 'partial',
    });
    await seedJob('j8', {
      title: 'Theta Engineer',
      company: 'Acme',
      location: '100% Remote',
      day: 8,
      run: 'second',
    });

    await seedFilter('j1', 'accepted');
    await seedFilter('j2', 'accepted');
    await seedFilter('j3', 'rejected', ['excluded_company:acme corp']);
    await seedFilter('j4', 'accepted');
    await seedFilter('j5', 'error');
    await seedFilter('j6', 'accepted');
    await seedFilter('j8', 'accepted');

    await seedScore('j1', 85);
    await seedScore('j2', 95);
    await seedScore('j6', 0, false, 'ai_provider_request_failed');
    await seedScore('j8', 70);

    await decisionRepo.upsert(
      jobIdByKey['j1']!,
      { status: null, note: 'call back', seenAt: ts(9) },
      ts(9),
    );
    await decisionRepo.upsert(jobIdByKey['j2']!, { status: 'hidden', seenAt: ts(9) }, ts(9));
    await decisionRepo.upsert(jobIdByKey['j3']!, { status: 'saved', seenAt: ts(9) }, ts(9));
    await decisionRepo.upsert(jobIdByKey['j4']!, { status: 'applied', seenAt: ts(9) }, ts(9));
  });

  afterEach(() => {
    connection.close();
    rmSync(directory, { recursive: true, force: true });
  });

  function ids(rows: readonly { readonly sourceJobId: string }[]): string[] {
    return rows.map((row) => row.sourceJobId);
  }

  it('pages the all state newest first without overlap or gaps', async () => {
    const first = await jobRepo.listPage({ state: 'all', limit: 2, offset: 0, sort: 'newest' });
    const second = await jobRepo.listPage({ state: 'all', limit: 2, offset: 2, sort: 'newest' });
    const third = await jobRepo.listPage({ state: 'all', limit: 2, offset: 4, sort: 'newest' });
    const fourth = await jobRepo.listPage({ state: 'all', limit: 2, offset: 6, sort: 'newest' });

    // Seven jobs minus the hidden one.
    expect(first.total).toBe(7);
    expect(second.total).toBe(7);
    expect(ids(first.rows)).toEqual(['j8', 'j7']);
    expect(ids(second.rows)).toEqual(['j6', 'j5']);
    expect(ids(third.rows)).toEqual(['j4', 'j3']);
    expect(ids(fourth.rows)).toEqual(['j1']);
    expect(new Set([...first.rows, ...second.rows, ...third.rows, ...fourth.rows]).size).toBe(7);
  });

  it('orders by the requested sort with the job id as the tie-break', async () => {
    const oldest = await jobRepo.listPage({ state: 'all', limit: 50, offset: 0, sort: 'oldest' });
    const byCompany = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'company',
    });
    const byScore = await jobRepo.listPage({ state: 'all', limit: 50, offset: 0, sort: 'score' });

    expect(ids(oldest.rows)).toEqual(['j1', 'j3', 'j4', 'j5', 'j6', 'j7', 'j8']);
    // Lower-cased company: 'acme' (j1, j8) before 'acme corp' (j3); the two
    // 'acme' rows fall back to the job id.
    expect(ids(byCompany.rows)).toEqual(['j1', 'j8', 'j3', 'j6', 'j4', 'j7', 'j5']);
    // Scored rows first (85, then 70), unscored rows last in id order.
    expect(ids(byScore.rows)).toEqual(['j1', 'j8', 'j3', 'j4', 'j5', 'j6', 'j7']);
  });

  it('matches the query against title, company and location', async () => {
    const byCompany = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      query: 'acme',
    });
    const byLocation = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      query: 'rotterdam',
    });
    const byTitle = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      query: 'ALPHA',
    });

    expect(ids(byCompany.rows)).toEqual(['j8', 'j3', 'j1']);
    expect(ids(byLocation.rows)).toEqual(['j1']);
    expect(ids(byTitle.rows)).toEqual(['j1']);
  });

  it('treats LIKE wildcards in the query literally', async () => {
    const percent = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      query: '%',
    });
    const underscore = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      query: '_',
    });

    // Only the row whose location literally contains '%' matches; an unescaped
    // '%' would match every row.
    expect(ids(percent.rows)).toEqual(['j8']);
    expect(underscore.rows).toEqual([]);
  });

  it('scopes to the jobs discovered in one run', async () => {
    const firstRun = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      runId,
    });
    const secondRun = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      runId: otherRunId,
    });

    expect(ids(firstRun.rows)).toEqual(['j7', 'j6', 'j5', 'j4', 'j3', 'j1']);
    expect(firstRun.total).toBe(6);
    expect(ids(secondRun.rows)).toEqual(['j8']);
    expect(secondRun.total).toBe(1);
  });

  it('excludes hidden jobs by default and filters by triage status', async () => {
    const hidden = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      triage: 'hidden',
    });
    const saved = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      triage: 'saved',
    });
    const applied = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      triage: 'applied',
    });
    const unseen = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      triage: 'new',
    });

    expect(ids(hidden.rows)).toEqual(['j2']);
    expect(ids(saved.rows)).toEqual(['j3']);
    expect(ids(applied.rows)).toEqual(['j4']);
    expect(ids(unseen.rows)).toEqual(['j8', 'j7', 'j6', 'j5']);
  });

  it('keeps the per-state semantics', async () => {
    const states = [
      'accepted',
      'rejected',
      'unscored',
      'scored',
      'partial',
      'filter-errors',
      'scoring-errors',
    ] as const;
    const byState = new Map<string, string[]>();
    for (const state of states) {
      const page = await jobRepo.listPage({ state, limit: 50, offset: 0, sort: 'newest' });
      byState.set(state, ids(page.rows));
      expect(page.total).toBe(page.rows.length);
    }

    expect(byState.get('accepted')).toEqual(['j8', 'j6', 'j4', 'j1']);
    expect(byState.get('rejected')).toEqual(['j3']);
    expect(byState.get('unscored')).toEqual(['j6', 'j4']);
    expect(byState.get('scored')).toEqual(['j8', 'j1']);
    expect(byState.get('partial')).toEqual(['j7']);
    expect(byState.get('filter-errors')).toEqual(['j5']);
    expect(byState.get('scoring-errors')).toEqual(['j6']);
  });

  it('applies minScore to the scored state only', async () => {
    const scored = await jobRepo.listPage({
      state: 'scored',
      limit: 50,
      offset: 0,
      sort: 'newest',
      minScore: 80,
    });
    const all = await jobRepo.listPage({
      state: 'all',
      limit: 50,
      offset: 0,
      sort: 'newest',
      minScore: 80,
    });
    const accepted = await jobRepo.listPage({
      state: 'accepted',
      limit: 50,
      offset: 0,
      sort: 'newest',
      minScore: 80,
    });

    expect(ids(scored.rows)).toEqual(['j1']);
    expect(scored.total).toBe(1);
    expect(all.total).toBe(7);
    expect(accepted.total).toBe(4);
  });

  it('decorates every page row with its score and decision', async () => {
    const page = await jobRepo.listPage({ state: 'all', limit: 50, offset: 0, sort: 'newest' });
    const byKey = new Map(page.rows.map((row) => [row.sourceJobId, row]));

    expect(byKey.get('j1')).toMatchObject({
      score: 85,
      decisionStatus: null,
      decisionSeen: true,
      decisionHasNote: true,
    });
    expect(byKey.get('j5')).toMatchObject({
      score: null,
      decisionStatus: null,
      decisionSeen: false,
      decisionHasNote: false,
    });
    expect(byKey.get('j3')).toMatchObject({ score: null, decisionStatus: 'saved' });
    expect(byKey.get('j6')).toMatchObject({ score: null });
  });
});
