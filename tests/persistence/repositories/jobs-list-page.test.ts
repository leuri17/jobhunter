import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../../src/persistence/migrations.js';
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from '../../../src/persistence/connection.js';
import {
  discoveryEvents,
  filterConfigurationVersions,
  filterResults,
  jobDecisions,
  jobs,
  pipelineRuns,
  scoreResults,
  searchExecutions,
} from '../../../src/persistence/schema.js';
import { JobRepository } from '../../../src/persistence/repositories/jobs.js';
import type { JobListPageFilter } from '../../../src/persistence/repositories/jobs.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');
const TS = '2026-08-01T09:00:00.000Z';

function ctxFrom(c: DatabaseConnection) {
  return { db: c.db };
}

interface SeedJob {
  readonly sourceJobId: string;
  readonly title: string;
  readonly company: string;
  readonly location: string;
  readonly discoveredAt: string;
  readonly extractionStatus?: 'complete' | 'partial';
  readonly filterOutcome?: 'accepted' | 'rejected' | 'error';
  readonly score?: number;
  readonly scoreFailed?: boolean;
  readonly decisionStatus?: 'saved' | 'applied' | 'hidden';
  readonly seenAt?: string;
}

describe('JobRepository.listPage', () => {
  let directory: string;
  let connection: DatabaseConnection;
  let repo: JobRepository;
  let filterConfigVersionId: number;
  let jobIds: Record<string, number>;

  function insertJob(seed: SeedJob): number {
    const rows = connection.db
      .insert(jobs)
      .values({
        sourceJobId: seed.sourceJobId,
        extractionStatus: seed.extractionStatus ?? 'complete',
        firstDiscoveryTimestamp: seed.discoveredAt,
        lastRediscoveryTimestamp: seed.discoveredAt,
        title: seed.title,
        company: seed.company,
        location: seed.location,
        description: 'description',
        createdTimestamp: seed.discoveredAt,
        updatedTimestamp: seed.discoveredAt,
      })
      .returning({ id: jobs.id })
      .all();
    const row = rows[0];
    if (row === undefined) throw new Error('insertJob: no row returned');
    return row.id;
  }

  function insertFilterResult(
    jobId: number,
    outcome: 'accepted' | 'rejected' | 'error',
  ): void {
    connection.db
      .insert(filterResults)
      .values({
        jobId,
        filterConfigVersionId,
        filterConfigHash: 'h1',
        filterImplementationVersion: '1.0.0',
        fingerprint: `fp-${jobId}`,
        timestamp: TS,
        overallOutcome: outcome,
        rulesEvaluatedJson: '[]',
        rulesPassedJson: '[]',
        rulesFailedJson: '[]',
        rejectionReasonsJson: outcome === 'rejected' ? '["excluded_company:Globex"]' : null,
        active: true,
      })
      .run();
  }

  function insertScoreResult(jobId: number, overallScore: number, success = true): void {
    connection.db
      .insert(scoreResults)
      .values({
        jobId,
        fingerprint: `sfp-${jobId}`,
        timestamp: TS,
        promptVersion: '1',
        rubricVersion: '1',
        model: 'gpt-5',
        reasoningEffort: 'medium',
        scorerImplementationVersion: '1',
        categoryScoresJson: '[]',
        overallScore,
        success,
        active: true,
      })
      .run();
  }

  function insertDecision(
    jobId: number,
    status: 'saved' | 'applied' | 'hidden',
    seenAt?: string,
  ): void {
    connection.db
      .insert(jobDecisions)
      .values({
        jobId,
        status,
        note: null,
        seenAt: seenAt ?? TS,
        createdAt: TS,
        updatedAt: TS,
      })
      .run();
  }

  function page(
    overrides: Partial<JobListPageFilter> & { readonly state: JobListPageFilter['state'] },
  ) {
    return repo.listPage({
      limit: 50,
      offset: 0,
      sort: 'newest',
      ...overrides,
    });
  }

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'jobhunter-jobs-page-'));
    connection = createDatabaseConnection(join(directory, 'jobhunter.sqlite'));
    runMigrations(connection, { migrationsFolder: join(REPO_ROOT, 'drizzle') });
    repo = new JobRepository(ctxFrom(connection));

    const configRows = connection.db
      .insert(filterConfigurationVersions)
      .values({
        schemaVersion: 1,
        contentHash: 'h1',
        configJson: '{}',
        createdAt: TS,
        active: true,
      })
      .returning({ id: filterConfigurationVersions.id })
      .all();
    const configRow = configRows[0];
    if (configRow === undefined) throw new Error('filter configuration: no row returned');
    filterConfigVersionId = configRow.id;

    const seeds: readonly SeedJob[] = [
      {
        sourceJobId: '1001',
        title: 'Senior Engineer',
        company: 'Example Co',
        location: 'Rotterdam',
        discoveredAt: '2026-08-01T09:00:00.000Z',
        filterOutcome: 'accepted',
        score: 85,
      },
      {
        sourceJobId: '1002',
        title: 'Platform Engineer',
        company: 'Acme',
        location: 'Berlin',
        discoveredAt: '2026-08-02T09:00:00.000Z',
        filterOutcome: 'accepted',
      },
      {
        sourceJobId: '1003',
        title: 'Data Analyst',
        company: 'Globex',
        location: 'Madrid',
        discoveredAt: '2026-08-03T09:00:00.000Z',
        filterOutcome: 'rejected',
      },
      {
        sourceJobId: '1004',
        title: 'Staff Engineer',
        company: 'Example Co',
        location: 'Remote',
        discoveredAt: '2026-08-04T09:00:00.000Z',
        filterOutcome: 'accepted',
        score: 95,
      },
      {
        sourceJobId: '1005',
        title: 'Intern',
        company: 'Initech',
        location: 'Dublin',
        discoveredAt: '2026-08-05T09:00:00.000Z',
        filterOutcome: 'accepted',
      },
      {
        sourceJobId: '1006',
        title: 'Partial Engineer',
        company: 'Partial Co',
        location: 'Oslo',
        discoveredAt: '2026-08-06T09:00:00.000Z',
        extractionStatus: 'partial',
      },
      {
        sourceJobId: '1007',
        title: 'Filter Error Engineer',
        company: 'Error Co',
        location: 'Oslo',
        discoveredAt: '2026-08-07T09:00:00.000Z',
        filterOutcome: 'error',
      },
      {
        sourceJobId: '1008',
        title: 'Scoring Error Engineer',
        company: 'Score Co',
        location: 'Oslo',
        discoveredAt: '2026-08-08T09:00:00.000Z',
        filterOutcome: 'accepted',
        score: 0,
        scoreFailed: true,
      },
    ];

    const ids: Record<string, number> = {};
    for (const seed of seeds) {
      const jobId = insertJob(seed);
      ids[seed.sourceJobId] = jobId;
      if (seed.filterOutcome !== undefined) insertFilterResult(jobId, seed.filterOutcome);
      if (seed.score !== undefined) insertScoreResult(jobId, seed.score, seed.scoreFailed !== true);
    }
    jobIds = ids;
  });

  afterEach(() => {
    connection.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('pages without repeating or dropping a row', async () => {
    const first = await page({ state: 'all', limit: 2, offset: 0 });
    const second = await page({ state: 'all', limit: 2, offset: 2 });

    expect(first.total).toBe(8);
    expect(first.rows.map((row) => row.sourceJobId)).toEqual(['1008', '1007']);
    expect(second.rows.map((row) => row.sourceJobId)).toEqual(['1006', '1005']);
    expect(
      first.rows
        .map((row) => row.sourceJobId)
        .some((id) => second.rows.map((row) => row.sourceJobId).includes(id)),
    ).toBe(false);
  });

  it('sorts oldest first', async () => {
    const result = await page({ state: 'all', sort: 'oldest' });
    expect(result.rows.map((row) => row.sourceJobId)).toEqual([
      '1001',
      '1002',
      '1003',
      '1004',
      '1005',
      '1006',
      '1007',
      '1008',
    ]);
  });

  it('sorts by company, case-insensitively, with the job id as the tie-break', async () => {
    const result = await page({ state: 'all', sort: 'company' });
    expect(result.rows.map((row) => row.sourceJobId)).toEqual([
      '1002',
      '1007',
      '1001',
      '1004',
      '1003',
      '1005',
      '1006',
      '1008',
    ]);
  });

  it('sorts by score and puts the jobs without one last', async () => {
    const result = await page({ state: 'all', sort: 'score' });
    expect(result.rows.map((row) => row.sourceJobId)).toEqual([
      '1004',
      '1001',
      '1002',
      '1003',
      '1005',
      '1006',
      '1007',
      '1008',
    ]);
  });

  it('filters by a query over title, company and location', async () => {
    const result = await page({ state: 'all', query: 'engineer' });
    expect(result.rows.map((row) => row.sourceJobId)).toEqual([
      '1008',
      '1007',
      '1006',
      '1004',
      '1002',
      '1001',
    ]);

    const byCompany = await page({ state: 'all', query: 'acme' });
    expect(byCompany.rows.map((row) => row.sourceJobId)).toEqual(['1002']);

    const byLocation = await page({ state: 'all', query: 'rotterdam' });
    expect(byLocation.rows.map((row) => row.sourceJobId)).toEqual(['1001']);
  });

  it('keeps the documented per-state semantics', async () => {
    expect((await page({ state: 'accepted' })).rows.map((r) => r.sourceJobId)).toEqual([
      '1008',
      '1005',
      '1004',
      '1002',
      '1001',
    ]);
    expect((await page({ state: 'rejected' })).rows.map((r) => r.sourceJobId)).toEqual(['1003']);
    expect((await page({ state: 'scored' })).rows.map((r) => r.sourceJobId)).toEqual([
      '1004',
      '1001',
    ]);
    expect((await page({ state: 'unscored' })).rows.map((r) => r.sourceJobId)).toEqual([
      '1008',
      '1005',
      '1002',
    ]);
    expect((await page({ state: 'partial' })).rows.map((r) => r.sourceJobId)).toEqual(['1006']);
  });

  it('lists the jobs whose filters errored and the jobs whose scoring failed', async () => {
    const filterErrors = await page({ state: 'filter-errors' });
    expect(filterErrors.rows.map((row) => row.sourceJobId)).toEqual(['1007']);

    const scoringErrors = await page({ state: 'scoring-errors' });
    expect(scoringErrors.rows.map((row) => row.sourceJobId)).toEqual(['1008']);
  });

  it('counts the rows the filters match, not the rows the page shows', async () => {
    const result = await page({ state: 'all', query: 'engineer', limit: 2 });
    expect(result.rows).toHaveLength(2);
    expect(result.total).toBe(6);
  });

  it('filters by the triage status the user chose', async () => {
    insertDecision(jobIds['1001'] ?? 0, 'saved');
    insertDecision(jobIds['1002'] ?? 0, 'applied');
    insertDecision(jobIds['1003'] ?? 0, 'hidden');

    const saved = await page({ state: 'all', triage: 'saved' });
    expect(saved.rows.map((row) => row.sourceJobId)).toEqual(['1001']);

    const applied = await page({ state: 'all', triage: 'applied' });
    expect(applied.rows.map((row) => row.sourceJobId)).toEqual(['1002']);

    const hidden = await page({ state: 'all', triage: 'hidden' });
    expect(hidden.rows.map((row) => row.sourceJobId)).toEqual(['1003']);
  });

  it('filters by the minimum score', async () => {
    const result = await page({ state: 'scored', minScore: 90 });
    expect(result.rows.map((row) => row.sourceJobId)).toEqual(['1004']);
  });

  it('excludes hidden jobs by default and returns them for the hidden filter', async () => {
    insertDecision(jobIds['1002'] ?? 0, 'hidden');

    const all = await page({ state: 'all' });
    expect(all.rows.map((row) => row.sourceJobId)).not.toContain('1002');

    const hidden = await page({ state: 'all', triage: 'hidden' });
    expect(hidden.rows.map((row) => row.sourceJobId)).toEqual(['1002']);
  });

  it('returns the never-seen jobs for the new filter', async () => {
    insertDecision(jobIds['1001'] ?? 0, 'saved');

    const fresh = await page({ state: 'all', triage: 'new' });
    expect(fresh.rows.map((row) => row.sourceJobId)).not.toContain('1001');
    expect(fresh.rows.map((row) => row.sourceJobId)).toContain('1002');
  });

  it('scopes to the jobs discovered in a run', async () => {
    const runRows = connection.db
      .insert(pipelineRuns)
      .values({
        status: 'completed',
        startTimestamp: TS,
        configSnapshotJson: '{}',
        configSchemaVersion: 1,
        configHash: 'h1',
        applicationVersion: '0.1.0',
      })
      .returning({ id: pipelineRuns.id })
      .all();
    const runRow = runRows[0];
    if (runRow === undefined) throw new Error('pipeline run: no row returned');

    const searchRows = connection.db
      .insert(searchExecutions)
      .values({
        pipelineRunId: runRow.id,
        searchQuery: 'engineer',
        locationName: 'Rotterdam',
        geoId: '1',
        generatedUrl: 'https://www.linkedin.com/jobs/search/?q=engineer',
        startTimestamp: TS,
        finalStatus: 'completed',
      })
      .returning({ id: searchExecutions.id })
      .all();
    const searchRow = searchRows[0];
    if (searchRow === undefined) throw new Error('search execution: no row returned');

    connection.db
      .insert(discoveryEvents)
      .values({
        jobId: jobIds['1001'] ?? 0,
        pipelineRunId: runRow.id,
        searchExecutionId: searchRow.id,
        timestamp: TS,
        isNew: true,
        currentExtractionState: 'complete',
        extractionAttempted: true,
        skipReason: null,
      })
      .run();

    const scoped = await page({ state: 'all', runId: runRow.id });
    expect(scoped.rows.map((row) => row.sourceJobId)).toEqual(['1001']);
  });
});
