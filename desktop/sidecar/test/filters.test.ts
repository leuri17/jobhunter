import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildServer } from '../src/server.js';
import {
  createDatabaseConnection,
  createRepositories,
  runMigrations,
  resolveRepoRootForMigrations,
} from '@jobhunter/core/persistence';

// Hermeticity guard: tests must never open the real on-disk database
// (see pipeline.test.ts).
vi.mock('../src/routes/db-helper.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/routes/db-helper.js')>();
  return {
    ...actual,
    openDbHandle: async (): Promise<never> => {
      throw new Error('openDbHandle must not be called: inject filtersDbOpener in tests');
    },
  };
});

describe('POST /api/filters/default', () => {
  let server: Awaited<ReturnType<typeof buildServer>>;
  let baseUrl: string;
  let workspace: string;

  beforeAll(async () => {
    // The route opens (and closes) a connection per request, like the
    // real opener does — so idempotency needs a shared temp-file
    // database, not one shared in-memory connection.
    workspace = mkdtempSync(join(tmpdir(), 'jobhunter-filters-'));
    const setup = createDatabaseConnection(join(workspace, 'test.sqlite'));
    runMigrations(setup, { migrationsFolder: resolveRepoRootForMigrations() });
    createRepositories(setup);
    setup.close();

    server = await buildServer({
      env: { port: 0, host: '127.0.0.1' },
      filtersDbOpener: async () => createDatabaseConnection(join(workspace, 'test.sqlite')),
    });
    baseUrl = await server.listen();
  });

  afterAll(async () => {
    await server.close();
    rmSync(workspace, { force: true, recursive: true });
  });

  it('creates and activates the default filter', async () => {
    const res = await fetch(`${baseUrl}/api/filters/default`, { method: 'POST' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      schemaVersion: number;
      filter: { id: number; contentHash: string };
      created: boolean;
    };
    expect(body.schemaVersion).toBe(1);
    expect(body.created).toBe(true);
    expect(typeof body.filter.id).toBe('number');
    expect(body.filter.contentHash.length).toBeGreaterThan(0);
  });

  it('is idempotent — a second call returns the existing active config', async () => {
    const first = (await (
      await fetch(`${baseUrl}/api/filters/default`, { method: 'POST' })
    ).json()) as {
      filter: { id: number };
      created: boolean;
    };
    const second = (await (
      await fetch(`${baseUrl}/api/filters/default`, { method: 'POST' })
    ).json()) as {
      filter: { id: number };
      created: boolean;
    };
    expect(second.created).toBe(false);
    expect(second.filter.id).toBe(first.filter.id);
  });
});

interface FilterSnapshot {
  id: number;
  schemaVersion: number;
  contentHash: string;
  createdAt: string;
  config: Record<string, unknown>;
}

interface VersionEntry extends Omit<FilterSnapshot, 'config'> {
  active: boolean;
  config: Record<string, unknown> | null;
  invalid: boolean;
}

function acceptAll(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    excludedCompanies: [],
    title: { excludedKeywords: [], requiredAnyKeywords: [] },
    description: { excludedKeywords: [], requiredAnyKeywords: [] },
    seniority: { maximum: null },
    languages: { accepted: [], rejectWhenExplicitlyRequiresOtherLanguage: false },
  };
}

