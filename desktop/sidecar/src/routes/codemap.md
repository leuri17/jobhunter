# desktop/sidecar/src/routes/

## Responsibility

Fastify HTTP route handlers bridging the desktop UI to the `@jobhunter/core`
service layer. Each file owns one resource (pipeline, profile, jobs, runs,
config, paths) and exposes a single `register*Routes(app, opts?)` entry point
that mounts the resource's URL surface. Thin handler bodies delegate every
business rule to core services; the only logic kept local is request
decoding, `AbortController` bookkeeping, and SSE framing.

## Design

- **One file per resource**, named after the mounted URL prefix.
- **Thin handlers**: parse params/query/body, call a core service, wrap the
  result in `{ schemaVersion: 1, ... }`. No domain logic in the handlers.
- **Helpers colocated** so handlers stay one-liners:
  - `db-helper.ts` — `openDbHandle()` initializes SQLite via
    `initializeDatabase(paths, { migrationsFolder })`; re-exports
    `createRepositories` so every handler can build the repo bundle.
  - `fs-adapter.ts` — `sidecarFileSystem: FileSystem` implements the core
    `FileSystem` interface over `node:fs/promises` (`readFile`, `writeFile`,
    `rename`, `mkdir`, `access`, `rm`), injected into `loadConfig` /
    `updateConfig`.
  - `ai-provider-resolve.ts` — `resolveOpenAiClientOrNull()` lazily builds an
    `AiProviderClient` from the resolved secrets backend's store (falling back
    to `OPENAI_API_KEY`), with an optional `timeoutMs` override; returns
    `null` when unset so handlers can reply `503 ai_provider_unavailable`.
  - `openai.ts` — `registerOpenAiRoutes()` exposes `GET /api/openai/models`
    (see the OpenAI bullet under Flow) with an injectable `listModels` seam.
- **SSE channel** (`pipeline.ts`) reuses `initSseHeaders` / `writeSseEvent` /
  `closeSse` from `../sse.ts`. A module-level `activeRuns: Map<runId,
ActiveRun>` tracks `AbortController` + ring-buffered logs (capped at
  `LOG_RING_BUFFER_MAX = 1000`).
- **Shutdown hook**: `abortAllActiveRuns()` is exported so `main()` can
  cancel in-flight orchestrators before the server closes.

## Flow

