import { resolveJobIdentifier } from '../persistence/identifiers.js';
import type { Repositories } from '../persistence/repositories/index.js';
import { TriageNotFoundError, TriageValidationError } from './errors.js';
import {
  BulkJobDecisionsInputSchema,
  SetJobDecisionInputSchema,
  type TriageStatus,
} from './schema.js';

export interface JobDecision {
  readonly jobId: number;
  readonly status: TriageStatus | null;
  readonly note: string | null;
  readonly seenAt: string | null;
  readonly updatedAt: string;
}

export interface JobDecisionServiceOptions {
  readonly repositories: Repositories;
  readonly now?: () => Date;
}

/**
 * Reads and writes the user's triage decisions.
 *
 * Every write marks the job seen; `seenAt` itself is first-seen and is owned
 * by the repository. A bulk status change validates every id before writing
 * anything, so one unknown id leaves the other jobs untouched.
 */
export class JobDecisionService {
  private readonly repositories: Repositories;
  private readonly now: () => Date;

  constructor(options: JobDecisionServiceOptions) {
    this.repositories = options.repositories;
    this.now = options.now ?? (() => new Date());
  }

  async getDecision(identifier: string): Promise<JobDecision | null> {
    const jobId = await this.resolveJobId(identifier);
    const row = await this.repositories.jobDecisions.findByJobId(jobId);
    return row === null
      ? null
      : {
          jobId: row.jobId,
          status: row.status,
          note: row.note,
          seenAt: row.seenAt,
          updatedAt: row.updatedAt,
        };
  }

  async setDecision(identifier: string, input: unknown): Promise<JobDecision> {
    const parsed = SetJobDecisionInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new TriageValidationError('triage_invalid_input', 'The decision could not be read.', {
        issues: parsed.error.issues,
      });
    }
    const jobId = await this.resolveJobId(identifier);
    const now = this.now().toISOString();
    const patch: { status?: TriageStatus | null; note?: string | null; seenAt?: string } = {
      seenAt: now,
    };
    if (parsed.data.status !== undefined) patch.status = parsed.data.status;
    if (parsed.data.note !== undefined) {
      const note = parsed.data.note;
      patch.note = note === null || note.trim() === '' ? null : note;
    }
    const row = await this.repositories.jobDecisions.upsert(jobId, patch, now);
    return {
      jobId: row.jobId,
      status: row.status,
      note: row.note,
      seenAt: row.seenAt,
      updatedAt: row.updatedAt,
    };
  }

  async bulkSetStatus(input: unknown): Promise<{ readonly updated: number }> {
    const parsed = BulkJobDecisionsInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new TriageValidationError('triage_invalid_input', 'The request could not be read.', {
        issues: parsed.error.issues,
      });
    }
    const { status } = parsed.data;
    const jobIds = [...new Set(parsed.data.jobIds)];
    const found = await this.repositories.jobs.findByIds(jobIds);
    const foundIds = new Set(found.map((row) => row.id));
    const missingJobIds = jobIds.filter((id) => !foundIds.has(id));
    if (missingJobIds.length > 0) {
      throw new TriageNotFoundError(
        'triage_job_not_found',
        `No job found for ${missingJobIds.length} of the supplied ids.`,
        { missingJobIds },
      );
    }
    const updated = await this.repositories.jobDecisions.bulkSetStatus(
      jobIds,
      status,
      this.now().toISOString(),
    );
    return { updated };
  }

  async markSeen(identifier: string): Promise<JobDecision> {
    const jobId = await this.resolveJobId(identifier);
    const row = await this.repositories.jobDecisions.markSeen(jobId, this.now().toISOString());
    return {
      jobId: row.jobId,
      status: row.status,
      note: row.note,
      seenAt: row.seenAt,
      updatedAt: row.updatedAt,
    };
  }

  private async resolveJobId(identifier: string): Promise<number> {
    let resolution: { readonly jobId?: number; readonly sourceJobId?: string };
    try {
      resolution = resolveJobIdentifier(identifier);
    } catch {
      throw new TriageValidationError(
        'triage_invalid_identifier',
        `"${identifier}" is not a valid job reference.`,
        { identifier },
      );
    }
    const row =
      resolution.jobId !== undefined
        ? await this.repositories.jobs.findById(resolution.jobId)
        : resolution.sourceJobId !== undefined
          ? await this.repositories.jobs.findBySourceJobId(resolution.sourceJobId)
          : null;
    if (row === null) {
      throw new TriageNotFoundError('triage_job_not_found', `No job found for "${identifier}".`, {
        identifier,
      });
    }
    return row.id;
  }
}