describe('filter management routes', () => {
  let server: Awaited<ReturnType<typeof buildServer>>;
  let baseUrl: string;
  let workspace: string;

  beforeAll(async () => {
    workspace = mkdtempSync(join(tmpdir(), 'jobhunter-filters-management-'));
    const setup = createDatabaseConnection(join(workspace, 'test.sqlite'));
    runMigrations(setup, { migrationsFolder: resolveRepoRootForMigrations() });
    const repos = createRepositories(setup);
    const { runId, searchIds } = await repos.pipelineRuns.createRunWithSearches(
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
    await repos.jobs.recordNewJob({
      job: {
        sourceJobId: '111',
        extractionStatus: 'complete',
        title: 'Backend Engineer',
        company: 'Acme Corp',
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
    setup.close();

    server = await buildServer({
      env: { port: 0, host: '127.0.0.1' },
      filtersDbOpener: async () => createDatabaseConnection(join(workspace, 'test.sqlite')),
    });
    baseUrl = await server.listen();
  });

  afterAll(async () => {
    await server.close();
    rmSync(workspace, { force: true, recursive: true });
  });

  function put(body: unknown): Promise<Response> {
    return fetch(`${baseUrl}/api/filters/active`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  async function versions(): Promise<VersionEntry[]> {
    const res = await fetch(`${baseUrl}/api/filters/versions`);
    const body = (await res.json()) as { versions: VersionEntry[] };
    return body.versions;
  }

  it('GET /api/filters/active reports no filter before the first save', async () => {
    const res = await fetch(`${baseUrl}/api/filters/active`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ schemaVersion: 1, filter: null });
  });

  it('PUT /api/filters/active saves a new active version', async () => {
    const res = await put({ ...acceptAll(), excludedCompanies: ['Acme Corp'] });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      schemaVersion: number;
      filter: FilterSnapshot;
      invalidatedFilterResults: number;
      unchanged: boolean;
    };
    expect(body.schemaVersion).toBe(1);
    expect(body.unchanged).toBe(false);
    expect(body.invalidatedFilterResults).toBe(0);
    expect(body.filter.config['excludedCompanies']).toEqual(['Acme Corp']);
    expect(body.filter.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('GET /api/filters/active returns the saved snapshot', async () => {
    const res = await fetch(`${baseUrl}/api/filters/active`);
    const body = (await res.json()) as { filter: FilterSnapshot };
    expect(body.filter.config['excludedCompanies']).toEqual(['Acme Corp']);
  });

  it('PUT /api/filters/active is a no-op for an unchanged config', async () => {
    const before = await versions();

    const res = await put({ ...acceptAll(), excludedCompanies: ['  Acme Corp  '] });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { unchanged: boolean; invalidatedFilterResults: number };
    expect(body.unchanged).toBe(true);
    expect(body.invalidatedFilterResults).toBe(0);
    expect(await versions()).toHaveLength(before.length);
  });

  it('PUT /api/filters/active rejects an invalid payload with 400', async () => {
    const res = await put({ schemaVersion: 1, excludedCompanies: 42 });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('invalid_filter_config');
  });

  it('GET /api/filters/versions lists versions newest first', async () => {
    await put({ ...acceptAll(), excludedCompanies: ['Globex'] });

    const entries = await versions();

    expect(entries).toHaveLength(2);
    expect(entries[0]?.active).toBe(true);
    expect(entries[0]?.config?.['excludedCompanies']).toEqual(['Globex']);
    expect(entries[1]?.active).toBe(false);
    expect(entries[0]!.id).toBeGreaterThan(entries[1]!.id);
  });

  it('POST /api/filters/preview evaluates the draft without writing', async () => {
    const before = await versions();

    const res = await fetch(`${baseUrl}/api/filters/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...acceptAll(), excludedCompanies: ['Acme Corp'] }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      schemaVersion: number;
      preview: {
        jobsEvaluated: number;
        draft: { accepted: number; rejected: number; error: number };
        active: { accepted: number; rejected: number; error: number } | null;
      };
    };
    expect(body.schemaVersion).toBe(1);
    expect(body.preview.jobsEvaluated).toBe(1);
    expect(body.preview.draft).toEqual({ accepted: 0, rejected: 1, error: 0 });
    expect(body.preview.active).toEqual({ accepted: 1, rejected: 0, error: 0 });
    expect(await versions()).toHaveLength(before.length);
  });

  it('POST /api/filters/refilter re-applies the active config', async () => {
    const res = await fetch(`${baseUrl}/api/filters/refilter`, { method: 'POST' });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      schemaVersion: number;
      refilter: { total: number; rerun: number; reused: number };
    };
    expect(body.schemaVersion).toBe(1);
    expect(body.refilter.total).toBe(1);
    expect(body.refilter.rerun).toBe(1);
  });
});
