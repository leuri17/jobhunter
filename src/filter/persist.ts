import { type Repositories } from '../persistence/repositories/index.js';
import { formatError } from '../logging/format-error.js';
import { calculateFilterConfigContentHash } from './content-hash.js';
import { FilterStorageError, InvalidFilterConfigError } from './errors.js';
import {
  FILTER_SCHEMA_VERSION,
  JobFilterConfigSchema,
  normalizeJobFilterConfig,
  type JobFilterConfig,
} from './schema.js';

export interface PersistFilterConfigResult {
  readonly filterConfigVersionId: number;
  readonly contentHash: string;
  readonly createdAt: string;
  readonly invalidatedFilterResults: number;
}

/**
 * Persist a filter configuration as the new active version.
 *
 * Runs the canonical transition: validate → normalize → hash → insert
 * (inactive) → activate (atomic deactivate-then-activate) → invalidate
 * every `filter_results` row tied to the previously active version.
 *
 * The caller owns the decision to write; this helper never compares the
 * incoming config against the active one. Storage failures surface as
 * `FilterStorageError`, schema failures as `InvalidFilterConfigError`.
 */
export async function persistFilterConfig(
  repositories: Repositories,
  config: JobFilterConfig,
  now: () => Date,
): Promise<PersistFilterConfigResult> {
  const parsed = JobFilterConfigSchema.safeParse(config);
  if (!parsed.success) {
    throw new InvalidFilterConfigError(
      `Filter configuration failed schema validation: ${parsed.error.message}`,
      { issues: parsed.error.issues },
    );
  }

  const normalized = normalizeJobFilterConfig(parsed.data);
  const contentHash = calculateFilterConfigContentHash(normalized);
  const createdAt = now().toISOString();
  const prior = await repositories.filterConfigurations.findActive();

  let filterConfigVersionId: number;
  try {
    filterConfigVersionId = await repositories.filterConfigurations.insert({
      schemaVersion: FILTER_SCHEMA_VERSION,
      contentHash,
      configJson: normalized,
      createdAt,
      active: false,
    });
    await repositories.filterConfigurations.activate(filterConfigVersionId);
  } catch (cause) {
    throw new FilterStorageError(
      `Failed to persist filter configuration: ${formatError(cause).message}`,
      {},
      cause instanceof Error ? cause : undefined,
    );
  }

  // `-1` matches no row, so a first-ever save invalidates nothing.
  const invalidatedFilterResults = await repositories.filterResults.invalidateByFilterConfigVersion(
    prior?.id ?? -1,
  );

  return { filterConfigVersionId, contentHash, createdAt, invalidatedFilterResults };
}
