# src/inspection/

## Responsibility

Read-only inspection subsystem: renders persisted jobs and pipeline runs in tabular or multi-line form for the desktop sidecar's HTTP routes (and tests). Owns the typed row/payload vocabulary (`JobListRow`, `JobShowPayload`, `RunListRow`, `RunShowPayload`), the per-state column projection (`HEADERS_BY_STATE` / `PRIORITY_BY_STATE`), terminal-width adaptive truncation, and the Zod schemas that lock the JSON wire contract to `INSPECTION_SCHEMA_VERSION`.

## Design

Two-layer split — a pure layer (no I/O) and a service layer:

- **Pure layer** — `state.ts` (discriminated unions + `ColumnSpec`), `errors.ts` (`InspectionError` hierarchy mapping to `ExitCode.Fatal` / `ExitCode.InvalidUsage`), `columns.ts` (`selectColumns` drops lowest-priority columns until the per-state minWidth budget fits; ID is priority 0, never dropped), `truncate.ts` (`truncateWithEllipsis` uses U+2026), `format.ts` (table + multi-line renderers, right-aligned for ID/Score/Card), `json-schemas.ts` (Zod `.strict()` discriminated union mirrors the row shapes).
- **Service layer** — `JobsListService`, `JobsShowService`, `RunsListService`, `RunsShowService` in `services/`. They query repositories and assemble the typed envelopes. `JobsListService.list()` asks `JobRepository.listPage` for one page (ordering, filtering, `LIMIT`/`OFFSET` and the `total` count live in that SQL) and never re-sorts or re-truncates a page; `sortJobListRows` keeps only its `failed` caller. It validates `limit`, `offset`, `minScore`, `sort`, `query` and `triage` before any DB call and applies `minScore` to the `scored` state only. `JobsListService.list()` uses a single `preloadPageData(repositories, jobIds)` **PageContext** pre-pass that issues three batched repository queries (filter probes, score probes, extraction attempts) and partitions the results into `ReadonlyMap`s keyed by `jobId`. The per-state mappers then consult the maps synchronously — the page issues a fixed 3 SELECTs regardless of `N` (audit B3-C.1.11). `RunsShowService.computeJobCounts` uses the same pattern (`jobs.findByIds(ids)` + in-memory tally).

Priority convention: `0` essential (ID), `1` secondary (Score), `2+` droppable; `NEVER_TRUNCATE_HEADERS = {ID, Score, Error ID}`. Drop is non-reordering — columns are removed tail-first after priority sort, then restored to documented order. `formatJobShow` / `formatRunShow` never truncate stored values; only the run-show diagnostic-reference path uses a width budget.

## Job show and history

`JobShowPayload` gains the filter `rules` (from `rules_evaluated_json`) and `configVersionId`, the score's `model` / `reasoningEffort` / `promptVersion` / `rubricVersion` plus `success` and `errorCode` — `overall_score` is non-null even on a failed active row, so those two are what tell "no score" from "the last attempt failed" — and the user's triage `decision`. A stored rule entry that cannot satisfy the shape is skipped so a corrupt row cannot break the page; the valid siblings survive.

`JobHistoryPayload` (`JobsHistoryService`) answers every `filter_results` and `score_results` row a job has ever had, newest first, with the active row flagged. Token usage is joined from the `ai_provider_request_metadata` rows referencing each score result in one batched read; a stored `tokenUsage` that is not a `{ promptTokens, completionTokens }` pair of finite numbers is reported as `null`. `INSPECTION_SCHEMA_VERSION` stays `1` — every field is additive.

## Row contract

Every job-shaped `JobListRow` variant (`all`, `scored`, `accepted`, `rejected`, `unscored`, `partial`, `filter-errors`, `scoring-errors`) carries the triage `decision`, one score shape (`score: number | null` plus `displayScore`), the `extraction` status and, for the variants that lacked it, `firstDiscoveredAt`; `rejected` and `all` also carry `rejectionReasons` as a list. `failed` rows have no job and gain nothing. `JobListResult` answers `offset`, `total` and the `query` / `sort` / `triage` refinements alongside `limit` and `returned`.

## Flow

`JobsListService.list(state, refinements)` / `RunsListService.list()` / `JobsShowService.show()` / `RunsShowService.show()` → query `src/persistence/repositories/` → project repository rows into typed `JobListRow` variants / `JobShowPayload` / `RunListRow` / `RunShowPayload` → optional `sortJobListRows` → consumer routes through either:

- **Human path** — `formatJobListTable(state, rows, terminalWidth)` calls `selectColumns(state, width)` → `renderCell` applies `truncateWithEllipsis` per `ColumnSpec` → joined header + rows. `formatJobShow` / `formatRunShow` print full stored values.
- **JSON path** — payload wrapped with `schemaVersion: 1` envelope, validated against `JobListJsonSchema` / `JobShowJsonSchema` / `RunListJsonSchema` / `RunShowJsonSchema` / `PathsJsonSchema`.

Empty inputs return `(no jobs)` / `(no runs)` placeholders rather than crashing. `selectColumns` throws `InspectionValidationError('terminal_width_too_small')` when the ID column itself cannot fit.

## Integration

Entry points: sidecar HTTP routes for list/show of jobs and runs plus `/api/paths` (`PathsJsonSchema`). Re-exported through `index.ts` for both the sidecar HTTP layer and the test harness. Services in `src/inspection/services/` are the sole consumers of `src/persistence/repositories/` for job and pipeline-run rows; the pure layer never imports persistence. Errors propagate as `InspectionValidationError` (exit code 2) for malformed identifiers or invalid input, and `InspectionNotFoundError` / `InspectionResourceNotFoundError` (exit codes 2 / 1) for missing rows or dangling foreign keys; the sidecar maps them to HTTP status responses.
