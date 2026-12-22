/**
 * JobsHistoryService — read-side service for a job's full filter and score
 * history.
 *
 * Resolves the same identifier forms as `JobsShowService` (`job_<int>` or the
 * numeric LinkedIn `sourceJobId`), then answers every `filter_results` and
 * `score_results` row the job has ever had, newest first, with the active row
 * flagged. Token usage for a score row is joined from the
 * `ai_provider_request_metadata` rows that reference it, in one batched read.
 *
 * Domain boundary: this service imports `src/persistence/repositories/`
 * — the only module under `src/inspection/` allowed to do so.
 */

import { InspectionNotFoundError } from '../errors.js';
import type {
  JobHistoryFilterResult,
  JobHistoryPayload,
  JobHistoryScoreResult,
  JobHistoryTokenUsage,
} from '../state.js';
import { resolveJobIdentifier } from '../../persistence/identifiers.js';
import type { FilterResultRow } from '../../persistence/repositories/filter-results.js';
import type { ScoreResultRow } from '../../persistence/repositories/score-results.js';
import type { Repositories } from '../../persistence/repositories/index.js';
import { rejectionReasonsAsStrings } from './jobs-show-service.js';

export interface JobsHistoryServiceOptions {
  readonly repositories: Repositories;
}

/**
 * Read-only service backing `GET /api/jobs/:id/history`.
 *
 * Throws `InspectionNotFoundError` (InvalidUsage = 2) when:
 *   - The identifier is malformed (`jobs_show_invalid_identifier`).
 *   - No job matches the resolved identifier (`jobs_show_not_found`).
 */
export class JobsHistoryService {
  constructor(private readonly repositories: Repositories) {}

  async show(identifier: string): Promise<JobHistoryPayload> {
    const jobId = await this.resolveJobId(identifier);

    const [filterResults, scoreResults] = await Promise.all([
      this.repositories.filterResults.listByJob(jobId),
      this.repositories.scoreResults.listByJob(jobId),
    ]);

    const usageByScoreResultId = await this.collectUsage(scoreResults);

    return {
      filterResults: newestFirst(filterResults).map(toFilterEntry),
      scoreResults: newestFirst(scoreResults).map((row) =>
        toScoreEntry(row, usageByScoreResultId.get(row.id) ?? null),
      ),
    };
  }

  private async resolveJobId(identifier: string): Promise<number> {
    let resolution: { readonly jobId?: number; readonly sourceJobId?: string };
    try {
      resolution = resolveJobIdentifier(identifier);
    } catch {
      throw new InspectionNotFoundError(
        'jobs_show_invalid_identifier',
        `jobs show: identifier "${identifier}" is not a valid job reference.`,
        { identifier },
      );
    }

    let row =
      resolution.jobId !== undefined
        ? await this.repositories.jobs.findById(resolution.jobId)
        : null;
    if (row === null && resolution.sourceJobId !== undefined) {
      row = await this.repositories.jobs.findBySourceJobId(resolution.sourceJobId);
    }
    if (row === null) {
      throw new InspectionNotFoundError(
        'jobs_show_not_found',
        `jobs show: no job found for "${identifier}".`,
        {
          identifier,
          jobId: resolution.jobId ?? null,
          sourceJobId: resolution.sourceJobId ?? null,
        },
      );
    }
    return row.id;
  }

  /**
   * One batched read for every score row. A score result can carry several
   * metadata rows (retries); the newest `startTimestamp` wins, and a stored
   * `tokenUsage` that is not a `{ promptTokens, completionTokens }` pair of
   * finite numbers is treated as "not recorded".
   */
  private async collectUsage(
    scoreResults: readonly ScoreResultRow[],
  ): Promise<ReadonlyMap<number, JobHistoryTokenUsage>> {
    const usage = new Map<number, JobHistoryTokenUsage>();
    if (scoreResults.length === 0) return usage;

    const rows = await this.repositories.aiProviderMetadata.listByRelatedEntities(
      'score_result',
      scoreResults.map((row) => row.id),
    );
    for (const row of rows) {
      if (row.relatedEntityId === null || usage.has(row.relatedEntityId)) continue;
      const tokens = tokenUsageOf(row.tokenUsage);
      if (tokens !== null) usage.set(row.relatedEntityId, tokens);
    }
    return usage;
  }
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** Newest `timestamp` first; `id` descending breaks a tie. */
function newestFirst<T extends { readonly id: number; readonly timestamp: string }>(
  rows: readonly T[],
): readonly T[] {
  return [...rows].sort((a, b) => {
    if (a.timestamp !== b.timestamp) return a.timestamp < b.timestamp ? 1 : -1;
    return b.id - a.id;
  });
}

function toFilterEntry(row: FilterResultRow): JobHistoryFilterResult {
  return {
    id: row.id,
    timestamp: row.timestamp,
    outcome: row.overallOutcome,
    configVersionId: row.filterConfigVersionId,
    active: row.active,
    rejectionReasons:
      row.rejectionReasons === null ? [] : rejectionReasonsAsStrings(row.rejectionReasons),
  };
}

function toScoreEntry(
  row: ScoreResultRow,
  usage: JobHistoryTokenUsage | null,
): JobHistoryScoreResult {
  return {
    id: row.id,
    timestamp: row.timestamp,
    overallScore: row.overallScore,
    success: row.success,
    errorCode: row.errorCode,
    active: row.active,
    model: row.model,
    reasoningEffort: row.reasoningEffort,
    usage,
  };
}

function tokenUsageOf(value: unknown): JobHistoryTokenUsage | null {
  if (value === null || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const promptTokens = record['promptTokens'];
  const completionTokens = record['completionTokens'];
  if (typeof promptTokens !== 'number' || !Number.isFinite(promptTokens)) return null;
  if (typeof completionTokens !== 'number' || !Number.isFinite(completionTokens)) return null;
  return { promptTokens, completionTokens };
}
