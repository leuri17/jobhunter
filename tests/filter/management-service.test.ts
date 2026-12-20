import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';

import { runMigrations } from '../../src/persistence/migrations.js';
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from '../../src/persistence/connection.js';
import { createRepositories, type Repositories } from '../../src/persistence/repositories/index.js';
import { InvalidFilterConfigError } from '../../src/filter/errors.js';
import { FiltersManagementService } from '../../src/filter/management-service.js';
import { DEFAULT_JOB_FILTER_CONFIG, type JobFilterConfig } from '../../src/filter/schema.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

function config(overrides: Partial<JobFilterConfig> = {}): JobFilterConfig {
  return { ...DEFAULT_JOB_FILTER_CONFIG, ...overrides };
}

describe('FiltersManagementService', () => {
  let connection: DatabaseConnection;
  let repositories: Repositories;
  let service: FiltersManagementService;

  beforeEach(() => {
    connection = createDatabaseConnection(':memory:');
    runMigrations(connection, { migrationsFolder: resolve(REPO_ROOT, 'drizzle') });
    repositories = createRepositories(connection);
    service = new FiltersManagementService({
      repositories,
      now: () => new Date('2026-12-20T09:00:00.000Z'),
    });
  });

  afterEach(() => {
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

  it('getActive returns null when no configuration is active', async () => {
    expect(await service.getActive()).toBeNull();
  });

  it('getActive returns the persisted snapshot', async () => {
    const id = await repositories.filterConfigurations.insert({
      schemaVersion: 1,
      contentHash: 'hash-1',
      configJson: config({ excludedCompanies: ['Acme'] }),
      createdAt: '2026-12-19T09:00:00.000Z',
      active: true,
    });

    expect(await service.getActive()).toEqual({
      id,
      schemaVersion: 1,
      contentHash: 'hash-1',
      createdAt: '2026-12-19T09:00:00.000Z',
      config: config({ excludedCompanies: ['Acme'] }),
    });
  });

  it('getActive throws InvalidFilterConfigError for a corrupt persisted row', async () => {
    await repositories.filterConfigurations.insert({
      schemaVersion: 1,
      contentHash: 'hash-corrupt',
      configJson: { schemaVersion: 1, excludedCompanies: 'not-an-array' },
      createdAt: '2026-12-19T09:00:00.000Z',
      active: true,
    });

    await expect(service.getActive()).rejects.toBeInstanceOf(InvalidFilterConfigError);
  });

  it('listVersions returns every version newest first', async () => {
    const first = await repositories.filterConfigurations.insert({
      schemaVersion: 1,
      contentHash: 'hash-1',
      configJson: config(),
      createdAt: '2026-12-18T09:00:00.000Z',
      active: false,
    });
    const second = await repositories.filterConfigurations.insert({
      schemaVersion: 1,
      contentHash: 'hash-2',
      configJson: config({ excludedCompanies: ['Acme'] }),
      createdAt: '2026-12-19T09:00:00.000Z',
      active: true,
    });

    const versions = await service.listVersions();

    expect(versions.map((v) => v.id)).toEqual([second, first]);
    expect(versions[0]?.active).toBe(true);
    expect(versions[1]?.active).toBe(false);
    expect(versions[0]?.config?.excludedCompanies).toEqual(['Acme']);
  });

  it('listVersions flags a corrupt row instead of throwing', async () => {
    const valid = await repositories.filterConfigurations.insert({
      schemaVersion: 1,
      contentHash: 'hash-1',
      configJson: config(),
      createdAt: '2026-12-18T09:00:00.000Z',
      active: false,
    });
    const corrupt = await repositories.filterConfigurations.insert({
      schemaVersion: 1,
      contentHash: 'hash-corrupt',
      configJson: { schemaVersion: 1 },
      createdAt: '2026-12-19T09:00:00.000Z',
      active: true,
    });

    const versions = await service.listVersions();

    expect(versions).toHaveLength(2);
    expect(versions[0]).toMatchObject({ id: corrupt, invalid: true, config: null });
    expect(versions[1]).toMatchObject({ id: valid, invalid: false });
    expect(versions[1]?.config).not.toBeNull();
  });

  it('save writes a new active version and invalidates the prior results', async () => {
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

    const result = await service.save(config({ excludedCompanies: ['Acme'] }));

    expect(result.kind).toBe('saved');
    expect(result.invalidatedFilterResults).toBe(1);
    expect(result.filter.id).not.toBe(priorId);
    expect(result.filter.config.excludedCompanies).toEqual(['Acme']);
    expect(result.filter.createdAt).toBe('2026-12-20T09:00:00.000Z');
    expect((await repositories.filterConfigurations.findById(priorId))?.active).toBe(false);
    expect((await repositories.filterConfigurations.findById(result.filter.id))?.active).toBe(true);
  });

  it('save stores the normalized config', async () => {
    const result = await service.save(
      config({ excludedCompanies: ['  Acme  ', 'acme', ''] }) as unknown,
    );

    expect(result.filter.config.excludedCompanies).toEqual(['Acme']);
  });

  it('save is a no-op when the normalized config matches the active one', async () => {
    const saved = await service.save(config({ excludedCompanies: ['Acme'] }));
    const jobId = await seedJob();
    await repositories.filterResults.activateResult({
      jobId,
      pipelineRunId: null,
      filterConfigVersionId: saved.filter.id,
      filterConfigHash: saved.filter.contentHash,
      profileVersionId: null,
      profileHash: null,
      filterImplementationVersion: 'filter-impl-1',
      fingerprint: 'fp-current',
      timestamp: '2026-12-20T09:00:00.000Z',
      overallOutcome: 'accepted',
      rulesEvaluated: [],
      rulesPassed: [],
      rulesFailed: [],
    });

    const result = await service.save(config({ excludedCompanies: ['  Acme  '] }));

    expect(result.kind).toBe('unchanged');
    expect(result.invalidatedFilterResults).toBe(0);
    expect(result.filter.id).toBe(saved.filter.id);
    expect(await repositories.filterConfigurations.list()).toHaveLength(1);
    expect((await repositories.filterResults.listByJob(jobId)).some((row) => row.active)).toBe(
      true,
    );
  });

  it('save treats a case-only difference as a real change', async () => {
    // Normalization dedupes case-insensitively but preserves the first-seen
    // spelling, so 'acme' and 'Acme' hash differently and are different
    // stored configs.
    const saved = await service.save(config({ excludedCompanies: ['Acme'] }));

    const result = await service.save(config({ excludedCompanies: ['acme'] }));

    expect(result.kind).toBe('saved');
    expect(result.filter.id).not.toBe(saved.filter.id);
    expect(result.filter.config.excludedCompanies).toEqual(['acme']);
  });

  it('save rejects an invalid payload and writes nothing', async () => {
    await expect(service.save({ schemaVersion: 1, excludedCompanies: 42 })).rejects.toBeInstanceOf(
      InvalidFilterConfigError,
    );

    expect(await repositories.filterConfigurations.list()).toHaveLength(0);
  });

  it('save works without any profile version', async () => {
    expect(await repositories.profileVersions.findActiveApproved()).toBeNull();

    const result = await service.save(
      config({ title: { excludedKeywords: ['sales'], requiredAnyKeywords: [] } }),
    );

    expect(result.kind).toBe('saved');
    expect(result.filter.config.title.excludedKeywords).toEqual(['sales']);
  });
});
