import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { pino } from 'pino';
import { buildServer } from '../src/server.js';
import { registerJobsRoutes } from '../src/routes/jobs.js';
import { statusFor, envelopeFor } from '../src/errors.js';
import { resetSecretsBackendForTest } from '../src/secrets-backend.js';
import { DEFAULT_OPERATIONAL_CONFIG, type OperationalConfig } from '@jobhunter/core/config';
import { FILTER_IMPLEMENTATION_VERSION, ensureDefaultFilterConfig } from '@jobhunter/core/filter';
import { resolvePlatformPaths, createDefaultPlatformAdapter } from '@jobhunter/core/platform';
import {
  createDatabaseConnection,
  createRepositories,
  resolveRepoRootForMigrations,
  runMigrations,
  schema,
  type Repositories,
} from '@jobhunter/core/persistence';
import { FakeAiProviderClient, type ProfessionalProfile } from '@jobhunter/core/profile';
import {
  computeFilterFingerprintForJob,
  computeScoreFingerprintForJob,
  type ReevaluationPlan,
} from '@jobhunter/core/reevaluation';

describe('jobs endpoints', () => {
  let server: Awaited<ReturnType<typeof buildServer>>;
  let baseUrl: string;

  beforeAll(async () => {
    server = await buildServer({ env: { port: 0, host: '127.0.0.1' } });
    baseUrl = await server.listen();
  });

  afterAll(async () => {
    await server.close();
  });

  it('GET /api/jobs returns a list (possibly empty)', async () => {
    const res = await fetch(`${baseUrl}/api/jobs?state=all&limit=10`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { schemaVersion: number; jobs: unknown[] };
    expect(body.schemaVersion).toBe(1);
    expect(Array.isArray(body.jobs)).toBe(true);
  });
});

type JobScoringPair = Pick<
  OperationalConfig['aiProvider']['jobScoring'],
  'model' | 'reasoningEffort'
>;

const PROFILE: ProfessionalProfile = {
  schemaVersion: 1,
  id: 'profile_373',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  contentHash: 'b'.repeat(64),
  sourceIds: [],
  basics: {
    fullName: null,
    email: null,
    phone: null,
    headline: null,
    professionalSummary: null,
    currentLocation: null,
    totalYearsOfExperience: null,
  },
  experience: [],
  skills: [],
  languages: [],
  education: [],
  certifications: [],
  projects: [],
  derived: {
    likelySeniority: {
      generatedValue: null,
      overrideActive: false,
      overrideValue: null,
      effectiveValue: null,
      generatedAt: null,
      overriddenAt: null,
    },
    primaryRoles: {
      generatedValue: [],
      overrideActive: false,
      overrideValue: null,
      effectiveValue: [],
      generatedAt: null,
      overriddenAt: null,
    },
    primaryDomains: {
      generatedValue: [],
      overrideActive: false,
      overrideValue: null,
      effectiveValue: [],
      generatedAt: null,
      overriddenAt: null,
    },
    strongestSkills: {
      generatedValue: [],
      overrideActive: false,
      overrideValue: null,
      effectiveValue: [],
      generatedAt: null,
      overriddenAt: null,
    },
  },
};

/**
 * Leave the database as a pipeline run does after scoring one job: a
 * run with a search execution, a complete job, an active filter
 * configuration, an approved active profile, an accepted filter result
 * carrying the canonical fingerprint, and an active score whose
 * fingerprint is the one `ScoringService.scoreOne` hashes for
 * `jobScoring`. Returns the job's id (#373).
 */
async function insertJobScoredWith(
  repositories: Repositories,
  jobScoring: JobScoringPair,
): Promise<number> {
  const timestamp = '2026-11-20T10:00:00.000Z';
  const run = await repositories.pipelineRuns.createRunWithSearches(
    {
      startTimestamp: timestamp,
      configSnapshotJson: {},
      configSchemaVersion: 1,
      configHash: 'h-jobs-reevaluate',
      applicationVersion: '0.1.0',
    },
    [
      {
        pipelineRunId: 0,
        searchQuery: 'q',
        locationName: 'L',
        geoId: '1',
        generatedUrl: 'https://www.linkedin.com/jobs/search/?q=q',
        startTimestamp: timestamp,
      },
    ],
  );

  await ensureDefaultFilterConfig(repositories);
  const filterConfig = await repositories.filterConfigurations.findActive();
  if (filterConfig === null) throw new Error('no active filter configuration');

  const profileVersionId = await repositories.profileVersions.insert({
    status: 'draft',
    schemaVersion: 1,
    contentHash: 'reevaluate-profile-content-hash',
    extractionFingerprint: 'reevaluate-profile-extraction-fingerprint',
    sourceIds: [],
    profileJson: PROFILE,
    createdAt: timestamp,
    updatedAt: timestamp,
    active: false,
  });
  await repositories.profileVersions.approve(profileVersionId, {
    approvedAt: timestamp,
    supersededAt: timestamp,
  });
  const profile = await repositories.profileVersions.findActiveApproved();
  if (profile === null) throw new Error('no active approved profile');

  const { jobId } = await repositories.jobs.recordNewJob({
    job: {
      sourceJobId: '373',
      extractionStatus: 'complete',
      title: 'Senior TypeScript Engineer',
      company: 'Acme',
      location: 'Berlin',
      description: 'Build the job search pipeline.',
      firstDiscoveryTimestamp: timestamp,
      lastRediscoveryTimestamp: timestamp,
      createdTimestamp: timestamp,
      updatedTimestamp: timestamp,
      successfulMethod: 'search_detail_panel',
    },
    discoveryEvent: {
      jobId: 0,
      pipelineRunId: run.runId,
      searchExecutionId: run.searchIds[0]!,
      timestamp,
      isNew: true,
      currentExtractionState: 'complete',
      extractionAttempted: true,
      skipReason: null,
    },
  });
  const job = await repositories.jobs.findById(jobId);
  if (job === null) throw new Error(`job ${jobId} not found`);

  const filterResultId = await repositories.filterResults.activateResult({
    jobId,
    pipelineRunId: run.runId,
    filterConfigVersionId: filterConfig.id,
    filterConfigHash: filterConfig.contentHash,
    profileVersionId,
    profileHash: profile.contentHash,
    filterImplementationVersion: FILTER_IMPLEMENTATION_VERSION,
    fingerprint: computeFilterFingerprintForJob(job, filterConfig.configJson, profile.profileJson),
    timestamp,
    overallOutcome: 'accepted',
    rulesEvaluated: [],
    rulesPassed: [],
    rulesFailed: [],
    rejectionReasons: null,
  });

  await repositories.scoreResults.activateResult({
    jobId,
    pipelineRunId: run.runId,
    filterResultId,
    fingerprint: computeScoreFingerprintForJob(
      job,
      profile.id,
      profile.contentHash,
      {},
      jobScoring.model,
      jobScoring.reasoningEffort,
    ),
    timestamp,
    promptVersion: 'v1',
    rubricVersion: '1',
    model: jobScoring.model,
    reasoningEffort: jobScoring.reasoningEffort,
    scorerImplementationVersion: '1',
    categoryScores: [],
    overallScore: 80,
    explanation: 'score the pipeline stored',
    success: true,
  });

  return jobId;
}

describe('POST /api/jobs/reevaluate scoring model (#373)', () => {
  const savedWith = DEFAULT_OPERATIONAL_CONFIG.aiProvider.jobScoring;
  const resavedWith: OperationalConfig['aiProvider']['jobScoring'] = {
    ...savedWith,
    model: 'openai/gpt-5.6-mini',
    reasoningEffort: 'high',
  };

  let app: FastifyInstance;
  let client: FakeAiProviderClient;
  let home: string;
  let configPath: string;
  let jobId: number;

  function writeConfig(jobScoring: OperationalConfig['aiProvider']['jobScoring']): void {
    mkdirSync(dirname(configPath), { recursive: true });
    writeFileSync(
      configPath,
      JSON.stringify({
        ...DEFAULT_OPERATIONAL_CONFIG,
        aiProvider: { ...DEFAULT_OPERATIONAL_CONFIG.aiProvider, jobScoring },
      }),
    );
  }

  beforeAll(async () => {
    app = Fastify();
    home = mkdtempSync(join(tmpdir(), 'jobhunter-jobs-reevaluate-'));
    vi.stubEnv('HOME', home);
    vi.stubEnv('XDG_CONFIG_HOME', home);
    vi.stubEnv('AI_PROVIDER_API_KEY', 'sk-test-1234');
    vi.stubEnv('AI_PROVIDER_MODEL', 'gpt-4o');
    vi.stubEnv('OPENAI_MODEL', 'gpt-4o-mini');
    resetSecretsBackendForTest();
    configPath = resolvePlatformPaths(createDefaultPlatformAdapter()).config.file('config.json');
    // The POSTs below read config.json; refuse to aim them outside the throwaway HOME.
    expect(configPath.startsWith(home)).toBe(true);
    writeConfig(savedWith);

    const databasePath = join(home, 'jobhunter.sqlite');
    const setup = createDatabaseConnection(databasePath);
    try {
      runMigrations(setup, { migrationsFolder: resolveRepoRootForMigrations() });
      jobId = await insertJobScoredWith(createRepositories(setup), savedWith);
    } finally {
      setup.close();
    }

    client = new FakeAiProviderClient({
      error: new Error('The scoring response is not part of this test.'),
    });
    await registerJobsRoutes(app, {
      aiProviderClient: client,
      jobsDbOpener: async () => createDatabaseConnection(databasePath),
      rootLogger: pino({ level: 'silent' }),
    });
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
    resetSecretsBackendForTest();
    rmSync(home, { recursive: true, force: true });
  });

  it('sends no scoring request when the stored score was made with the saved model + effort', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/jobs/reevaluate',
      payload: { scope: 'default' },
    });

    expect(res.statusCode).toBe(200);
    const body = (await res.json()) as { plan: ReevaluationPlan };
    expect(body.plan.jobsToScore.map((entry) => entry.jobId)).toEqual([]);
    expect(client.getRequestCount()).toBe(0);
  });

  it('scores a stale job with the model + effort saved in the config, not with the environment', async () => {
    writeConfig(resavedWith);
    const requestsBefore = client.getRequestCount();

    const res = await app.inject({
      method: 'POST',
      url: '/api/jobs/reevaluate',
      payload: { scope: 'default' },
    });

    expect(res.statusCode).toBe(200);
    const body = (await res.json()) as { plan: ReevaluationPlan };
    expect(body.plan.jobsToScore.map((entry) => entry.jobId)).toEqual([`job_${jobId}`]);
    const sent = client.requests.slice(requestsBefore);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      model: resavedWith.model,
      reasoningEffort: resavedWith.reasoningEffort,
    });
  });
});

