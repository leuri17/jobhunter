import { type Repositories } from '../persistence/repositories/index.js';
import { NoActiveFilterConfigError } from './errors.js';
import { type JobInput } from './evaluate.js';
import { FilterApplyService } from './service.js';

export interface RefilterResult {
  readonly total: number;
  readonly rerun: number;
  readonly reused: number;
  readonly accepted: number;
  readonly rejected: number;
  readonly error: number;
}

export interface RefilterJobsServiceOptions {
  readonly repositories: Repositories;
  /** Override the wall-clock for tests; defaults to `() => new Date()`. */
  readonly now?: () => Date;
}

/**
 * Re-applies the active filter configuration to every complete job.
 *
 * Filter-only by construction: it drives `FilterApplyService` (the cache
 * ledger) and touches nothing else — no scoring, no AI provider, no API
 * key, no profile requirement. Jobs whose stored result already matches
 * the active configuration are reused, not rewritten.
 */
export class RefilterJobsService {
  private readonly repositories: Repositories;
  private readonly now: () => Date;

  constructor(options: RefilterJobsServiceOptions) {
    this.repositories = options.repositories;
    this.now = options.now ?? ((): Date => new Date());
  }

  async execute(): Promise<RefilterResult> {
    const activeConfig = await this.repositories.filterConfigurations.findActive();
    if (activeConfig === null) {
      throw new NoActiveFilterConfigError();
    }

    const applyService = new FilterApplyService({ repositories: this.repositories, now: this.now });
    const jobs = await this.repositories.jobs.listComplete();

    let rerun = 0;
    let reused = 0;
    let accepted = 0;
    let rejected = 0;
    let error = 0;

    for (const job of jobs) {
      const jobInput: JobInput = {
        title: job.title,
        company: job.company,
        location: job.location,
        description: job.description,
      };
      const result = await applyService.apply({ jobId: job.id, job: jobInput });
      if (result.reused) {
        reused += 1;
      } else {
        rerun += 1;
      }
      if (result.outcome === 'accepted') accepted += 1;
      else if (result.outcome === 'rejected') rejected += 1;
      else error += 1;
    }

    return { total: jobs.length, rerun, reused, accepted, rejected, error };
  }
}
