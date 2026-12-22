# src/triage/

## Responsibility

The user's triage decisions about jobs: one decision per job holding a status (`saved` | `applied` | `hidden` | none), a free-text note, and the first time the job was seen. This is the module the Jobs list (#365) and Job detail (#366) pages read and write through; it owns request validation, identifier resolution and the "every decision write marks the job seen" rule. It never touches the pipeline, the filters or scoring.

## Design

- **Service layer** — `JobDecisionService` (`service.ts`) takes `Repositories` plus an injectable `now?` clock and exposes `getDecision`, `setDecision`, `bulkSetStatus` and `markSeen`. Identifiers resolve through `resolveJobIdentifier` (`job_<int>` or the numeric LinkedIn id): a malformed identifier raises `TriageValidationError('triage_invalid_identifier')`, an unknown job `TriageNotFoundError('triage_job_not_found')`.
- **Input schemas** — `schema.ts` holds the strict Zod contracts: `SetJobDecisionInputSchema` (`status` and/or `note`, note ≤ `MAX_NOTE_LENGTH` = 2000) and `BulkJobDecisionsInputSchema` (1–`MAX_BULK_JOB_IDS` = 200 positive ids plus `status`). Unknown keys and empty bodies are rejected.
- **Typed errors** — `errors.ts` mirrors `src/inspection/errors.ts`: `TriageValidationError` (`ExitCode.InvalidUsage` → HTTP 400) and `TriageNotFoundError` (`ExitCode.MissingRequired` → HTTP 404).
- **Write rules** — a status, a note or a bulk change always marks the job seen; an empty or whitespace-only note is stored as `null`; `bulkSetStatus` de-duplicates ids and validates that every one exists before writing anything, so one unknown id rejects the whole call. `seenAt` itself is first-seen and is owned by the repository.
- **Domain boundary** — no runtime `drizzle-orm`, `openai`, `pino` or `playwright` imports and no `process.exit()`; `tests/triage/boundaries.test.ts` enforces it. The public surface is the `index.ts` barrel, exposed as `@jobhunter/core/triage`. The desktop UI must not import it (the service pulls the persistence repositories), so the UI declares the status union locally in `lib/types.ts`.

## Flow

`request → validate → resolve job → repository write → decision`.

1. The sidecar handler passes the raw body and the `:id` path segment to the service.
2. `setDecision` parses with `SetJobDecisionInputSchema`; a failure throws `triage_invalid_input` with the Zod issues in metadata.
3. `resolveJobId` resolves the identifier and loads the job; a malformed identifier is a 400, a missing row a 404.
4. The service builds the patch (`seenAt` plus only the supplied keys) and calls `repositories.jobDecisions.upsert`.
5. `bulkSetStatus` de-duplicates, checks `repositories.jobs.findByIds`, writes every decision in one repository transaction and returns `{ updated }`.
6. `markSeen` delegates to `repositories.jobDecisions.markSeen`, which reads and writes inside one transaction and is a no-op once `seenAt` is set.

## Integration

- **`src/persistence/repositories/job-decisions.ts`** — `JobDecisionRepository` (`findByJobId`, `findByJobIds`, `upsert`, `markSeen`, `bulkSetStatus`) over the `job_decisions` table (migration `0010_hesitant_colossus.sql`).
- **`src/persistence/repositories/jobs.ts`** — job existence checks (`findById`, `findBySourceJobId`, `findByIds`).
- **`desktop/sidecar/src/routes/jobs.ts`** — `PUT /api/jobs/:id/decision`, `PUT /api/jobs/decisions`, `POST /api/jobs/:id/seen`. No AI provider, no API key, no `ScoringService`.
- **`desktop/ui`** — consumes those routes through `lib/api.ts`; `components/shared/features/jobs/use-job-decision.ts` wraps them and `components/shared/ui/triage-status-badge.tsx` renders the status.
