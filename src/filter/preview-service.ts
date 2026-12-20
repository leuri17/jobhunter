import { type Repositories } from '../persistence/repositories/index.js';
import { type FilterOutcome } from '../persistence/repositories/filter-results.js';
import { InvalidFilterConfigError } from './errors.js';
import { evaluateJob, type JobInput } from './evaluate.js';
import { JobFilterConfigSchema, normalizeJobFilterConfig, type JobFilterConfig } from './schema.js';

export interface FilterOutcomeCounts {
  readonly accepted: number;
  readonly rejected: number;
  readonly error: number;
}

export interface FilterRejectionReasonCount {
  readonly reason: string;
  readonly count: number;
}

export interface FilterPreviewResult {
  readonly jobsEvaluated: number;
  readonly draft: FilterOutcomeCounts;
  readonly active: FilterOutcomeCounts | null;
  /** `draft − active`, or `null` when no configuration is active. */
  readonly delta: FilterOutcomeCounts | null;
  /** Jobs whose outcome differs between the active and draft configurations. */
  readonly changedJobs: number | null;
  readonly topRejectionReasons: readonly FilterRejectionReasonCount[];
}

export interface FilterPreviewServiceOptions {
  readonly repositories: Repositories;
}

const TOP_REJECTION_REASONS = 5;

type MutableCounts = { accepted: number; rejected: number; error: number };

function emptyCounts(): MutableCounts {
  return { accepted: 0, rejected: 0, error: 0 };
}

function increment(counts: MutableCounts, outcome: FilterOutcome): void {
  counts[outcome] += 1;
}

/**
 * Dry-run a draft filter configuration against the jobs already stored
 * locally.
 *
 * Evaluation is pure (`evaluateJob`), so the service reads the job table
 * and the active configuration and writes nothing. It requires no
 * profile, no AI provider and no API key.
 */
export class FilterPreviewService {
  private readonly repositories: Repositories;

  constructor(options: FilterPreviewServiceOptions) {
    this.repositories = options.repositories;
  }

  async preview(input: unknown): Promise<FilterPreviewResult> {
    const parsedDraft = JobFilterConfigSchema.safeParse(input);
    if (!parsedDraft.success) {
      throw new InvalidFilterConfigError(
        `Filter configuration failed schema validation: ${parsedDraft.error.message}`,
        { issues: parsedDraft.error.issues },
      );
    }
    const draftConfig = normalizeJobFilterConfig(parsedDraft.data);

    const activeRow = await this.repositories.filterConfigurations.findActive();
    let activeConfig: JobFilterConfig | null = null;
    if (activeRow !== null) {
      const parsedActive = JobFilterConfigSchema.safeParse(activeRow.configJson);
      if (!parsedActive.success) {
        throw new InvalidFilterConfigError(
          `Persisted filter configuration (id=${activeRow.id}) failed schema validation: ${parsedActive.error.message}`,
          { filterConfigVersionId: activeRow.id, issues: parsedActive.error.issues },
        );
      }
      activeConfig = parsedActive.data;
    }

    const jobs = await this.repositories.jobs.listComplete();
    const draftCounts = emptyCounts();
    const activeCounts: MutableCounts | null = activeConfig === null ? null : emptyCounts();
    const reasonCounts = new Map<string, number>();
    let changedJobs = 0;

    for (const job of jobs) {
      const jobInput: JobInput = {
        title: job.title,
        company: job.company,
        location: job.location,
        description: job.description,
      };

      const draftResult = evaluateJob(draftConfig, jobInput);
      increment(draftCounts, draftResult.overallOutcome);
      for (const reason of draftResult.rejectionReasons) {
        reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
      }

      if (activeConfig !== null && activeCounts !== null) {
        const activeResult = evaluateJob(activeConfig, jobInput);
        increment(activeCounts, activeResult.overallOutcome);
        if (activeResult.overallOutcome !== draftResult.overallOutcome) {
          changedJobs += 1;
        }
      }
    }

    const topRejectionReasons = [...reasonCounts.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => (b.count === a.count ? a.reason.localeCompare(b.reason) : b.count - a.count))
      .slice(0, TOP_REJECTION_REASONS);

    return {
      jobsEvaluated: jobs.length,
      draft: draftCounts,
      active: activeCounts,
      delta:
        activeCounts === null
          ? null
          : {
              accepted: draftCounts.accepted - activeCounts.accepted,
              rejected: draftCounts.rejected - activeCounts.rejected,
              error: draftCounts.error - activeCounts.error,
            },
      changedJobs: activeCounts === null ? null : changedJobs,
      topRejectionReasons,
    };
  }
}