describe('job decision endpoints (#413)', () => {
  let app: FastifyInstance;
  let home: string;
  let jobId: number;
  let otherJobId: number;

  function insertJob(repositories: Repositories, sourceJobId: string): number {
    const rows = repositories.db
      .insert(schema.jobs)
      .values({
        sourceJobId,
        extractionStatus: 'complete',
        firstDiscoveryTimestamp: '2026-12-20T09:00:00.000Z',
        lastRediscoveryTimestamp: '2026-12-20T09:00:00.000Z',
        createdTimestamp: '2026-12-20T09:00:00.000Z',
        updatedTimestamp: '2026-12-20T09:00:00.000Z',
      })
      .returning({ id: schema.jobs.id })
      .all();
    const row = rows[0];
    if (row === undefined) throw new Error('insertJob: no row returned');
    return row.id;
  }

  beforeAll(async () => {
    app = Fastify();
    home = mkdtempSync(join(tmpdir(), 'jobhunter-job-decisions-'));
    const databasePath = join(home, 'jobhunter.sqlite');
    const setup = createDatabaseConnection(databasePath);
    try {
      runMigrations(setup, { migrationsFolder: resolveRepoRootForMigrations() });
      const repositories = createRepositories(setup);
      jobId = insertJob(repositories, '4100000001');
      otherJobId = insertJob(repositories, '4100000002');
    } finally {
      setup.close();
    }
    // No aiProviderClient and no API key: these routes must never need one.
    // The bare Fastify app gets the same error handler `buildServer` installs,
    // so thrown typed errors map to their documented HTTP statuses.
    app.setErrorHandler((error, _req, reply) => {
      reply.status(statusFor(error)).send(envelopeFor(error));
    });
    await registerJobsRoutes(app, {
      jobsDbOpener: async () => createDatabaseConnection(databasePath),
      rootLogger: pino({ level: 'silent' }),
    });
  });

  afterAll(async () => {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  });

  it('PUT /api/jobs/:id/decision sets a status and marks the job seen', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/jobs/job_${jobId}/decision`,
      payload: { status: 'saved' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      schemaVersion: number;
      decision: { jobId: number; status: string; note: string | null; seenAt: string };
    };
    expect(body.schemaVersion).toBe(1);
    expect(body.decision.jobId).toBe(jobId);
    expect(body.decision.status).toBe('saved');
    expect(body.decision.note).toBeNull();
    expect(typeof body.decision.seenAt).toBe('string');
  });

  it('PUT /api/jobs/:id/decision saves a note without touching the status', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/jobs/job_${jobId}/decision`,
      payload: { note: 'call back' },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { decision: { status: string; note: string } }).decision).toMatchObject({
      status: 'saved',
      note: 'call back',
    });
  });

  it.each([
    ['an empty body', {}],
    ['an unknown status', { status: 'bogus' }],
    ['an unknown key', { status: 'saved', junk: 1 }],
  ])('PUT /api/jobs/:id/decision answers 400 for %s', async (_label, payload) => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/jobs/job_${otherJobId}/decision`,
      payload,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('triage_invalid_input');
  });

  it('PUT /api/jobs/:id/decision answers 404 for an unknown job', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/jobs/job_999999/decision',
      payload: { status: 'saved' },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('triage_job_not_found');
  });

  it('PUT /api/jobs/:id/decision answers 400 for a malformed identifier', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/jobs/not-a-job/decision',
      payload: { status: 'saved' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('triage_invalid_identifier');
  });

  it('PUT /api/jobs/decisions applies a status to several jobs', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/jobs/decisions',
      payload: { jobIds: [jobId, otherJobId], status: 'hidden' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ schemaVersion: 1, updated: 2 });
    const seen = await app.inject({ method: 'POST', url: `/api/jobs/job_${jobId}/seen` });
    expect(seen.json().decision.status).toBe('hidden');
  });

  it('PUT /api/jobs/decisions writes nothing when one id is unknown', async () => {
    const fresh = await app.inject({
      method: 'PUT',
      url: '/api/jobs/decisions',
      payload: { jobIds: [jobId, 999999], status: 'applied' },
    });
    expect(fresh.statusCode).toBe(404);
    const check = await app.inject({ method: 'POST', url: `/api/jobs/job_${jobId}/seen` });
    expect(check.json().decision.status).toBe('hidden');
  });

  it('POST /api/jobs/:id/seen is idempotent', async () => {
    const first = await app.inject({ method: 'POST', url: `/api/jobs/job_${otherJobId}/seen` });
    const second = await app.inject({ method: 'POST', url: `/api/jobs/job_${otherJobId}/seen` });
    expect(first.statusCode).toBe(200);
    expect(second.json().decision.seenAt).toBe(first.json().decision.seenAt);
  });

  it('PUT /api/jobs/decisions counts a repeated id once', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/jobs/decisions',
      payload: { jobIds: [otherJobId, otherJobId], status: 'applied' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ schemaVersion: 1, updated: 1 });
  });

  it('PUT /api/jobs/decisions clears a status', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/jobs/decisions',
      payload: { jobIds: [jobId, otherJobId], status: null },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ schemaVersion: 1, updated: 2 });
    const check = await app.inject({ method: 'POST', url: `/api/jobs/job_${jobId}/seen` });
    expect(check.json().decision.status).toBeNull();
  });
});

describe('GET /api/jobs query parameters (#365)', () => {
  let app: FastifyInstance;
  let home: string;
  const acceptedJobIds: number[] = [];
  let hiddenJobId = 0;

  function insertJob(
    repositories: Repositories,
    seed: {
      readonly sourceJobId: string;
      readonly title: string;
      readonly company: string;
      readonly location: string;
      readonly discoveredAt: string;
    },
  ): number {
    const rows = repositories.db
      .insert(schema.jobs)
      .values({
        sourceJobId: seed.sourceJobId,
        extractionStatus: 'complete',
        firstDiscoveryTimestamp: seed.discoveredAt,
        lastRediscoveryTimestamp: seed.discoveredAt,
        title: seed.title,
        company: seed.company,
        location: seed.location,
        description: 'description',
        createdTimestamp: seed.discoveredAt,
        updatedTimestamp: seed.discoveredAt,
      })
      .returning({ id: schema.jobs.id })
      .all();
    const row = rows[0];
    if (row === undefined) throw new Error('insertJob: no row returned');
    return row.id;
  }

  beforeAll(async () => {
    app = Fastify();
    home = mkdtempSync(join(tmpdir(), 'jobhunter-jobs-list-'));
    const databasePath = join(home, 'jobhunter.sqlite');
    const setup = createDatabaseConnection(databasePath);
    try {
      runMigrations(setup, { migrationsFolder: resolveRepoRootForMigrations() });
      const repositories = createRepositories(setup);
      await ensureDefaultFilterConfig(repositories);
      const config = await repositories.filterConfigurations.findActive();
      if (config === null) throw new Error('no active filter configuration');

      const seeds = [
        {
          sourceJobId: '5100000001',
          title: 'Senior Engineer',
          company: 'Acme',
          location: 'Rotterdam',
          discoveredAt: '2026-08-01T09:00:00.000Z',
        },
        {
          sourceJobId: '5100000002',
          title: 'Platform Engineer',
          company: 'Beta',
          location: 'Berlin',
          discoveredAt: '2026-08-02T09:00:00.000Z',
        },
        {
          sourceJobId: '5100000003',
          title: 'Data Analyst',
          company: 'Gamma',
          location: 'Madrid',
          discoveredAt: '2026-08-03T09:00:00.000Z',
        },
      ];
      for (const seed of seeds) {
        const jobId = insertJob(repositories, seed);
        await repositories.filterResults.activateResult({
          jobId,
          filterConfigVersionId: config.id,
          filterConfigHash: config.contentHash,
          filterImplementationVersion: FILTER_IMPLEMENTATION_VERSION,
          fingerprint: `fp-${jobId}`,
          timestamp: seed.discoveredAt,
          overallOutcome: 'accepted',
          rulesEvaluated: [],
          rulesPassed: [],
          rulesFailed: [],
          rejectionReasons: [],
        });
        acceptedJobIds.push(jobId);
      }

      hiddenJobId = acceptedJobIds[0] ?? 0;
      repositories.db
        .insert(schema.jobDecisions)
        .values({
          jobId: hiddenJobId,
          status: 'hidden',
          note: null,
          seenAt: '2026-08-04T09:00:00.000Z',
          createdAt: '2026-08-04T09:00:00.000Z',
          updatedAt: '2026-08-04T09:00:00.000Z',
        })
        .run();
    } finally {
      setup.close();
    }
    // The bare Fastify app gets the same error handler `buildServer` installs,
    // so thrown typed errors map to their documented HTTP statuses.
    app.setErrorHandler((error, _req, reply) => {
      reply.status(statusFor(error)).send(envelopeFor(error));
    });
    await registerJobsRoutes(app, {
      jobsDbOpener: async () => createDatabaseConnection(databasePath),
      rootLogger: pino({ level: 'silent' }),
    });
  });

  afterAll(async () => {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  });

  it('answers the accepted view by default and hides the hidden jobs', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/jobs' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { state: string; total: number };
    expect(body.state).toBe('accepted');
    expect(body.total).toBe(2);
  });

  it('answers the offset and the total for a page', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/jobs?state=all&limit=1&page=2' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      limit: number;
      offset: number;
      total: number;
      returned: number;
    };
    expect(body.limit).toBe(1);
    expect(body.offset).toBe(1);
    expect(body.total).toBe(2);
    expect(body.returned).toBe(1);
  });

  it('filters by the search query', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/jobs?state=all&q=platform' });
    const body = res.json() as { jobs: { title: string }[] };
    expect(body.jobs).toHaveLength(1);
    expect(body.jobs[0]?.title).toBe('Platform Engineer');
  });

  it('orders by company when asked', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/jobs?state=all&sort=company' });
    const body = res.json() as { jobs: { company: string }[] };
    expect(body.jobs.map((job) => job.company)).toEqual(['Beta', 'Gamma']);
  });

  it('answers an empty list for a run that has no jobs', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/jobs?state=all&run=run_999' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { total: number; jobs: unknown[] };
    expect(body.total).toBe(0);
    expect(body.jobs).toEqual([]);
  });

  it('answers the hidden jobs for the hidden triage filter', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/jobs?state=all&triage=hidden' });
    const body = res.json() as { total: number; jobs: { id: string }[] };
    expect(body.total).toBe(1);
    expect(body.jobs[0]?.id).toBe(`job_${hiddenJobId}`);
  });

  it.each([
    ['a page below the first', '/api/jobs?page=0', 'jobs_list_invalid_page'],
    ['a page that is not a number', '/api/jobs?page=abc', 'jobs_list_invalid_page'],
    ['an unknown state', '/api/jobs?state=sideways', 'jobs_list_invalid_state'],
    ['an unknown sort', '/api/jobs?sort=sideways', 'jobs_list_invalid_sort'],
    ['an unknown triage filter', '/api/jobs?triage=maybe', 'jobs_list_invalid_triage'],
  ])('answers 400 for %s', async (_label, url, code) => {
    const res = await app.inject({ method: 'GET', url });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe(code);
  });
});
