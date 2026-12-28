/**
 * Shared job-identifier resolution for the inspection services.
 *
 * `JobsShowService` and `JobsHistoryService` accept the same two forms —
 * `job_<int>` and the numeric LinkedIn `sourceJobId` — and answer the same two
 * inspection-typed errors. Keeping that contract in one place means a third
 * identifier form cannot be added to one service and forgotten in the other.
 */

import { InspectionNotFoundError } from '../errors.js';
import { resolveJobIdentifier } from '../../persistence/identifiers.js';
import type { JobRow } from '../../persistence/repositories/jobs.js';
import type { Repositories } from '../../persistence/repositories/index.js';

/**
 * Resolve an identifier to its job row.
 *
 * Throws `InspectionNotFoundError` (InvalidUsage = 2) when the identifier is
 * malformed (`jobs_show_invalid_identifier`) or matches no job
 * (`jobs_show_not_found`).
 */
export async function findJobForInspection(
  repositories: Repositories,
  identifier: string,
): Promise<JobRow> {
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
    resolution.jobId !== undefined ? await repositories.jobs.findById(resolution.jobId) : null;
  if (row === null && resolution.sourceJobId !== undefined) {
    row = await repositories.jobs.findBySourceJobId(resolution.sourceJobId);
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
  return row;
}
