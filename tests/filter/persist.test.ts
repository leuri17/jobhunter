import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';

import { runMigrations } from '../../src/persistence/migrations.js';
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from '../../src/persistence/connection.js';
import { createRepositories, type Repositories } from '../../src/persistence/repositories/index.js';
import { calculateFilterConfigContentHash } from '../../src/filter/content-hash.js';
import { FilterStorageError, InvalidFilterConfigError } from '../../src/filter/errors.js';
import { persistFilterConfig } from '../../src/filter/persist.js';
import { type JobFilterConfig } from '../../src/filter/schema.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

function config(overrides: Partial<JobFilterConfig> = {}): JobFilterConfig {
  return {
    schemaVersion: 1,
    excludedCompanies: [],
    title: { excludedKeywords: [], requiredAnyKeywords: [] },
    description: { excludedKeywords: [], requiredAnyKeywords: [] },
    seniority: { maximum: null },
    languages: { accepted: [], rejectWhenExplicitlyRequiresOtherLanguage: false },
    ...overrides,
  };
}

describe('persistFilterConfig', () => {
  let connection: DatabaseConnection;
  let repositories: Repositories;
  const now = (): Date => new Date('2026-12-20T09:00:00.000Z');

  beforeEach(() => {
    connection = createDatabaseConnection(':memory:');
    runMigrations(connection, { migrationsFolder: resolve(REPO_ROOT, 'drizzle') });
    repositories = createRepositories(connection);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    connection.close();
  });

  async function seedJob(): Promise<number> {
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
    const { jobId } = await repositories.jobs.recordNewJob({
      job: {
        sourceJobId: '111',
        extractionStatus: 'complete',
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
    return jobId;
  }

  it('stores the normalized config as the new active version', async () => {
    const result = await persistFilterConfig(
      repositories,
      config({ excludedCompanies: ['  Acme Corp  ', 'acme corp', ''] }),
      now,
    );

    const rows = await repositories.filterConfigurations.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(result.filterConfigVersionId);
    expect(rows[0]?.active).toBe(true);
    expect(rows[0]?.createdAt).toBe('2026-12-20T09:00:00.000Z');
    expect(rows[0]?.contentHash).toBe(result.contentHash);
    expect(result.contentHash).toBe(
      calculateFilterConfigContentHash(config({ excludedCompanies: ['Acme Corp'] })),
    );
    expect((rows[0]?.configJson as JobFilterConfig).excludedCompanies).toEqual(['Acme Corp']);
  });

  it('deactivates the prior version and invalidates the filter results tied to it', async () => {
    const priorId = await repositories.filterConfigurations.insert({
      schemaVersion: 1,
      contentHash: 'prior-hash',
      configJson: config(),
      createdAt: '2026-12-19T09:00:00.000Z',
      active: true,
    });
    const jobId = await seedJob();
    await repositories.filterResults.activateResult({
      jobId,
      pipelineRunId: null,
      filterConfigVersionId: priorId,
      filterConfigHash: 'prior-hash',
      profileVersionId: null,
      profileHash: null,
      filterImplementationVersion: 'filter-impl-1',
      fingerprint: 'fp-prior',
      timestamp: '2026-12-19T09:00:00.000Z',
      overallOutcome: 'accepted',
      rulesEvaluated: [],
      rulesPassed: [],
      rulesFailed: [],
    });

    const result = await persistFilterConfig(
      repositories,
      config({ excludedCompanies: ['NewCo'] }),
      now,
    );

    expect(result.invalidatedFilterResults).toBe(1);
    const prior = await repositories.filterConfigurations.findById(priorId);
    const next = await repositories.filterConfigurations.findById(result.filterConfigVersionId);
    expect(prior?.active).toBe(false);
    expect(next?.active).toBe(true);
    expect((await repositories.filterResults.listByJob(jobId)).some((row) => row.active)).toBe(
      false,
    );
  });

  it('reports zero invalidated results when no config was active', async () => {
    const result = await persistFilterConfig(repositories, config(), now);

    expect(result.invalidatedFilterResults).toBe(0);
    expect((await repositories.filterConfigurations.list())[0]?.active).toBe(true);
  });

  it('rejects an invalid config with InvalidFilterConfigError and writes nothing', async () => {
    await expect(
      persistFilterConfig(
        repositories,
        { schemaVersion: 1, excludedCompanies: 'not-an-array' } as unknown as JobFilterConfig,
        now,
      ),
    ).rejects.toBeInstanceOf(InvalidFilterConfigError);

    expect(await repositories.filterConfigurations.list()).toHaveLength(0);
  });

  it('wraps a storage failure in FilterStorageError', async () => {
    vi.spyOn(repositories.filterConfigurations, 'insert').mockImplementation(() => {
      throw new Error('synthetic disk failure');
    });

    await expect(persistFilterConfig(repositories, config(), now)).rejects.toBeInstanceOf(
      FilterStorageError,
    );
  });
});
