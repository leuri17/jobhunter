import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';

import { runMigrations } from '../../src/persistence/migrations.js';
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from '../../src/persistence/connection.js';
import { createRepositories, type Repositories } from '../../src/persistence/repositories/index.js';
import { InvalidFilterConfigError } from '../../src/filter/errors.js';
import * as evaluateModule from '../../src/filter/evaluate.js';
import { FilterPreviewService } from '../../src/filter/preview-service.js';
import { DEFAULT_JOB_FILTER_CONFIG, type JobFilterConfig } from '../../src/filter/schema.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

function config(overrides: Partial<JobFilterConfig> = {}): JobFilterConfig {
  return { ...DEFAULT_JOB_FILTER_CONFIG, ...overrides };
}

const DRAFT = config({
  excludedCompanies: ['Acme Corp'],
  title: { excludedKeywords: ['sales'], requiredAnyKeywords: [] },
});

interface SeedJob {
  readonly sourceJobId: string;
  readonly title: string;
  readonly company: string;
  readonly description?: string;
}

describe('FilterPreviewService', () => {
  let connection: DatabaseConnection;
  let repositories: Repositories;
  let service: FilterPreviewService;

  beforeEach(() => {
    connection = createDatabaseConnection(':memory:');
    runMigrations(connection, { migrationsFolder: resolve(REPO_ROOT, 'drizzle') });
    repositories = createRepositories(connection);
    service = new FilterPreviewService({ repositories });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    connection.close();
  });

  async function seedJobs(jobs: readonly SeedJob[]): Promise<readonly number[]> {
    const { runId, searchIds } = await repositories.pipelineRuns.createRunWithSearches(
      {
        startTimestamp: '2026-12-20T08:00:00.000Z',
        configSnapshotJson: {},
        configSchemaVersion: 1,
        configHash: 'h',
        applicationVersion: '0.1.0',
      },
      [
        {
          pipelineRunId: 0,
          searchQuery: 'q',
          locationName: 'L',
          geoId: '1',
          generatedUrl: 'https://www.linkedin.com/jobs/search/?q=q',
          startTimestamp: '2026-12-20T08:00:00.000Z',
        },
      ],
    );
    const ids: number[] = [];
    for (const job of jobs) {
      const { jobId } = await repositories.jobs.recordNewJob({
        job: {
          sourceJobId: job.sourceJobId,
          extractionStatus: 'complete',
          title: job.title,
          company: job.company,
          location: 'Amsterdam, NL',
          description: job.description ?? 'A job description.',
          firstDiscoveryTimestamp: '2026-12-20T08:00:00.000Z',
          lastRediscoveryTimestamp: '2026-12-20T08:00:00.000Z',
          createdTimestamp: '2026-12-20T08:00:00.000Z',
          updatedTimestamp: '2026-12-20T08:00:00.000Z',
        },
        discoveryEvent: {
          jobId: 0,
          pipelineRunId: runId,
          searchExecutionId: searchIds[0]!,
          timestamp: '2026-12-20T08:00:00.000Z',
          isNew: true,
          currentExtractionState: 'complete',
          extractionAttempted: true,
          skipReason: null,
        },
      });
      ids.push(jobId);
    }
    return ids;
  }

  const JOBS: readonly SeedJob[] = [
    { sourceJobId: '1', title: 'Backend Engineer', company: 'Acme Corp' },
    { sourceJobId: '2', title: 'Sales Manager', company: 'Globex' },
    { sourceJobId: '3', title: 'Sales Engineer', company: 'Globex' },
    { sourceJobId: '4', title: 'Backend Engineer', company: 'Initech' },
  ];

  it('counts draft outcomes across the complete jobs', async () => {
    await seedJobs(JOBS);

    const result = await service.preview(DRAFT);

    expect(result.jobsEvaluated).toBe(4);
    expect(result.draft).toEqual({ accepted: 1, rejected: 3, error: 0 });
  });

  it('compares against the active configuration when one exists', async () => {
    await seedJobs(JOBS);
    await repositories.filterConfigurations.insert({
      schemaVersion: 1,
      contentHash: 'active-hash',
      configJson: config(),
      createdAt: '2026-12-19T09:00:00.000Z',
      active: true,
    });

    const result = await service.preview(DRAFT);

    expect(result.active).toEqual({ accepted: 4, rejected: 0, error: 0 });
    expect(result.delta).toEqual({ accepted: -3, rejected: 3, error: 0 });
    expect(result.changedJobs).toBe(3);
  });

  it('reports no comparison when nothing is active', async () => {
    await seedJobs(JOBS);

    const result = await service.preview(DRAFT);

    expect(result.active).toBeNull();
    expect(result.delta).toBeNull();
    expect(result.changedJobs).toBeNull();
  });

  it('ranks the top rejection reasons by count then reason', async () => {
    await seedJobs(JOBS);

    const result = await service.preview(DRAFT);

    expect(result.topRejectionReasons).toEqual([
      { reason: 'title_excluded_keyword:sales:sales', count: 2 },
      { reason: 'excluded_company:Acme Corp', count: 1 },
    ]);
  });

  it('keeps at most five rejection reasons', async () => {
    await seedJobs(
      Array.from({ length: 6 }, (_, index) => ({
        sourceJobId: String(index + 1),
        title: `Engineer ${index}`,
        company: `Company${index}`,
      })),
    );

    const result = await service.preview(
      config({
        excludedCompanies: ['Company0', 'Company1', 'Company2', 'Company3', 'Company4', 'Company5'],
      }),
    );

    expect(result.topRejectionReasons).toHaveLength(5);
    expect(result.topRejectionReasons.map((entry) => entry.reason)).toEqual([
      'excluded_company:Company0',
      'excluded_company:Company1',
      'excluded_company:Company2',
      'excluded_company:Company3',
      'excluded_company:Company4',
    ]);
  });

  it('normalizes the draft before evaluating', async () => {
    await seedJobs(JOBS);

    const result = await service.preview(
      config({ excludedCompanies: ['  Acme Corp  ', 'acme corp', ''] }),
    );

    expect(result.draft).toEqual({ accepted: 3, rejected: 1, error: 0 });
  });

  it('handles an empty job table', async () => {
    const result = await service.preview(DRAFT);

    expect(result).toEqual({
      jobsEvaluated: 0,
      draft: { accepted: 0, rejected: 0, error: 0 },
      active: null,
      delta: null,
      changedJobs: null,
      topRejectionReasons: [],
    });
  });

  it('counts evaluator errors separately from rejections', async () => {
    await seedJobs(JOBS);
    vi.spyOn(evaluateModule, 'evaluateJob').mockReturnValue({
      overallOutcome: 'error',
      rulesEvaluated: [],
      rulesPassed: [],
      rulesFailed: [],
      rejectionReasons: [],
    });

    const result = await service.preview(DRAFT);

    expect(result.draft).toEqual({ accepted: 0, rejected: 0, error: 4 });
  });

  it('rejects an invalid draft', async () => {
    await seedJobs(JOBS);

    await expect(
      service.preview({ schemaVersion: 1, excludedCompanies: 42 }),
    ).rejects.toBeInstanceOf(InvalidFilterConfigError);
  });

  it('never writes', async () => {
    const [jobId] = await seedJobs(JOBS);
    const configId = await repositories.filterConfigurations.insert({
      schemaVersion: 1,
      contentHash: 'active-hash',
      configJson: config(),
      createdAt: '2026-12-19T09:00:00.000Z',
      active: true,
    });
    await repositories.filterResults.activateResult({
      jobId: jobId!,
      pipelineRunId: null,
      filterConfigVersionId: configId,
      filterConfigHash: 'active-hash',
      profileVersionId: null,
      profileHash: null,
      filterImplementationVersion: 'filter-impl-1',
      fingerprint: 'fp-active',
      timestamp: '2026-12-19T09:00:00.000Z',
      overallOutcome: 'accepted',
      rulesEvaluated: [],
      rulesPassed: [],
      rulesFailed: [],
    });

    await service.preview(DRAFT);

    expect(await repositories.filterConfigurations.list()).toHaveLength(1);
    const results = await repositories.filterResults.listByJob(jobId!);
    expect(results).toHaveLength(1);
    expect(results[0]?.active).toBe(true);
  });

  it('works without a profile version', async () => {
    await seedJobs(JOBS);
    expect(await repositories.profileVersions.findActiveApproved()).toBeNull();

    const result = await service.preview(DRAFT);

    expect(result.jobsEvaluated).toBe(4);
  });
});
