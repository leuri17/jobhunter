import { type Repositories } from '../persistence/repositories/index.js';
import { calculateFilterConfigContentHash } from './content-hash.js';
import { InvalidFilterConfigError } from './errors.js';
import { persistFilterConfig } from './persist.js';
import { JobFilterConfigSchema, normalizeJobFilterConfig, type JobFilterConfig } from './schema.js';

type FilterConfigurationRow = NonNullable<
  Awaited<ReturnType<Repositories['filterConfigurations']['findActive']>>
>;

export interface FilterConfigSnapshot {
  readonly id: number;
  readonly schemaVersion: number;
  readonly contentHash: string;
  readonly createdAt: string;
  readonly config: JobFilterConfig;
}

export interface FilterConfigVersionEntry {
  readonly id: number;
  readonly schemaVersion: number;
  readonly contentHash: string;
  readonly createdAt: string;
  readonly active: boolean;
  readonly config: JobFilterConfig | null;
  readonly invalid: boolean;
}

export type SaveFilterConfigResult =
  | {
      readonly kind: 'saved';
      readonly filter: FilterConfigSnapshot;
      readonly invalidatedFilterResults: number;
    }
  | {
      readonly kind: 'unchanged';
      readonly filter: FilterConfigSnapshot;
      readonly invalidatedFilterResults: 0;
    };

export interface FiltersManagementServiceOptions {
  readonly repositories: Repositories;
  /** Override the wall-clock for tests; defaults to `() => new Date()`. */
  readonly now?: () => Date;
}

/**
 * Read/write surface over `filter_configuration_versions` for the desktop
 * Filters page.
 *
 * Unlike `ConfigureFiltersService` this service has no prompt seam and no
 * profile gate: filter configuration must be editable before — and
 * without — a profile or an AI provider. Saving an already-active config
 * is a no-op: no new version row, no `filter_results` invalidation.
 */
export class FiltersManagementService {
  private readonly repositories: Repositories;
  private readonly now: () => Date;

  constructor(options: FiltersManagementServiceOptions) {
    this.repositories = options.repositories;
    this.now = options.now ?? ((): Date => new Date());
  }

  async getActive(): Promise<FilterConfigSnapshot | null> {
    const row = await this.repositories.filterConfigurations.findActive();
    return row === null ? null : toSnapshot(row);
  }

  async listVersions(): Promise<readonly FilterConfigVersionEntry[]> {
    const rows = await this.repositories.filterConfigurations.list();
    return [...rows]
      .sort((a, b) => b.id - a.id)
      .map((row) => {
        const parsed = JobFilterConfigSchema.safeParse(row.configJson);
        return {
          id: row.id,
          schemaVersion: row.schemaVersion,
          contentHash: row.contentHash,
          createdAt: row.createdAt,
          active: row.active,
          config: parsed.success ? parsed.data : null,
          invalid: !parsed.success,
        };
      });
  }

  async save(input: unknown): Promise<SaveFilterConfigResult> {
    const parsed = JobFilterConfigSchema.safeParse(input);
    if (!parsed.success) {
      throw new InvalidFilterConfigError(
        `Filter configuration failed schema validation: ${parsed.error.message}`,
        { issues: parsed.error.issues },
      );
    }

    const normalized = normalizeJobFilterConfig(parsed.data);
    const active = await this.repositories.filterConfigurations.findActive();
    if (active !== null && active.contentHash === calculateFilterConfigContentHash(normalized)) {
      return { kind: 'unchanged', filter: toSnapshot(active), invalidatedFilterResults: 0 };
    }

    const persisted = await persistFilterConfig(this.repositories, parsed.data, this.now);
    const saved = await this.repositories.filterConfigurations.findById(
      persisted.filterConfigVersionId,
    );
    if (saved === null) {
      throw new InvalidFilterConfigError(
        `Persisted filter configuration (id=${persisted.filterConfigVersionId}) could not be read back.`,
        { filterConfigVersionId: persisted.filterConfigVersionId },
      );
    }

    return {
      kind: 'saved',
      filter: toSnapshot(saved),
      invalidatedFilterResults: persisted.invalidatedFilterResults,
    };
  }
}

function toSnapshot(row: FilterConfigurationRow): FilterConfigSnapshot {
  const parsed = JobFilterConfigSchema.safeParse(row.configJson);
  if (!parsed.success) {
    throw new InvalidFilterConfigError(
      `Persisted filter configuration (id=${row.id}) failed schema validation: ${parsed.error.message}`,
      { filterConfigVersionId: row.id, issues: parsed.error.issues },
    );
  }
  return {
    id: row.id,
    schemaVersion: row.schemaVersion,
    contentHash: row.contentHash,
    createdAt: row.createdAt,
    config: parsed.data,
  };
}
