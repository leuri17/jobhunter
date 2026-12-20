import {
  DEFAULT_JOB_FILTER_CONFIG,
  normalizeJobFilterConfig,
  type JobFilterConfig,
} from '@jobhunter/core/filter/schema';

export interface DroppedEntry {
  readonly entry: string;
  /** The entry it duplicates case-insensitively, or `null` when it is empty after trimming. */
  readonly duplicateOf: string | null;
}

export interface NormalizationChange {
  readonly list: string;
  readonly before: number;
  readonly after: number;
  /** Entries saving will drop: empty after trimming, or a case-insensitive duplicate. */
  readonly dropped: readonly DroppedEntry[];
  /** Entries saving will store trimmed. */
  readonly trimmed: readonly string[];
  /** True when the surviving entries will be re-sorted. */
  readonly reordered: boolean;
}

const LISTS = [
  { label: 'Excluded companies', read: (config: JobFilterConfig) => config.excludedCompanies },
  {
    label: 'Title — excluded keywords',
    read: (config: JobFilterConfig) => config.title.excludedKeywords,
  },
  {
    label: 'Title — required any keywords',
    read: (config: JobFilterConfig) => config.title.requiredAnyKeywords,
  },
  {
    label: 'Description — excluded keywords',
    read: (config: JobFilterConfig) => config.description.excludedKeywords,
  },
  {
    label: 'Description — required any keywords',
    read: (config: JobFilterConfig) => config.description.requiredAnyKeywords,
  },
  { label: 'Accepted languages', read: (config: JobFilterConfig) => config.languages.accepted },
] as const;

/** A fresh accept-all draft, safe to mutate. */
export function emptyDraft(): JobFilterConfig {
  return {
    schemaVersion: DEFAULT_JOB_FILTER_CONFIG.schemaVersion,
    excludedCompanies: [],
    title: { excludedKeywords: [], requiredAnyKeywords: [] },
    description: { excludedKeywords: [], requiredAnyKeywords: [] },
    seniority: { maximum: null },
    languages: { accepted: [], rejectWhenExplicitlyRequiresOtherLanguage: false },
  };
}

/** Key-order-independent serialization, used for dirty checks and preview staleness. */
export function draftKey(config: JobFilterConfig): string {
  return stableStringify(config);
}

export function isDirty(draft: JobFilterConfig, baseline: JobFilterConfig): boolean {
  return draftKey(draft) !== draftKey(baseline);
}

export function normalizeDraft(draft: JobFilterConfig): JobFilterConfig {
  return normalizeJobFilterConfig(draft);
}

/**
 * What saving would change in the draft, per list. Empty when the draft is
 * already in normalized form, so the page can show the user what
 * normalization does instead of applying it silently.
 */
export function describeNormalization(draft: JobFilterConfig): readonly NormalizationChange[] {
  const normalized = normalizeDraft(draft);
  const changes: NormalizationChange[] = [];

  for (const list of LISTS) {
    const before = list.read(draft);
    const after = list.read(normalized);

    const seen = new Map<string, string>();
    const dropped: DroppedEntry[] = [];
    const trimmed: string[] = [];
    const surviving: string[] = [];

    for (const raw of before) {
      const value = raw.trim();
      const key = value.toLowerCase();
      if (key.length === 0) {
        dropped.push({ entry: raw, duplicateOf: null });
        continue;
      }
      const kept = seen.get(key);
      if (kept !== undefined) {
        dropped.push({ entry: raw, duplicateOf: kept });
        continue;
      }
      seen.set(key, value);
      if (value !== raw) trimmed.push(raw);
      surviving.push(value);
    }

    const reordered =
      surviving.length === after.length && surviving.some((value, index) => after[index] !== value);

    if (dropped.length > 0 || trimmed.length > 0 || reordered) {
      changes.push({
        list: list.label,
        before: before.length,
        after: after.length,
        dropped,
        trimmed,
        reordered,
      });
    }
  }

  return changes;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