- **Pipeline**: `POST /api/pipeline/run` resolves the OpenAI client
  (503 `ai_provider_unavailable` without one), then preflights the persisted
  prerequisites synchronously via `assertPipelinePrerequisites` — a miss
  returns a `409` envelope with `no_active_profile` /
  `no_active_filter` — before allocating `runId`, kicking off
  `runPipeline()` (fire-and-forget), and returning `202` (the
  database handle is opened through the injectable `dbOpener` seam,
  defaulting to `db-helper.ts`). The
  background routine assembles `LinkedInDiscoveryService`,
  `LinkedInExtractionService`, `FilterApplyService`, `ScoringService`,
  `PipelineOrchestrator` (wired with an `onEvent` sink that
  ring-buffers structured `PipelineProgressEvent`s on the run), and a
  tee-logger that mirrors pino into the run's
  log buffer; a thrown failure is normalized by `runErrorFrom()` onto
  `ActiveRun.error` (`ApplicationError` codes are kept, anything else
  becomes `pipeline_failed`). `POST /api/pipeline/:runId/cancel` (`pipelineCancelHandler`)
  trips the `AbortController`. `GET /api/pipeline/:runId/events`
  (`pipelineEventsHandler`) opens an SSE channel, `setInterval` polls every
  1s, drains buffered logs and `progress` events (in that order, before
  the terminal event), emits `heartbeat`, then emits terminal `done`
  (`{ status, result, error }` — `error` carries the failure code/message
  the UI routes to remediation guidance) and deletes the run after a 60s
  TTL. `GET /api/pipeline/prerequisites` reports the gate state for the
  UI banner (OpenAI key configured, active approved profile, active
  filter config, config hash). `GET /api/pipeline/active` returns the
  running (or most recent, still-TTL'd) run id + status so the UI can
  reconnect after navigating away mid-run. `POST /api/pipeline/run`
  optionally takes `{ requireScoringConfirmation?: boolean }` (default
  on; pass false to run unattended): when on, the orchestrator's `askScoringConfirmation` prompt
  parks a pending decision via `beginScoringConfirmation()` — a
  `confirmation_required` event rides the `progress` channel with the
  request estimate, and `POST /api/pipeline/:runId/scoring-decision`
  (`{ accepted: boolean }`) resolves it (`409
no_pending_confirmation` when nothing is pending). An unanswered gate
  auto-declines after `CONFIRMATION_TIMEOUT_MS` (5 min); cancelling
  resolves it as declined.
- **Filters**: `registerFilterRoutes` (`routes/filters.ts`) exposes the filter management surface over core's `src/filter/` services. `POST /api/filters/default` is the first-run unblock (issue #307): it creates and activates the accept-all default via `ensureDefaultFilterConfig` when none is active, and is idempotent (`created: false` + the existing row when one exists). `GET /api/filters/active` returns the active snapshot (or `filter: null`), `GET /api/filters/versions` the newest-first history with corrupt rows flagged `invalid`, `PUT /api/filters/active` saves a config through `FiltersManagementService` (no-op with `unchanged: true` when the normalized config already matches), `POST /api/filters/preview` dry-runs a draft through `FilterPreviewService` (no writes), and `POST /api/filters/refilter` re-applies the active config through `RefilterJobsService` (filter-only — no scoring, no AI provider, no profile gate). The database handle is opened through the injectable `dbOpener` seam (`filtersDbOpener` on `buildServer`), defaulting to `db-helper.ts`.
- **Profile**: `registerProfileRoutes` adds `@fastify/multipart` (10 MiB
  per file, 2 files). `profileImportHandler` accepts multipart filenames (v1 delegates
  to `ProfileImportService.importSources`); `profileExtractHandler` invokes
  `ProfileExtractionService.extract(usable)` over `OPENAI_MODEL ?? 'gpt-5'`
  with a 300 s client timeout, SDK-internal retries disabled, a two-attempt
  `runWithRetry` budget, and the Fastify request logger attached (issue #279);
  `profileApproveHandler` / `profileRejectHandler` run approval services
  with auto-confirming prompts; `profileEditHandler` returns `501
edit_via_http_not_supported` (interactive TUI prompts are out-of-band
  for an HTTP sidecar).
- **Jobs**: `jobsListHandler` (`GET /api/jobs`) parses the list parameters
  (`state` defaulting to `accepted`, `limit`, `page` (1-based, mapped to the
  service's `offset`), `q`, `sort`, `triage`, `minScore`, `company`,
  `location`, `run` with `run_<id>` prefix stripping) into
  `JobsListService.list` and answers `offset` and `total` with the rows. A
  page that is not an integer ≥ 1 is handed to the service as `offset: NaN`,
  so its own validation answers 400. `jobsShowHandler`
  calls `JobsShowService.show`. `jobsHistoryHandler`
  (`GET /api/jobs/:id/history`) calls `JobsHistoryService.show` and answers
  `{ schemaVersion: 1, filterResults, scoreResults }` — newest first, the active
  row flagged, token usage joined from the AI-request metadata. Both resolve the
  job through the same seam and answer `400` with `jobs_show_not_found` /
  `jobs_show_invalid_identifier`: `InspectionNotFoundError` maps to
  `ExitCode.InvalidUsage`, which the error mapper turns into 400, not 404.
  `jobsReevaluateHandler` (`POST`) wires
  `ReevaluationService.execute` with `FilterApplyService` + `ScoringService`,
  defaulting `confirmScoring` to `false` so HTTP clients cannot trigger a
  scoring batch without explicit opt-in. It loads the saved config per
  request via `loadConfig(paths, sidecarFileSystem)` and feeds the one
  `aiProvider.jobScoring` model + reasoning-effort pair to both the
  `ScoringService` config and `ReevaluationService`'s required
  `jobScoring` option, so the freshness probe and the scorer hash the
  same fingerprint the pipeline does (issue #373). Every handler opens
  the database through the injectable `jobsDbOpener` seam on
  `JobsRouteOptions`, defaulting to `db-helper.ts`. The triage routes —
  `PUT /api/jobs/:id/decision`, `PUT /api/jobs/decisions` (bulk) and
  `POST /api/jobs/:id/seen` — delegate to `JobDecisionService`
  (`@jobhunter/core/triage`) through the same seam, pass the raw body
  straight through (validation lives in core) and never resolve an AI
  provider or an API key.
- **Runs**: `runsListHandler` (limit default 20) and `runsShowHandler`
  wrap `RunsListService` / `RunsShowService`.
- **Config**: `configGetHandler` loads via `loadConfig(paths,
sidecarFileSystem)`; `configPatchHandler` screens the request body before
  touching the config (#370): a body that is not an object, or whose `patch`
  is missing or not an object, answers `400 zod_failed` with the issue path
  `patch`; a `version` other than `1` answers the same with the path
  `version`; a key of `patch` that is not a key of
  `OperationalConfigSchema.shape` answers `400 unknown_keys` with `keys` and
  one `issues` entry per key (paths relative to the config). Nothing is
  saved in any of these cases. A valid request is applied as `ConfigPatch`
  through `updateConfig` with an auto-confirming `options.confirm`, which
  still validates the section values; `version` is accepted and left alone
  because the Settings form submits the whole config. `configValidateHandler`
  re-parses with `OperationalConfigSchema.safeParse`, throwing
  `ValidationError` on failure. The secrets api-key surface is scoped to
  one provider (#359): GET/PUT/DELETE take `provider` (query; PUT also
  accepts it in the body), default to the saved config's provider, reject
  an unknown id with `400 invalid_provider`, and echo `provider`. It
  reads/writes the resolved secrets backend (`../secrets-backend.ts`):
  GET reports `configured`/`source`/`masked` plus `backend`/
  `backendReason`/`legacyFilePresent` for that provider; PUT validates the
  key against the selected provider's endpoint first (the optional
  `baseUrl` names a custom one, so a key can be checked before Settings
  are saved), then writes the backend's per-provider map (a
  keychain-unavailable fallback only writes the file with
  `allowPlaintextFallback: true` — otherwise `503
secrets_backend_unavailable`); DELETE removes only that provider's slot;
  `POST /api/secrets/api-key/migrate` moves a legacy `secrets.json` key
  into the keychain under the saved config's provider, deleting the file
  only after a verified read-back (`legacy_shadowed` 409 when the keychain
  already holds a key, `secrets_migration_verification_failed` 500 on
  mismatch). `jobs.ts` / `pipeline.ts` resolve their API key for the
  saved config's provider through the same backend store.
- **Models**: `ai-provider.ts` registers `GET /api/ai-provider/models` —
  the sorted model ids the selected provider's key can access, via
  `AiProviderClient.listModels()`
  (`models.list()` auto-pagination, no token cost) on a 10 s client
  timeout. `?provider=` (default the saved config's) picks the endpoint
  and the key slot; `custom` also requires `?baseUrl=` (`400
custom_base_url_required`), an unknown id is `400 invalid_provider`.
  OpenRouter lists without a key (public catalog); for every other
  provider no key → `200 { configured: false, models: [] }`
  (a distinguishable outcome, not an error); probe failures reuse
  `classifyKeyValidationFailure` from `config.ts` (rejected key trio →
  401, otherwise 503). The lister is injectable through
  `buildServer({ listModels })` so tests stay off the network.
- **Paths**: `pathsGetHandler` exposes `resolvePlatformPaths(
createDefaultPlatformAdapter())` directories.

## Integration

- **Mounted by** `desktop/sidecar/src/server.ts` via the `register*Routes`
  exports; `abortAllActiveRuns` is invoked on shutdown.
- **SSE primitives** from `../sse.ts`.
- **Core service consumers** (via `@jobhunter/core/*`):
  `pipeline/` (`PipelineOrchestrator`, `pinoPipelineLogger`),
  `profile/` (`ProfileImportService`, `ProfileExtractionService`,
  `ProfileReviewService`, `ProfileApprovalService`,
  `ProfileRejectionService`, `createDefaultAiProviderClient`, `AiProviderClient`),
  `inspection/` (`JobsListService`, `JobsShowService`, `RunsListService`,
  `RunsShowService`), `reevaluation/` (`ReevaluationService`,
  `pinoReevaluationLogger`), `linkedin/`, `scoring/`, `filter/`,
  `diagnostics/`, `config/`, `errors/`.
- **Indirect dependency layer**: `persistence/` (SQLite initialization,
  repository bundle), `platform/` (`resolvePlatformPaths`,
  `createDefaultPlatformAdapter`) — both proxied through `db-helper.ts`.
