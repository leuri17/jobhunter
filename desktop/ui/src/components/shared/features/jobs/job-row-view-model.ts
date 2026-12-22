import type { JobListDecision, JobListRow } from '@jobhunter/core/inspection';
import { formatRelativeAge } from './relative-age';

export type JobVerdict = 'accepted' | 'rejected' | 'error' | 'none';

export interface JobRowDiagnostic {
  readonly label: string;
  readonly value: string;
}

interface JobRowBase {
  readonly id: string;
  readonly internalId: number;
  readonly title: string;
  readonly firstDiscoveredAt: string;
  /** Relative age of `firstDiscoveredAt` — every row shows it. */
  readonly age: string;
  readonly decision: JobListDecision;
  readonly score: number | null;
  readonly displayScore: string | null;
  readonly extraction: 'complete' | 'partial' | 'failed';
}

export type JobRowViewModel =
  | (JobRowBase & {
      readonly kind: 'job';
      readonly company: string | null;
      readonly location: string | null;
      readonly verdict: JobVerdict;
      readonly rejectionReasons: readonly string[];
    })
  | (JobRowBase & {
      readonly kind: 'problem';
      readonly company: string | null;
      readonly diagnostics: readonly JobRowDiagnostic[];
    })
  | {
      readonly kind: 'excluded';
      readonly state: 'failed';
      readonly reason: string;
    };

type JobShapedRow = Exclude<JobListRow, { state: 'failed' }>;

/** The stored placeholder for a missing title; the terminal table prints it. */
const UNTITLED_PLACEHOLDER = '—';

/** The label a row shows for itself — an untitled job still needs a name. */
export function rowTitle(row: JobRowViewModel): string {
  if (row.kind === 'excluded') return 'Discovery error';
  const title = row.title.trim();
  return title === '' || title === UNTITLED_PLACEHOLDER ? 'Untitled job' : row.title;
}

const FAILED_EXCLUSION =
  'Discovery errors have no job to show — they belong to the run that produced them.';

function common(
  row: JobShapedRow,
  title: string,
  firstDiscoveredAt: string,
  now: number,
): JobRowBase {
  return {
    id: row.id,
    internalId: row.internalId,
    title,
    firstDiscoveredAt,
    age: formatRelativeAge(firstDiscoveredAt, now),
    decision: row.decision,
    score: row.score,
    displayScore: row.displayScore,
    extraction: row.extraction,
  };
}

/**
 * Project one `JobListRow` variant onto the shape the list renders. The switch
 * is exhaustive: adding a variant to the union breaks the build here instead of
 * silently dropping its rows.
 */
export function toJobRowViewModel(row: JobListRow, now: number = Date.now()): JobRowViewModel {
  switch (row.state) {
    case 'all':
      return {
        ...common(row, row.title, row.firstDiscoveredAt, now),
        kind: 'job',
        company: row.company,
        location: row.location,
        verdict: row.filter === '—' ? 'none' : row.filter,
        rejectionReasons: row.rejectionReasons,
      };
    case 'scored':
      return {
        ...common(row, row.title, row.firstDiscoveredAt, now),
        kind: 'job',
        company: row.company,
        location: row.location,
        verdict: 'none',
        rejectionReasons: [],
      };
    case 'accepted':
      return {
        ...common(row, row.title, row.firstDiscoveredAt, now),
        kind: 'job',
        company: row.company,
        location: row.location,
        verdict: 'accepted',
        rejectionReasons: [],
      };
    case 'rejected':
      return {
        ...common(row, row.title, row.firstDiscoveredAt, now),
        kind: 'job',
        company: row.company,
        location: row.location,
        verdict: 'rejected',
        rejectionReasons: row.rejectionReasons,
      };
    case 'unscored':
      return {
        ...common(row, row.title, row.firstDiscoveredAt, now),
        kind: 'job',
        company: row.company,
        location: row.location,
        verdict: 'accepted',
        rejectionReasons: [],
      };
    case 'partial':
      return {
        ...common(row, row.availableTitle, row.discoveredAt, now),
        kind: 'problem',
        company: null,
        diagnostics: [
          { label: 'LinkedIn id', value: row.linkedinJobId },
          {
            label: 'Missing',
            value: row.missingFields.length === 0 ? 'none' : row.missingFields.join(', '),
          },
          { label: 'Error', value: row.errorCode },
        ],
      };
    case 'filter-errors':
      return {
        ...common(row, row.title, row.firstDiscoveredAt, now),
        kind: 'problem',
        company: row.company,
        diagnostics: [
          { label: 'Error', value: row.errorCode },
          { label: 'Last attempt', value: formatRelativeAge(row.lastAttemptAt, now) },
        ],
      };
    case 'scoring-errors':
      return {
        ...common(row, row.title, row.firstDiscoveredAt, now),
        kind: 'problem',
        company: row.company,
        diagnostics: [
          { label: 'Error', value: row.errorCode },
          { label: 'Attempts', value: String(row.attempts) },
          { label: 'Last attempt', value: formatRelativeAge(row.lastAttemptAt, now) },
        ],
      };
    case 'failed':
      return { kind: 'excluded', state: 'failed', reason: FAILED_EXCLUSION };
    default: {
      const exhaustive: never = row;
      void exhaustive;
      throw new Error('unhandled job list row');
    }
  }
}
