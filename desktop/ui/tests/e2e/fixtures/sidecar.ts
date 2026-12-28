/**
 * Fixture sidecar for Playwright e2e specs.
 *
 * Boots on `FIXTURE_SIDECAR_PORT` (default 14231) and stubs every
 * `/api/*` endpoint the desktop UI touches. Backed by in-memory
 * state so mutation-and-query specs can assert the UI's cache
 * invalidation across routes.
 *
 * Launched by `desktop/ui/playwright.config.ts` as a Playwright
 * `webServer` so the Vite dev server's calls to `/api/*` resolve
 * against deterministic responses rather than failing with
 * "sidecar offline". Also runnable standalone via `pnpm e2e:sidecar`
 * for local debugging.
 */

import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import cors from '@fastify/cors';

const DEFAULT_PORT = 14231;
const LOG_FLUSH_INTERVAL_MS = 200;
const PIPELINE_RUN_TTL_MS = 60_000;

interface ProfileVersionRecord {
  readonly profileVersionId: number;
  readonly profileId: string;
  readonly status: 'draft' | 'approved' | 'rejected' | 'superseded';
  readonly active: boolean;
  readonly contentHash: string;
  readonly sourceIds: readonly number[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly approvedAt: string | null;
}

interface ProfileDetailRecord {
  readonly profile: Record<string, unknown>;
  readonly status: 'draft' | 'approved' | 'rejected' | 'superseded';
  readonly active: boolean;
  readonly contentHash: string;
  readonly extractionFingerprint: string;
  readonly warnings: readonly unknown[];
  readonly conflicts: readonly unknown[];
  readonly overrides: readonly unknown[];
  readonly revisions: readonly unknown[];
}

type TriageStatus = 'saved' | 'applied' | 'hidden';

interface JobDecisionState {
  status: TriageStatus | null;
  seen: boolean;
  hasNote: boolean;
}

interface JobRecord {
  readonly state: 'scored' | 'accepted' | 'rejected' | 'unscored' | 'partial';
  readonly id: string;
  readonly internalId: number;
  readonly sourceJobId: string;
  readonly title: string;
  readonly company: string;
  readonly location: string;
  readonly overallScore?: number;
  readonly firstDiscoveredAt: string;
  readonly description?: string;
  decision: JobDecisionState;
}

interface RunRecord {
  readonly id: string;
  readonly internalId: number;
  readonly startTimestamp: string;
  readonly endTimestamp: string | null;
  readonly status:
    'running' | 'cancelling' | 'completed' | 'completed_with_errors' | 'failed' | 'cancelled';
  readonly searchesAttempted: number;
  readonly jobsDiscovered: number;
  readonly jobsScored: number;
  readonly errorSummary: string;
}

type RunStatus = RunRecord['status'];

interface ActivePipelineRun {
  readonly runId: string;
  readonly controller: { aborted: boolean };
  readonly logs: string[];
  /** Structured progress frames, drained over SSE like logs. */
  progress: unknown[];
  timer: NodeJS.Timeout | null;
  status: 'running' | 'cancelled' | 'done' | 'failed';
  result?: unknown;
}

interface AppState {
  profiles: Map<string, ProfileVersionRecord>;
  profileDetails: Map<string, ProfileDetailRecord>;
  jobs: readonly JobRecord[];
  runs: Map<string, RunRecord>;
  pipelineRuns: Map<string, ActivePipelineRun>;
  config: Record<string, unknown>;
}

const TIMESTAMP = '2026-01-01T00:00:00.000Z';

const BASE_CONFIG = {
  version: 1,
  search: {
    searchQueries: ['Frontend developer'],
    locations: [{ name: 'Amsterdam Area', geoId: '90010383' }],
    datePosted: 86400,
    workplaceTypes: ['1', '2', '3'],
  },
  aiProvider: {
    profileExtraction: { model: 'gpt-5.6-sol', reasoningEffort: 'medium' },
    jobScoring: { model: 'gpt-5.6-sol', reasoningEffort: 'medium', concurrency: 3 },
    refusalDetection: {
      refusalMarkers: [
        "I can't",
        'I cannot',
        'as an AI',
        "I'm not able to",
        "I'm unable to",
        "I won't",
        'As a language model',
      ],
      flagEmptyBodies: true,
    },
  },
  scraper: {
    timeouts: {
      navigationMs: 30000,
      initialResultsMs: 20000,
      detailPanelMs: 10000,
      dedicatedPageMs: 20000,
      overlayDismissalMs: 5000,
    },
    maxNoProgressAttempts: 3,
  },
  output: { runTopN: 20 },
  logging: { level: 'info', prettyTerminal: true },
  diagnostics: {
    onScraperError: {
      screenshot: true,
      currentUrl: true,
      stackTrace: true,
      playwrightTrace: false,
      htmlSnapshot: false,
    },
  },
} as const;

function fullProfileJson(id: string, status: string): Record<string, unknown> {
  const emptyDerived = {
    generatedValue: null,
    overrideActive: false,
    overrideValue: null,
    effectiveValue: null,
    generatedAt: null,
    overriddenAt: null,
  };
  const emptyDerivedList = { ...emptyDerived, generatedValue: [], effectiveValue: [] };
  return {
    schemaVersion: 1,
    id,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    contentHash: `hash_${id}`,
    sourceIds: ['source_1'],
    basics: {
      fullName: status === 'approved' ? 'Active Profile' : 'Draft Profile',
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
      likelySeniority: emptyDerived,
      primaryRoles: emptyDerivedList,
      primaryDomains: emptyDerivedList,
      strongestSkills: emptyDerivedList,
    },
  };
}

function seedProfiles(): {
  profiles: Map<string, ProfileVersionRecord>;
  details: Map<string, ProfileDetailRecord>;
} {
  const profiles = new Map<string, ProfileVersionRecord>();
  const details = new Map<string, ProfileDetailRecord>();
  // Two drafts so approve + reject tests can both target a draft
  // when run sequentially against the shared fixture process.
  const seeds: readonly { id: string; status: ProfileVersionRecord['status']; active: boolean }[] =
    [
      { id: 'prof_seed_1', status: 'draft', active: false },
      { id: 'prof_seed_2', status: 'approved', active: true },
      { id: 'prof_seed_3', status: 'draft', active: false },
      // Extraction-shaped id (post-process mints `profile_<hex>`): the
      // UI addresses versions as `profile_<int>`, so the fixture must
      // resolve both forms or hex-id drafts 404 like the real sidecar
      // would if handed the raw JSON id.
      { id: 'profile_ab12cd34ef56', status: 'draft', active: false },
    ];
  for (const [i, s] of seeds.entries()) {
    profiles.set(s.id, {
      profileId: s.id,
      profileVersionId: i + 1,
      status: s.status,
      active: s.active,
      contentHash: `hash_${s.id}`,
      sourceIds: [1],
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      approvedAt: s.status === 'approved' ? TIMESTAMP : null,
    });
    details.set(s.id, {
      profile: fullProfileJson(s.id, s.status),
      status: s.status,
      active: s.active,
      contentHash: `hash_${s.id}`,
      extractionFingerprint: `fp_${s.id}`,
      warnings: [],
      conflicts: [],
      overrides: [],
      revisions: [],
    });
  }
  return { profiles, details };
}

function seedJobs(): readonly JobRecord[] {
  const unseen: JobDecisionState = { status: null, seen: false, hasNote: false };
  const seen: JobDecisionState = { status: null, seen: true, hasNote: false };
  return [
    {
      state: 'scored',
      id: 'job_1',
      internalId: 1,
      sourceJobId: 'li_001',
      title: 'Staff Backend Engineer',
      company: 'Acme',
      location: 'Remote',
      overallScore: 91,
      firstDiscoveredAt: '2026-01-01T00:00:00.000Z',
      decision: { ...seen },
    },
    {
      state: 'scored',
      id: 'job_2',
      internalId: 2,
      sourceJobId: 'li_002',
      title: 'Senior Platform Engineer',
      company: 'Globex',
      location: 'Berlin',
      overallScore: 84,
      firstDiscoveredAt: '2026-01-02T00:00:00.000Z',
      decision: { ...seen },
    },
    {
      state: 'scored',
      id: 'job_3',
      internalId: 3,
      sourceJobId: 'li_003',
      title: 'Tech Lead, Data Infra',
      company: 'Initech',
      location: 'NYC',
      overallScore: 77,
      firstDiscoveredAt: '2026-01-03T00:00:00.000Z',
      decision: { ...seen },
    },
    {
      state: 'accepted',
      id: 'job_4',
      internalId: 4,
      sourceJobId: 'li_004',
      title: 'Principal SRE',
      company: 'Hooli',
      location: 'Remote',
      firstDiscoveredAt: '2026-01-04T00:00:00.000Z',
      description:
        'We run a large fleet of services. Responsibilities Own the reliability roadmap. Requirements Kubernetes, Terraform and Go. • On-call rotation • Incident reviews',
      decision: { ...unseen },
    },
    {
      state: 'rejected',
      id: 'job_5',
      internalId: 5,
      sourceJobId: 'li_005',
      title: 'Junior QA Engineer',
      company: 'Soylent',
      location: 'Remote',
      firstDiscoveredAt: '2026-01-05T00:00:00.000Z',
      decision: { ...unseen },
    },
    {
      state: 'unscored',
      id: 'job_6',
      internalId: 6,
      sourceJobId: 'li_006',
      title: 'Engineering Manager',
      company: 'Massive Dynamic',
      location: 'Boston',
      firstDiscoveredAt: '2026-01-06T00:00:00.000Z',
      decision: { ...unseen },
    },
    {
      state: 'accepted',
      id: 'job_7',
      internalId: 7,
      sourceJobId: 'li_007',
      title: 'Platform Engineer',
      company: 'Globex',
      location: 'Berlin',
      firstDiscoveredAt: '2026-01-07T00:00:00.000Z',
      description: 'Build the internal developer platform. Requirements Go and Kubernetes.',
      decision: { ...unseen },
    },
    {
      state: 'accepted',
      id: 'job_9',
      internalId: 9,
      sourceJobId: 'li_009',
      title: 'Hidden Staff Engineer',
      company: 'Hooli',
      location: 'Remote',
      firstDiscoveredAt: '2026-01-09T00:00:00.000Z',
      decision: { status: 'hidden', seen: true, hasNote: false },
    },
    {
      state: 'partial',
      id: 'job_8',
      internalId: 8,
      sourceJobId: 'li_008',
      title: 'Partial Engineer',
      company: 'Initech',
      location: 'NYC',
      firstDiscoveredAt: '2026-01-08T00:00:00.000Z',
      decision: { ...unseen },
    },
  ];
}

/** One row of `GET /api/jobs`, in the shape the sidecar answers for its state. */
function toListRow(job: JobRecord): Record<string, unknown> {
  const score = job.overallScore ?? null;
  const common = {
    id: job.id,
    internalId: job.internalId,
    sourceJobId: job.sourceJobId,
    score,
    displayScore: score === null ? null : score.toFixed(1),
    decision: { ...job.decision },
    extraction: job.state === 'partial' ? 'partial' : 'complete',
  };
  switch (job.state) {
    case 'scored':
      return {
        state: 'scored',
        ...common,
        title: job.title,
        company: job.company,
        location: job.location,
        overallScore: score,
        displayScore: (score ?? 0).toFixed(1),
        firstDiscoveredAt: job.firstDiscoveredAt,
      };
    case 'accepted':
      return {
        state: 'accepted',
        ...common,
        title: job.title,
        company: job.company,
        location: job.location,
        scoreStatus: score === null ? '—' : 'complete',
        filteredAt: job.firstDiscoveredAt,
        firstDiscoveredAt: job.firstDiscoveredAt,
      };
    case 'rejected':
      return {
        state: 'rejected',
        ...common,
        title: job.title,
        company: job.company,
        location: job.location,
        scoreStatus: 'skipped',
        rejectionReason: 'excluded_company:Soylent',
        rejectionReasons: ['excluded_company:Soylent'],
        filteredAt: job.firstDiscoveredAt,
        firstDiscoveredAt: job.firstDiscoveredAt,
      };
    case 'unscored':
      return {
        state: 'unscored',
        ...common,
        title: job.title,
        company: job.company,
        location: job.location,
        scoringStatus: 'pending',
        lastAttemptAt: null,
        firstDiscoveredAt: job.firstDiscoveredAt,
      };
    case 'partial':
      return {
        state: 'partial',
        ...common,
        linkedinJobId: job.sourceJobId,
        availableTitle: job.title,
        missingFields: ['description'],
        errorCode: 'partial_extraction',
        discoveredAt: job.firstDiscoveredAt,
      };
  }
}

/** The filter verdict a seeded job carries; a partial job was never filtered. */
function filterOutcomeOf(job: JobRecord): 'accepted' | 'rejected' | 'error' | null {
  if (job.state === 'rejected') return 'rejected';
  if (job.state === 'partial') return null;
  return 'accepted';
}

function rulesOf(job: JobRecord): readonly Record<string, unknown>[] {
  if (job.state === 'rejected') {
    return [
      {
        ruleId: 'excluded-companies',
        field: 'company',
        outcome: 'failed',
        reason: `excluded_company:${job.company}`,
        details: { matchedEntry: job.company },
      },
    ];
  }
  if (job.state === 'partial') return [];
  return [
    {
      ruleId: 'excluded-companies',
      field: 'company',
      outcome: 'passed',
      reason: 'company_not_excluded',
      details: {},
    },
    {
      ruleId: 'max-seniority',
      field: 'seniority',
      outcome: 'abstained',
      reason: 'seniority_unknown',
      details: {},
    },
  ];
}

/** One `GET /api/jobs/:id` payload, in the shape the sidecar answers. */
function toShowPayload(job: JobRecord): Record<string, unknown> {
  const scored = job.overallScore !== undefined;
  return {
    schemaVersion: 1,
    id: job.id,
    internalId: job.internalId,
    sourceJobId: job.sourceJobId,
    linkedinUrl: `https://www.linkedin.com/jobs/view/${job.sourceJobId}`,
    title: job.title,
    company: job.company,
    location: job.location,
    description: job.description ?? null,
    extractionStatus: job.state === 'partial' ? 'partial' : 'complete',
    successfulMethod: 'search_detail_panel',
    discoveryHistory: [],
    currentFilter: {
      outcome: filterOutcomeOf(job),
      fingerprint: `fp_${job.id}`,
      rejectionReasons: job.state === 'rejected' ? [`excluded_company:${job.company}`] : [],
      filteredAt: job.state === 'partial' ? null : job.firstDiscoveredAt,
      hasHistory: job.state !== 'partial',
      configVersionId: 1,
      rules: rulesOf(job),
    },
    currentScore: {
      overallScore: job.overallScore ?? null,
      displayScore: job.overallScore === undefined ? null : job.overallScore.toFixed(1),
      categoryScores: scored
        ? [{ category: 'technicalSkills', score: 88, explanation: 'Strong TypeScript match.' }]
        : [],
      explanation: scored ? 'Good overall match.' : null,
      matches: scored ? ['TypeScript'] : [],
      gaps: [],
      concerns: [],
      inferredSeniority: scored ? 'senior' : null,
      recommendationSummary: scored ? 'Worth a call.' : null,
      timestamp: scored ? job.firstDiscoveredAt : null,
      hasHistory: scored,
      success: scored,
      errorCode: null,
      model: scored ? 'gpt-5.6-sol' : null,
      reasoningEffort: scored ? 'medium' : null,
      promptVersion: scored ? 'prompt-v1' : null,
      rubricVersion: scored ? 'rubric-v1' : null,
    },
    decision: {
      status: job.decision.status,
      note: job.decision.hasNote ? 'A note' : null,
      seenAt: job.decision.seen ? TIMESTAMP : null,
      updatedAt: job.decision.seen ? TIMESTAMP : null,
    },
    timestamps: {
      firstDiscoveredAt: job.firstDiscoveredAt,
      lastRediscoveryAt: job.firstDiscoveredAt,
      lastExtractionAttemptAt: job.firstDiscoveredAt,
      createdAt: job.firstDiscoveredAt,
      updatedAt: job.firstDiscoveredAt,
    },
  };
}

/** One `GET /api/jobs/:id/history` payload; a scored job has more than the current row. */
function toHistoryPayload(job: JobRecord): Record<string, unknown> {
  const scored = job.overallScore !== undefined;
  const outcome = filterOutcomeOf(job);
  if (outcome === null) return { schemaVersion: 1, filterResults: [], scoreResults: [] };

  return {
    schemaVersion: 1,
    filterResults: [
      {
        id: job.internalId * 10 + 2,
        timestamp: job.firstDiscoveredAt,
        outcome,
        configVersionId: 1,
        active: true,
        rejectionReasons: [],
      },
      {
        id: job.internalId * 10 + 1,
        timestamp: '2025-12-01T00:00:00.000Z',
        outcome: 'rejected',
        configVersionId: 1,
        active: false,
        rejectionReasons: ['excluded_company:Globex'],
      },
    ],
    scoreResults: scored
      ? [
          {
            id: job.internalId * 10 + 4,
            timestamp: job.firstDiscoveredAt,
            overallScore: job.overallScore,
            success: true,
            errorCode: null,
            active: true,
            model: 'gpt-5.6-sol',
            reasoningEffort: 'medium',
            usage: { promptTokens: 4120, completionTokens: 380 },
          },
          {
            id: job.internalId * 10 + 3,
            timestamp: '2025-12-01T00:00:00.000Z',
            overallScore: 60,
            success: true,
            errorCode: null,
            active: false,
            model: 'gpt-5.6-sol',
            reasoningEffort: 'low',
            usage: null,
          },
        ]
      : [],
  };
}

const REEVALUATE_SCORING_PLAN = {
  schemaVersion: 1,
  runId: 0,
  searchExecutionId: 0,
  jobsDiscovered: 1,
  jobsAccepted: 1,
  scoresReused: 0,
  newAiProviderRequests: 1,
  skippedScoringCategories: [],
  scoringConcurrency: 1,
  perJob: [
    {
      jobId: 7,
      sourceJobId: 'li_007',
      kind: 'complete',
      isEligible: true,
      estimatedInputBytes: 50_000,
      reason: null,
    },
  ],
};

function sortJobs(jobs: readonly JobRecord[], sort: string | undefined): JobRecord[] {
  const rows = [...jobs];
  switch (sort) {
    case 'oldest':
      return rows.sort((a, b) => a.firstDiscoveredAt.localeCompare(b.firstDiscoveredAt));
    case 'company':
      return rows.sort((a, b) => a.company.toLowerCase().localeCompare(b.company.toLowerCase()));
    case 'score':
      return rows.sort((a, b) => (b.overallScore ?? -1) - (a.overallScore ?? -1));
    default:
      return rows.sort((a, b) => b.firstDiscoveredAt.localeCompare(a.firstDiscoveredAt));
  }
}

function resolveJob(jobs: readonly JobRecord[], id: string): JobRecord | undefined {
  return jobs.find((job) => job.id === id) ?? jobs.find((job) => `job_${job.internalId}` === id);
}

function decisionPayload(job: JobRecord): Record<string, unknown> {
  return {
    jobId: job.internalId,
    status: job.decision.status,
    note: job.decision.hasNote ? 'A note' : null,
    seenAt: job.decision.seen ? TIMESTAMP : null,
    updatedAt: TIMESTAMP,
  };
}

function seedRuns(): Map<string, RunRecord> {
  const runs = new Map<string, RunRecord>();
  runs.set('run_seed_1', {
    id: 'run_seed_1',
    internalId: 1,
    startTimestamp: TIMESTAMP,
    endTimestamp: TIMESTAMP,
    status: 'completed',
    searchesAttempted: 4,
    jobsDiscovered: 12,
    jobsScored: 9,
    errorSummary: 'none',
  });
  return runs;
}

function createInitialState(): AppState {
  return {
    ...(() => {
      const { profiles, details } = seedProfiles();
      return { profiles, profileDetails: details };
    })(),
    jobs: seedJobs(),
    runs: seedRuns(),
    pipelineRuns: new Map(),
    config: structuredClone(BASE_CONFIG),
  };
}

function filterJobs(jobs: readonly JobRecord[], requested: string): readonly JobRecord[] {
  if (requested === 'all') return jobs;
  return jobs.filter((job) => job.state === requested);
}

function isSubsetPatch(patch: unknown): patch is Record<string, unknown> {
  return typeof patch === 'object' && patch !== null && !Array.isArray(patch);
}

function deepMerge(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    const existing = out[k];
    if (isSubsetPatch(v) && isSubsetPatch(existing)) {
      out[k] = deepMerge(existing, v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function sseWrite(replyRaw: NodeJS.WritableStream, event: string, data: unknown): void {
  const payload = typeof data === 'string' ? data : JSON.stringify(data);
  replyRaw.write(`event: ${event}\ndata: ${payload}\n\n`);
}

function transitionRun(
  run: ActivePipelineRun,
  status: ActivePipelineRun['status'],
  result?: unknown,
): void {
  run.status = status;
  if (result !== undefined) run.result = result;
}

function abortAllRuns(state: AppState): number {
  let count = 0;
  for (const run of state.pipelineRuns.values()) {
    if (run.status === 'running') {
      run.controller.aborted = true;
      count += 1;
    }
  }
  return count;
}

export async function buildFixtureSidecar(
  state: AppState = createInitialState(),
): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });

  await app.register(cors, {
    origin: /^(http:\/\/(localhost|127\.0\.0\.1)(:\d+)?|tauri:\/\/localhost)$/,
    credentials: true,
    // The desktop UI issues PATCH on /api/config, PUT on the triage decision
    // routes and POST on every other mutation route; @fastify/cors only allows
    // GET/HEAD/POST by default, so the preflight for the others would 204
    // without `access-control-allow-methods` and the browser would block the
    // request.
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.get('/api/health', async () => ({ schemaVersion: 1, status: 'ok' as const }));

  // Specs that mutate triage state re-seed before each test, so one failure
  // cannot cascade into the next.
  app.post('/api/__reset', async () => {
    state.jobs = seedJobs();
    return { schemaVersion: 1, reset: true as const };
  });

  app.get('/api/paths', async () => ({
    schemaVersion: 1,
    paths: {
      config: '/tmp/jobhunter/config',
      data: '/tmp/jobhunter/data',
      logs: '/tmp/jobhunter/logs',
      diagnostics: '/tmp/jobhunter/diagnostics',
      cache: '/tmp/jobhunter/cache',
      profileSources: '/tmp/jobhunter/profile-sources',
    },
  }));

  app.get('/api/config', async () => ({ schemaVersion: 1, config: state.config }));

  app.patch<{ Body: { patch?: unknown } }>('/api/config', async (req) => {
    const patch = req.body?.patch;
    if (!isSubsetPatch(patch)) {
      throw new Error('config patch must be an object');
    }
    state.config = deepMerge(state.config as Record<string, unknown>, patch);
    return { schemaVersion: 1, config: state.config };
  });

  app.post('/api/config/validate', async () => ({ schemaVersion: 1, valid: true as const }));

  app.get('/api/ai-provider/models', async () => ({
    schemaVersion: 1,
    configured: true as const,
    models: ['e2e-mini', 'e2e-sol'],
  }));

  const resolveProfile = (id: string): ProfileVersionRecord | undefined =>
    state.profiles.get(id) ??
    [...state.profiles.values()].find((p) => `profile_${p.profileVersionId}` === id);

  app.get('/api/profile', async () => ({
    schemaVersion: 1,
    profiles: [...state.profiles.values()].sort((a, b) => b.profileVersionId - a.profileVersionId),
  }));

  app.get('/api/profile/sources', async () => ({
    schemaVersion: 1,
    sources: [],
  }));

  app.get('/api/secrets/api-key', async () => ({
    schemaVersion: 1,
    configured: true,
    source: 'stored',
    masked: 'sk-…test',
    legacyFilePresent: false,
    backend: 'file',
  }));

  app.get<{ Params: { id: string } }>('/api/profile/:id', async (req, reply) => {
    const record = resolveProfile(req.params.id);
    const detail = record !== undefined ? state.profileDetails.get(record.profileId) : undefined;
    if (detail === undefined) {
      reply.status(404);
      return {
        schemaVersion: 1,
        error: { code: 'profile_not_found', message: `No profile with id ${req.params.id}` },
      };
    }
    return { schemaVersion: 1, ...detail };
  });

  app.post('/api/profile/import', async () => ({
    schemaVersion: 1,
    status: 'imported',
    importedSources: 0,
  }));

  app.post<{ Params: { id: string } }>('/api/profile/:id/approve', async (req, reply) => {
    const profile = resolveProfile(req.params.id);
    if (profile === undefined) {
      reply.status(404);
      return {
        schemaVersion: 1,
        error: { code: 'profile_not_found', message: `No profile with id ${req.params.id}` },
      };
    }
    if (profile.status !== 'draft') {
      reply.status(409);
      return {
        schemaVersion: 1,
        error: {
          code: 'invalid_profile_state',
          message: `Profile is ${profile.status}, not draft`,
        },
      };
    }
    let superseded: number | null = null;
    for (const [k, p] of state.profiles) {
      if (p.active && p.status === 'approved') {
        state.profiles.set(k, { ...p, status: 'superseded', active: false });
        superseded = p.profileVersionId;
      }
    }
    const updated: ProfileVersionRecord = {
      ...profile,
      status: 'approved',
      active: true,
      approvedAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
    };
    state.profiles.set(profile.profileId, updated);
    const detail = state.profileDetails.get(profile.profileId);
    if (detail !== undefined) {
      state.profileDetails.set(profile.profileId, {
        ...detail,
        status: 'approved',
        active: true,
      });
    }
    return {
      schemaVersion: 1,
      approvedProfileVersionId: updated.profileVersionId,
      supersededProfileVersionId: superseded,
      invalidatedFilterResults: 0,
      remainingWarnings: 0,
    };
  });

  app.post<{ Params: { id: string } }>('/api/profile/:id/reject', async (req, reply) => {
    const profile = resolveProfile(req.params.id);
    if (profile === undefined) {
      reply.status(404);
      return {
        schemaVersion: 1,
        error: { code: 'profile_not_found', message: `No profile with id ${req.params.id}` },
      };
    }
    if (profile.status !== 'draft') {
      reply.status(409);
      return {
        schemaVersion: 1,
        error: {
          code: 'invalid_profile_state',
          message: `Profile is ${profile.status}, not draft`,
        },
      };
    }
    const updated: ProfileVersionRecord = {
      ...profile,
      status: 'rejected',
      updatedAt: TIMESTAMP,
    };
    state.profiles.set(profile.profileId, updated);
    const detail = state.profileDetails.get(profile.profileId);
    if (detail !== undefined) {
      state.profileDetails.set(profile.profileId, { ...detail, status: 'rejected' });
    }
    return {
      schemaVersion: 1,
      rejectedProfileVersionId: updated.profileVersionId,
    };
  });

  app.get<{
    Querystring: {
      state?: string;
      limit?: string;
      page?: string;
      q?: string;
      sort?: string;
      triage?: string;
      run?: string;
      minScore?: string;
    };
  }>('/api/jobs', async (req) => {
    const query = req.query;
    const requested = query.state ?? 'accepted';
    const limit =
      query.limit !== undefined && Number.isFinite(Number(query.limit)) ? Number(query.limit) : 50;
    const page = query.page === undefined ? 1 : Number(query.page);
    const offset = Number.isInteger(page) && page >= 1 ? (page - 1) * limit : 0;

    let rows = filterJobs(state.jobs, requested);
    if (query.run !== undefined) rows = [];
    rows = rows.filter((job) => {
      switch (query.triage) {
        case 'hidden':
        case 'saved':
        case 'applied':
          return job.decision.status === query.triage;
        case 'new':
          return !job.decision.seen;
        default:
          return job.decision.status !== 'hidden';
      }
    });
    const needle = query.q?.trim().toLowerCase();
    if (needle !== undefined && needle !== '') {
      rows = rows.filter((job) =>
        `${job.title} ${job.company} ${job.location}`.toLowerCase().includes(needle),
      );
    }
    if (query.minScore !== undefined && requested === 'scored') {
      const minimum = Number(query.minScore);
      if (Number.isFinite(minimum)) {
        rows = rows.filter((job) => (job.overallScore ?? -1) >= minimum);
      }
    }

    const sorted = sortJobs(rows, query.sort);
    const pageRows = sorted.slice(offset, offset + limit);
    return {
      schemaVersion: 1,
      state: requested,
      limit,
      offset,
      total: sorted.length,
      returned: pageRows.length,
      jobs: pageRows.map(toListRow),
    };
  });

  app.put<{ Params: { id: string }; Body: { status?: TriageStatus | null; note?: string | null } }>(
    '/api/jobs/:id/decision',
    async (req, reply) => {
      const job = resolveJob(state.jobs, req.params.id);
      if (job === undefined) {
        reply.status(404);
        return {
          schemaVersion: 1,
          error: { code: 'triage_job_not_found', message: `No job with id ${req.params.id}` },
        };
      }
      const { status, note } = req.body ?? {};
      job.decision = {
        status: status === undefined ? job.decision.status : status,
        seen: true,
        hasNote: note === undefined ? job.decision.hasNote : note !== null && note !== '',
      };
      return { schemaVersion: 1, decision: decisionPayload(job) };
    },
  );

  app.put<{ Body: { jobIds: number[]; status: TriageStatus | null } }>(
    '/api/jobs/decisions',
    async (req) => {
      const ids = new Set(req.body?.jobIds ?? []);
      let updated = 0;
      for (const job of state.jobs) {
        if (!ids.has(job.internalId)) continue;
        job.decision = {
          status: req.body.status ?? null,
          seen: true,
          hasNote: job.decision.hasNote,
        };
        updated += 1;
      }
      return { schemaVersion: 1, updated };
    },
  );

  app.post<{ Params: { id: string } }>('/api/jobs/:id/seen', async (req, reply) => {
    const job = resolveJob(state.jobs, req.params.id);
    if (job === undefined) {
      reply.status(404);
      return {
        schemaVersion: 1,
        error: { code: 'triage_job_not_found', message: `No job with id ${req.params.id}` },
      };
    }
    job.decision = { ...job.decision, seen: true };
    return { schemaVersion: 1, decision: decisionPayload(job) };
  });

  app.get<{ Params: { id: string } }>('/api/jobs/:id', async (req, reply) => {
    const job = resolveJob(state.jobs, req.params.id);
    if (job === undefined) {
      // Mirrors the real sidecar: `InspectionNotFoundError` maps to 400.
      reply.status(400);
      return {
        schemaVersion: 1,
        error: { code: 'jobs_show_not_found', message: `No job found for ${req.params.id}` },
      };
    }
    return toShowPayload(job);
  });

  app.get<{ Params: { id: string } }>('/api/jobs/:id/history', async (req, reply) => {
    const job = resolveJob(state.jobs, req.params.id);
    if (job === undefined) {
      reply.status(400);
      return {
        schemaVersion: 1,
        error: { code: 'jobs_show_not_found', message: `No job found for ${req.params.id}` },
      };
    }
    return toHistoryPayload(job);
  });

  app.post<{
    Body: { scope?: string; jobId?: number; dryRun?: boolean; confirmScoring?: boolean };
  }>('/api/jobs/reevaluate', async (req) => {
    const dryRun = req.body?.dryRun === true;
    const entry = {
      jobId: `job_${req.body?.jobId ?? 7}`,
      internalId: req.body?.jobId ?? 7,
      sourceJobId: 'li_007',
      action: dryRun ? 'would-rerun' : 'reran',
      fingerprint: 'fp_reevaluate',
      scoreInvalidated: false,
    };
    return {
      schemaVersion: 1,
      plan: {
        schemaVersion: 2,
        scope: req.body?.scope ?? 'job',
        dryRun,
        jobId: req.body?.jobId === undefined ? null : `job_${req.body.jobId}`,
        filtersToReevaluate: [entry],
        jobsToScore: [entry],
        skipped: [],
        scoringPlan: REEVALUATE_SCORING_PLAN,
        jobScoring: { model: 'gpt-5.6-sol', reasoningEffort: 'medium' },
        totals: {
          filtersRerun: 1,
          scoresRerun: 1,
          scoresInvalidated: 0,
          scoresFailed: 0,
          skipped: 0,
          scoringDeclinedByUser: false,
        },
      },
    };
  });

  app.get<{ Querystring: { limit?: string } }>('/api/runs', async (req) => {
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : 20;
    const rows = [...state.runs.values()].slice(0, Number.isFinite(limit) ? limit : 20);
    return {
      schemaVersion: 1,
      limit: Number.isFinite(limit) ? limit : 20,
      returned: rows.length,
      runs: rows,
    };
  });

  app.get<{ Params: { id: string } }>('/api/runs/:id', async (req, reply) => {
    const run = state.runs.get(req.params.id);
    if (run === undefined) {
      reply.status(404);
      return {
        schemaVersion: 1,
        error: { code: 'run_not_found', message: `No run with id ${req.params.id}` },
      };
    }
    return {
      schemaVersion: 1,
      id: run.id,
      internalId: run.internalId,
      status: run.status,
      startTimestamp: run.startTimestamp,
      endTimestamp: run.endTimestamp,
      configuration: {
        snapshotJson: {},
        schemaVersion: 1,
        hash: 'h',
        applicationVersion: '0.1.0-fixture',
      },
      profileVersionId: 1,
      filterConfigVersionId: 1,
      searchExecutions: [],
      jobCounts: { complete: run.jobsDiscovered, partial: 0, failed: 0, total: run.jobsDiscovered },
      filterCounts: { accepted: run.jobsScored, rejected: 0, errors: 0 },
      scoreCounts: { scored: run.jobsScored, reused: 0, errors: 0 },
      reusedResults: { jobsReused: 0 },
      errors: { searchErrors: [], extractionFailures: 0, filterErrors: 0, scoringErrors: 0 },
      cancellationState: { isCancelled: run.status === 'cancelled', reason: null },
      diagnosticReferences: [],
    };
  });

  app.post('/api/pipeline/run', async () => {
    const runId = randomUUID();
    const run: ActivePipelineRun = {
      runId,
      controller: { aborted: false },
      logs: [],
      progress: [
        { type: 'run_start', runId: 1, searchesPlanned: 1 },
        {
          type: 'stats',
          runId: 1,
          counters: {
            searchesAttempted: 1,
            searchesCompleted: 0,
            jobsDiscovered: 0,
            newCompleteJobs: 0,
            failedExtractions: 0,
            jobsAccepted: 0,
            jobsRejected: 0,
            filterErrors: 0,
            jobsScored: 0,
            scoresReused: 0,
            scoringErrors: 0,
            promptTokens: 0,
            completionTokens: 0,
          },
        },
      ],
      timer: null,
      status: 'running',
    };
    state.pipelineRuns.set(runId, run);

    // Emit log lines on a short interval so the LogPane renders them
    // before the terminal event. Heartbeats and terminal transitions
    // follow the production sidecar's cadence.
    const tick = (): void => {
      if (run.controller.aborted || run.status !== 'running') return;
      run.logs.push(`[info] pipeline tick ${run.logs.length + 1}`);
    };
    tick();
    setTimeout(tick, LOG_FLUSH_INTERVAL_MS);
    setTimeout(tick, LOG_FLUSH_INTERVAL_MS * 2);

    // Schedule the terminal transition. A 2-second window is enough
    // for the UI to render at least one log line and observe the
    // running status before the done event arrives.
    run.timer = setTimeout(() => {
      if (run.status !== 'running') return;
      run.progress.push({
        type: 'scoring_plan',
        runId: 1,
        jobsDiscovered: 0,
        newAiProviderRequests: 0,
      });
      const completedAt = TIMESTAMP;
      const finalStatus: RunStatus = run.controller.aborted ? 'cancelled' : 'completed';
      const summary = {
        schemaVersion: 1,
        runId: 1,
        status: run.controller.aborted ? 'cancelled' : 'completed',
        startTimestamp: TIMESTAMP,
        endTimestamp: completedAt,
        searchesPlanned: 1,
        searchesAttempted: 1,
        searchesCompleted: 1,
        searchErrors: [],
        jobsDiscovered: 0,
        newCompleteJobs: 0,
        existingCompleteJobsSkipped: 0,
        existingPartialJobsSkipped: 0,
        newPartialJobs: 0,
        failedExtractions: 0,
        jobsAccepted: 0,
        jobsRejected: 0,
        filterErrors: 0,
        jobsScored: 0,
        scoresReused: 0,
        scoringErrors: 0,
        scoringDeclinedByUser: false,
        cancellationReason: run.controller.aborted ? 'user_cancelled' : null,
      };
      transitionRun(run, run.controller.aborted ? 'cancelled' : 'done', {
        summary,
        scoringPlan: null,
        topN: [],
      });
      // Persist the run so /runs lists it after invalidation.
      state.runs.set(`run_${run.runId.slice(0, 8)}`, {
        id: `run_${run.runId.slice(0, 8)}`,
        internalId: state.runs.size + 1,
        startTimestamp: TIMESTAMP,
        endTimestamp: completedAt,
        status: finalStatus,
        searchesAttempted: 1,
        jobsDiscovered: 0,
        jobsScored: 0,
        errorSummary: 'none',
      });
      setTimeout(() => state.pipelineRuns.delete(run.runId), PIPELINE_RUN_TTL_MS);
    }, 1_500);

    return { schemaVersion: 1, runId };
  });

  app.post<{ Params: { runId: string } }>('/api/pipeline/:runId/cancel', async (req, reply) => {
    const run = state.pipelineRuns.get(req.params.runId);
    if (run === undefined) {
      reply.status(404);
      return {
        schemaVersion: 1,
        error: { code: 'pipeline_run_not_found', message: `No run with id ${req.params.runId}` },
      };
    }
    run.controller.aborted = true;
    run.status = 'cancelled';
    if (run.timer !== null) clearTimeout(run.timer);
    return { schemaVersion: 1, status: 'cancelling' as const };
  });

  app.get('/api/pipeline/prerequisites', async () => ({
    schemaVersion: 1,
    aiProviderKeyConfigured: true,
    activeProfile: { id: 2, contentHash: 'hash_prof_seed_2' },
    activeFilter: { id: 1, contentHash: 'hash_filter_seed_1' },
    configHash: 'e2e-config-hash',
  }));

  app.get('/api/pipeline/active', async () => {
    let running: ActivePipelineRun | undefined;
    let latest: ActivePipelineRun | undefined;
    for (const run of state.pipelineRuns.values()) {
      latest = run;
      if (run.status === 'running' && running === undefined) running = run;
    }
    const selected = running ?? latest;
    return { schemaVersion: 1, runId: selected?.runId ?? null, status: selected?.status ?? null };
  });

  app.get<{ Params: { runId: string } }>(
    '/api/pipeline/:runId/events',
    async (req, reply: FastifyReply) => {
      const run = state.pipelineRuns.get(req.params.runId);
      if (run === undefined) {
        reply.status(404);
        return {
          schemaVersion: 1,
          error: { code: 'pipeline_run_not_found', message: `No run with id ${req.params.runId}` },
        };
      }
      // SSE bypasses the standard reply pipeline (we call flushHeaders
      // and write directly to reply.raw), so @fastify/cors's onSend
      // hook never runs. Copy the CORS headers manually before the
      // stream starts — otherwise the browser's EventSource fires
      // `error` and the UI's status flips to 'error' instead of
      // 'running'. The origin allowlist mirrors the registration
      // above; we intentionally keep the regex simple so a future
      // permissive fixture doesn't need both sites updated.
      const origin = req.headers['origin'];
      if (typeof origin === 'string' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        reply.raw.setHeader('Access-Control-Allow-Origin', origin);
        reply.raw.setHeader('Vary', 'Origin');
        reply.raw.setHeader('Access-Control-Allow-Credentials', 'true');
      }
      reply.raw.setHeader('Content-Type', 'text/event-stream');
      reply.raw.setHeader('Cache-Control', 'no-cache');
      reply.raw.setHeader('Connection', 'keep-alive');
      reply.raw.flushHeaders();
      reply.raw.write(`: connected to ${run.runId}\n\n`);

      const interval = setInterval(() => {
        for (const line of run.logs.splice(0)) {
          sseWrite(reply.raw, 'log', line);
        }
        for (const frame of run.progress.splice(0)) {
          sseWrite(reply.raw, 'progress', frame);
        }
        if (run.status === 'done' || run.status === 'cancelled' || run.status === 'failed') {
          sseWrite(reply.raw, 'done', { status: run.status, result: run.result ?? null });
          clearInterval(interval);
          reply.raw.end();
        } else {
          sseWrite(reply.raw, 'heartbeat', { status: run.status });
        }
      }, 500);

      req.raw.on('close', () => clearInterval(interval));
      return reply;
    },
  );

  return app;
}

async function main(): Promise<void> {
  const portRaw = process.env['FIXTURE_SIDECAR_PORT'];
  const port = portRaw === undefined ? DEFAULT_PORT : Number.parseInt(portRaw, 10);
  const host = '127.0.0.1';

  const state = createInitialState();
  const app = await buildFixtureSidecar(state);

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    process.stderr.write(`fixture-sidecar: received ${signal}\n`);
    const aborted = abortAllRuns(state);
    if (aborted > 0)
      process.stderr.write(`fixture-sidecar: cancelled ${aborted} pipeline run(s)\n`);
    await Promise.race([
      app.close(),
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 5_000)),
    ]).then((result) => {
      if (result === 'timeout') process.exit(1);
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  await app.listen({ port, host });
  process.stdout.write(`READY ${port}\n`);
}

const isEntry = import.meta.url === `file://${process.argv[1]}`;
if (isEntry) {
  main().catch((err: unknown) => {
    process.stderr.write(`fixture-sidecar boot failed: ${String(err)}\n`);
    process.exit(1);
  });
}
