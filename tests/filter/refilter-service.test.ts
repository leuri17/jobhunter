import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';

import { runMigrations } from '../../src/persistence/migrations.js';
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from '../../src/persistence/connection.js';
import { createRepositories, type Repositories } from '../../src/persistence/repositories/index.js';
import { NoActiveFilterConfigError } from '../../src/filter/errors.js';
import { RefilterJobsService } from '../../src/filter/refilter-service.js';
import { DEFAULT_JOB_FILTER_CONFIG, type JobFilterConfig } from '../../src/filter/schema.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

function config(overrides: Partial<JobFilterConfig> = {}): JobFilterConfig {
  return { ...DEFAULT_JOB_FILTER_CONFIG, ...overrides };
}

interface SeedJob {
  readonly sourceJobId: string;
  readonly title: string;
  readonly company: string;
}

describe('RefilterJobsService', () => {
  let connection: DatabaseConnection;
  let repositories: Repositories;
  let service: RefilterJobsService;

  beforeEach(() => {
    connection = createDatabaseConnection(':memory:');
    runMigrations(connection, { migrationsFolder: resolve(REPO_ROOT, 'drizzle') });
    repositories = createRepositories(connection);
    service = new RefilterJobsService({
      repositories,
      now: () => new Date('2026-12-20T09:00:00.000Z'),
    });
  });

  afterEach(() => {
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
          description: 'A job description.',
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
    { sourceJobId: '2', title: 'Frontend Engineer', company: 'Globex' },
  ];

  let hashCounter = 0;

  async function activateConfig(configJson: JobFilterConfig): Promise<number> {
    hashCounter += 1;
    const id = await repositories.filterConfigurations.insert({
      schemaVersion: 1,
      contentHash: `hash-${hashCounter}`,
      configJson,
      createdAt: '2026-12-19T09:00:00.000Z',
      active: false,
    });
    await repositories.filterConfigurations.activate(id);
    return id;
  }

  it('applies the active config to every complete job and counts outcomes', async () => {
    const jobIds = await seedJobs(JOBS);
    const configId = await activateConfig(config({ excludedCompanies: ['Acme Corp'] }));

    const result = await service.execute();

    expect(result).toEqual({
      total: 2,
      rerun: 2,
      reused: 0,
      accepted: 1,
      rejected: 1,
      error: 0,
    });
    const rows = await repositories.filterResults.findActiveByJobIn(jobIds);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.filterConfigVersionId === configId)).toBe(true);
  });

  it('reuses results that are already current', async () => {
    const jobIds = await seedJobs(JOBS);
    await activateConfig(config());

    const first = await service.execute();
    const rowsAfterFirst = await repositories.filterResults.listByJob(jobIds[0]!);
    const second = await service.execute();

    expect(first.rerun).toBe(2);
    expect(second).toMatchObject({ total: 2, rerun: 0, reused: 2 });
    expect(await repositories.filterResults.listByJob(jobIds[0]!)).toHaveLength(
      rowsAfterFirst.length,
    );
  });

  it('replaces results left behind by a previous config version', async () => {
    const jobIds = await seedJobs(JOBS);
    const priorId = await activateConfig(config());
    await service.execute();

    const nextId = await activateConfig(config({ excludedCompanies: ['Acme Corp'] }));
    await repositories.filterResults.invalidateByFilterConfigVersion(priorId);

    const result = await service.execute();

    expect(result).toMatchObject({ total: 2, rerun: 2, reused: 0, rejected: 1 });
    const active = await repositories.filterResults.findActiveByJobIn(jobIds);
    expect(active).toHaveLength(2);
    expect(active.every((row) => row.filterConfigVersionId === nextId)).toBe(true);
  });

  it('never writes score results', async () => {
    const jobIds = await seedJobs(JOBS);
    await activateConfig(config());

    await service.execute();

    expect(await repositories.scoreResults.findActiveByJobIn(jobIds)).toHaveLength(0);
  });

  it('works without a profile version and without an API key', async () => {
    await seedJobs(JOBS);
    await activateConfig(config());
    const previousKey = process.env['OPENAI_API_KEY'];
    delete process.env['OPENAI_API_KEY'];
    try {
      expect(await repositories.profileVersions.findActiveApproved()).toBeNull();

      const result = await service.execute();

      expect(result).toMatchObject({ total: 2, rerun: 2 });
    } finally {
      if (previousKey !== undefined) process.env['OPENAI_API_KEY'] = previousKey;
    }
  });

  it('throws NoActiveFilterConfigError when nothing is active', async () => {
    await seedJobs(JOBS);

    await expect(service.execute()).rejects.toBeInstanceOf(NoActiveFilterConfigError);
  });
});
