# Architecture

JobHunter is a local desktop app that helps one job seeker discover
public job listings on LinkedIn, score them against their profile,
and rank the top matches. This document explains the architecture in
prose form. For setup and command reference, see
[`README.md`](../README.md); for LinkedIn Terms-of-Service posture,
see [`docs/responsible-use.md`](./responsible-use.md).

## Design principles

- **Local-first.** Everything runs on your machine. No hosted services,
  no telemetry, no account, no synchronization.
- **Single user, single profile.** JobHunter is designed for one job
  seeker using it on their own machine.
- **Inspectable.** Every persisted record is readable SQLite. Every
  log record written by the sidecar is structured JSON; the
  READY handshake and shutdown diagnostic messages are
  intentionally prose protocol lines (see Reliability invariants
  below).
- **Reproducible decisions.** Deterministic filters and fingerprints
  make filter and scoring results stable across runs given the same
  inputs.
- **Bounded execution.** Sequential scraping, timeouts, and retry
  caps. No parallelism by design.
- **Strict typing.** TypeScript strict mode with `noUncheckedIndexedAccess`
  and `exactOptionalPropertyTypes`. Zod validates every external,
  persisted, profile, filter, AI-provider, and JSON boundary.

## User-facing error surfaces

An error becomes visible to the user through exactly one of four
surfaces, one per failure class: a toast for transient problems the
app recovers from on its own; `ApiErrorDialog` for failures of actions
the user explicitly initiated (saving settings, saving an API key,
starting a run) — the unified surface for action failures, exactly as
the `ErrorBoundary` is for render crashes, and it applies even when a
route could have disguised the failure as a 200 outcome (the API-key
probe rejects with real 401/503 statuses precisely so this dialog path
applies); the `ErrorBoundary` for render crashes; and the `StatusPill`
for ambient sidecar state such as the sidecar being offline. Inline
field-level error boxes are not a surface. The enforcement module is
`desktop/ui/src/lib/error-surfaces.ts`: it owns the severity-to-surface
mapping and the guidance registries the dialog reads.

## Layered structure

| Layer | Lives in | Owns |
| --- | --- | --- |
| Core | `src/<feature>/` | Domain logic, persistence, browser, scoring, logging, config, errors. Published as `@jobhunter/core`. |
| Sidecar | `desktop/sidecar/` | Fastify HTTP + SSE server. Boots SQLite, applies migrations, mounts core services as routes, streams run progress to the UI. The only process that maps typed errors to HTTP status codes + JSON envelopes. |
| Tauri shell | `desktop/tauri/` | Rust binary that launches the sidecar child process, hosts the webview, and exposes native bindings (filesystem, dialogs, OS paths). |
| Frontend | `desktop/ui/` | React + TypeScript UI. Talks to the sidecar over loopback HTTP; receives run progress via SSE. |

`process.exit` lives only in `desktop/sidecar/src/server.ts` (the sidecar's process entrypoint). The Tauri shell supervises and terminates the sidecar child process. The sidecar's HTTP error mapper translates typed errors into status codes + JSON envelopes and never exits the process.

The scraper is built around a `BrowserSession` interface so the
production Playwright implementation and the test `FakeBrowserSession`
share the same contract.

## Pipeline stages

When you kick off a run from the UI (or, in early development, via a
direct sidecar HTTP call), the orchestrator walks these stages in
order:

1. **Initialization.** Resolve the OS-specific paths, ensure directories
   exist, initialize SQLite, apply pending migrations, write a default
   `config.json` if missing, validate the `OPENAI_API_KEY` without
   persisting it.
2. **Search-matrix generation.** Produce the Cartesian product of every
   configured search query × every configured location; build the
   LinkedIn URL for each pair with `sortBy=DD` always included.
3. **LinkedIn discovery.** For each URL, navigate, validate the page,
   dismiss recoverable overlays, discover job cards, iterate job IDs,
   load more results, and stop on a deterministic end condition.
4. **Job extraction.** For each discovered job, attempt extraction from
   the embedded panel first, then from the dedicated job page as a
   fallback. Persist complete, partial, and failed outcomes.
5. **Deterministic filtering.** Apply your local keyword, seniority, and
   language filters. No LLM involvement.
6. **Scoring-plan confirmation.** Show what will be scored; ask for
   confirmation unless the request sets skip-confirmation, in which
   case the sidecar skips the prompt via its HTTP `POST /api/pipeline/run`
   confirmation handshake.
7. **LLM scoring.** For each accepted job, send the profile + extracted
   job to the AI provider; parse the structured response with Zod; persist.
8. **Ranking.** Apply the deterministic weighted-score formula; rank
   by descending score.
9. **UI output.** Stream the top N (default 20) to the frontend over
   SSE as they complete. The sidecar emits `application/json` responses
   using the JSON envelope contract documented for its HTTP API.
10. **Run finalization.** Persist the run summary with the configuration
    snapshot.

## The LinkedIn scraper — public, unauthenticated, bounded

JobHunter only accesses LinkedIn's **public, unauthenticated**
job-search pages. Concretely:

- It does not log in.
- It does not store or transmit credentials.
- It does not access authenticated content.
- It reuses no session state across runs.
- It scrapes one search at a time (sequential, never parallel).
- It uses bounded timeouts and a retry cap (3 attempts per page).
- It stops on LinkedIn-side blocks (auth wall, captcha) with a typed
  `LinkedInBlocked` error. No bypass.
- It stops on upstream throttling (HTTP 429 documents) with a typed
  `LinkedInRateLimitedError` instead of silently recording an empty
  or truncated search.

For full policy and user-facing responsibilities, see
[`docs/responsible-use.md`](./responsible-use.md).

## Profile lifecycle

A profile moves through four statuses:

1. **`draft`** — extracted from imported CV sources via the AI provider; not
   yet usable for filtering or scoring.
2. **`approved`** — explicitly approved by the user via the
   interactive editor; becomes the active profile.
3. **`rejected`** — explicitly rejected; preserved but inactive.
4. **`superseded`** — replaced by a newer approved profile; preserved
   for traceability.

The profile library holds a single source document (the
single-source policy, #282). The multi-source conflict machinery —
cross-source disagreement detection, the `profile_conflicts` table,
and the approval gate — remains in place but dormant: one-source
extractions can never produce conflicts. Profiles with unresolved
`blocking_conflict` warnings still cannot be approved.

## Filtering

Filtering is fully deterministic — it never calls the AI provider. The filter
config is global (one set of rules applies to every job regardless of
search query, location, or pipeline run).

Rules cover:

- Excluded companies (normalized exact match).
- Title and description keywords — excluded or required-any.
- Seniority cap (the highest seniority term in the title; titles
  above the cap are rejected).
- Accepted languages (only when a job description explicitly requires
  a non-accepted language is it rejected; ambiguous references don't
  trigger rejection).

Filter results are fingerprinted so a job with stable inputs doesn't
need to be re-filtered when the profile or filter config is unchanged.

### Managing filters in the app

The desktop app owns filter configuration through the **Filters** page
(`/filters`). It shows the active version, edits every rule, previews a
draft against the jobs already stored (a pure evaluation — no writes), and
saves through the same transition the interactive flow uses: validate →
normalize → hash → insert → activate → invalidate `filter_results`. A save
whose normalized config already matches the active version writes nothing
and invalidates nothing.

Because a save invalidates the previous version's filter results, the page
offers an explicit **Re-filter existing jobs** action. It runs
`RefilterJobsService`, which drives `FilterApplyService` only — no
scoring, no AI provider, no API key, no profile requirement. Jobs are
otherwise re-filtered on the next pipeline run.

## Scoring

Scoring uses the AI provider to evaluate each accepted job against your
approved profile. Inputs are limited to: the profile, the job's
extracted title, company, location, and normalized description, and a
versioned rubric. Outputs are validated with Zod and persisted with
their request hashes + token usage. Raw prompts and raw responses
are **not** persisted by default.

The final overall score is computed deterministically from the seven
category scores using a fixed weighted formula.

## Persistence

SQLite is the source of truth for everything that requires history,
identity, approval, or lifecycle management:

- Imported profile sources (immutable copies with SHA-256 hashes).
- Profile drafts, revisions, conflicts, warnings, and approval history.
- Manual derived-value overrides.
- Global filter configuration versions (immutable history).
- Pipeline runs, search executions, jobs, discovery events, errors.
- Extraction attempts, filter results, score results, diagnostic
  artifact references.

Foreign keys are enforced. Every migration is committed.

## Triage decisions

The user's own decisions about a job live in `job_decisions` — one row per
job, tied to `jobs.id` by a unique index:

- `status` — `saved`, `applied` or `hidden`, or none. Mutually exclusive.
- `note` — free text, capped at 2000 characters at the API boundary; an
  empty or whitespace-only note is stored as `NULL`.
- `seen_at` — the first time the job was opened. It is **first-seen**: once
  set it never moves.

Every decision write marks the job seen. `hidden` is what the Jobs page
(#365) will use to drop a job out of its default views. The sidecar exposes
`PUT /api/jobs/:id/decision`, `PUT /api/jobs/decisions` (bulk, 1–200 ids,
counting distinct jobs) and `POST /api/jobs/:id/seen` over
`JobDecisionService` (`src/triage/`). None of it touches the pipeline, the
filters or scoring, and no route resolves an AI provider.

## Jobs page

`/jobs` is a triage list over the jobs the deterministic filters accepted.
Its whole state lives in the query string — `state`, `q`, `sort`, `page`,
`run`, `triage` and `minScore` — so a view can be shared, reloaded and
restored, and the Run detail page can link to "this run's jobs".

- The default view is the **accepted** jobs, newest first. A value the page
  does not understand falls back to its default instead of failing the page.
- The page works with **no scores at all**: a job without one is listed like
  any other, and a score is only rendered where it exists.
- The rejected jobs carry the reason the filters gave. The partial,
  filter-error and scoring-error jobs live in their own Problems tab; the
  discovery errors are not jobs at all — they belong to the run.
- Triage is one key away: `j`/`k` move between the rows, `Enter` opens the
  focused job, `x` picks it, `s`/`a`/`h` decide it and `c` clears the
  decision, `/` jumps to the search box and `Escape` clears the selection.
  Several jobs can be decided at once from the bulk bar. Every one of these
  actions writes the user's own decision — none of them spends AI tokens.

## Configuration

Configuration is persisted in OS-specific JSON (`config.json`). The
schema is Zod-validated and `.strict()` — unknown properties are
rejected. The AI-provider key is not part of it: it lives in the secrets
store (see below) when the user saves one, and otherwise comes from
the `OPENAI_API_KEY` environment the sidecar inherits when the Tauri
shell launches it.

Defaults match what's documented in the schema; nothing is implicit.
The UI exposes a configuration view backed by the sidecar's
`/config` endpoints (show + patch).

## Secrets and the API key

AI-provider keys are the one kind of credential the app persists, and
they live in the OS keychain — the macOS Keychain, Windows Credential Manager,
or the Linux Secret Service — behind the `SecretsStore` interface
(`src/config/secrets.ts`). The Tauri shell owns all keychain access
through the `keyring` crate and serves `get`/`set`/`delete` to the
Node sidecar over a token-authenticated loopback bridge
(`desktop/tauri/src/secrets.rs`); the webview never talks to it, and
the token is regenerated per launch.

Keys are stored **one per provider** (#359). Each provider has its own
endpoint and its own key, so Settings keeps a key per provider and
switching providers switches which key is used — a provider's key is
never sent to another provider's endpoint, and switching back finds the
earlier key still there. An installation that predates this kept a
single key: the first time a key is resolved, that legacy key moves
into the slot of the provider the saved config selects (it was working
against that endpoint), and later resolutions find it there.

At boot the sidecar resolves its backend once and logs it
(`secrets.backend.resolved`). Without the bridge env (standalone dev
runs) or when the keychain is unavailable — locked, or no Secret
Service on headless Linux — it falls back to the plaintext
`FileSecretsStore`, never silently: the status route reports the
active backend, and saving a key without a keychain requires explicit
consent to the file fallback (`allowPlaintextFallback`). A key saved
in the old file format is offered an explicit migration to the
keychain; the file is deleted only after the migrated key is written
and read back matching.

Precedence is unchanged from #207, applied per provider: the provider's
stored key beats `AI_PROVIDER_API_KEY` / `OPENAI_API_KEY`, and an
unreadable store falls through to the environment
(`resolveAiProviderApiKey` in `src/config/api-key.ts` is the single
seam).

## Reliability invariants

A handful of cross-cutting invariants are non-negotiable. Three of
them were reconciled against the code in `docs/audit/AUDIT_REPORT.md`
§3 H7 (commit history in `git log --grep='H7'`); each per-invariant
decision is recorded inline below.

- **HTTP response bodies are JSON** — the sidecar emits the
  `READY <port>` handshake on stdout (Tauri parses this line to
  discover the bound port) and HTTP response bodies as JSON.
  Pinning every sidecar write to JSON is part of the
  `tauri_local_browser.json_consumer` contract (see
  `desktop/tauri/src/lib.rs`).
- **A single SIGINT triggers a 5-second graceful drain, then
  force-exits.** The original invariant claimed "first SIGINT
  graceful, second SIGINT force-exits", but the implementation
  collapses both into a single 5 s deadline on the first SIGINT
  (`desktop/sidecar/src/server.ts:213-240`). Decision (H7,
  2026-09-06): the 5 s drain is short enough that a second-SIGINT
  fast-path adds user-visible complexity without meaningful UX gain.
  The doc matches the code, not the original aspiration.
- **Pino log records are structured JSON.** The sidecar emits one
  JSON record per line via pino with `redact.paths` set on
  `DEFAULT_REDACT_PATHS` (see `desktop/sidecar/src/server.ts:104-134`).
  The READY handshake and shutdown diagnostic messages are
  intentionally prose — they are protocol/diagnostic lines, not
  log records, and a strict-prefix match on `READY <port>` is
  required for the Tauri shell to discover the bound port.
- One job's failure never terminates the whole run. Search-level or
  browser-level failures terminate the affected search or run only
  when safe continuation is impossible; already-persisted data
  remains.
- Diagnostic artifacts (screenshots, traces, HTML snapshots) are
  written under the OS-specific diagnostics directory only. They
  never reach stdout, stderr, or any networked destination.

These are checked by automated tests at the protocol layer (the
READY handshake, pino JSON output, and the abortAllActiveRuns drain
have integration coverage in `desktop/tauri/tests/` and
`tests/`); the SIGINT and stdout-routing decisions above are
recorded here as design choices, not test-enforced rules. See
`CONTRIBUTING.md` for the full verification commands.

## Release hardening

The release pipeline (`.github/workflows/build.yml`, triggered by
`v*` tags and `workflow_dispatch`) emits Tauri bundles for Linux,
macOS, and Windows. Release hardening lands incrementally; the
audit's B2-M6 recommendation (issue #50, 2026-09-03) is split into
three changes:

- **SBOM** — `anchore/sbom-action` runs after the Tauri build on
  each platform and uploads a CycloneDX JSON SBOM as a workflow
  artifact alongside the bundle. The Rust/Tauri side already has
  its own provenance from `cargo`/`Cargo.lock`; the SBOM is the
  machine-readable answer to "what code is in this bundle." Pinned
  by commit SHA (see `.github/workflows/build.yml`).
- **Secret scanning** — `gitleaks/gitleaks-action` runs in
  `.github/workflows/ci.yml` on every push and PR via a dedicated
  `secrets` job (first in the matrix). A planted credential blocks
  merge before a release is cut. Pinned by commit SHA, matching
  the convention from issue #22 (PR #76).
- **SLSA provenance for Tauri bundles — deferred.** The audit
  recommended adding `slsa-framework/slsa-github-generator` for
  provenance generation. Considered optional in this pass; deferred
  pending review of the build infrastructure. SBOM + gitleaks
  landed first; SLSA to be picked up in a follow-up issue.
