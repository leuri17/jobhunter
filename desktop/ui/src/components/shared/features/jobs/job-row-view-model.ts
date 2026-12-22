import type { JobListDecision, JobListRow } from '@jobhunter/core/inspection';

import { describeRejectionReason } from '@/components/shared/features/filters/rejection-reasons';
import type { JobVerdict } from '@/components/shared/ui/filter-verdict-badge';

/**
 * One row of the Jobs list, flattened for rendering.
 *
 * The list renders two kinds of row: a job (with its verdict, score and
 * decision) and a problem (a job the pipeline could not finish). The mapping
 * is exhaustive over the `JobListRow` union, so a new row variant breaks the
 * build instead of being dropped from the page.
 */

export type JobExtraction = 'complete' | 'partial' | 'failed';

/** A job's score — `null` when the job has none. */
export interface JobScore {
  readonly value: number;
  readonly display: string;
}

export interface JobRowViewModel {
  readonly kind: 'job';
  readonly id: string;
  readonly internalId: number;
  readonly title: string;
  readonly company: string | null;
  readonly location: string | null;
  readonly discoveredAt: string;
  readonly age: string;
  readonly decision: JobListDecision;
  readonly score: JobScore | null;
  readonly extraction: JobExtraction | null;
  readonly verdict: JobVerdict;
  readonly rejectionReasons: readonly string[];
}

export interface ProblemRowViewModel {
  readonly kind: 'problem';
  readonly id: string;
  readonly internalId: number;
  readonly title: string;
  readonly detail: string;
  readonly errorCode: string;
  readonly decision: JobListDecision;
  readonly discoveredAt: string;
  readonly age: string;
}

export type JobRowView = JobRowViewModel | ProblemRowViewModel;

const RELATIVE_TIME = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/**
 * How long ago a job was discovered, as "3 days ago".
 *
 * `now` is injectable so the rendering stays deterministic in tests.
 */
export function relativeAge(iso: string, now: Date = new Date()): string {
  const timestamp = new Date(iso).getTime();
  if (Number.isNaN(timestamp)) return '';
  const days = Math.round((timestamp - now.getTime()) / 86_400_000);
  if (Math.abs(days) >= 1) return RELATIVE_TIME.format(days, 'day');
  const hours = Math.round((timestamp - now.getTime()) / 3_600_000);
  return RELATIVE_TIME.format(hours, 'hour');
}

function rejectionReasonsOf(rejectionReason: string): readonly string[] {
  if (rejectionReason.length === 0 || rejectionReason === '—') return [];
  return rejectionReason
    .split('; ')
    .filter((reason) => reason.length > 0)
    .map((reason) => describeRejectionReason(reason));
}

function jobRow(
  row: {
    readonly id: string;
    readonly internalId: number;
    readonly title: string;
    readonly company: string;
    readonly location: string;
    readonly decision: JobListDecision;
    readonly score: JobScore | null;
  },
  extras: {
    readonly discoveredAt: string;
    readonly verdict: JobVerdict;
    readonly extraction?: JobExtraction | null;
    readonly rejectionReasons?: readonly string[];
  },
  now: Date,
): JobRowViewModel {
  return {
    kind: 'job',
    id: row.id,
    internalId: row.internalId,
    title: row.title.length > 0 ? row.title : 'Untitled job',
    company: row.company.length > 0 ? row.company : null,
    location: row.location.length > 0 ? row.location : null,
    discoveredAt: extras.discoveredAt,
    age: relativeAge(extras.discoveredAt, now),
    decision: row.decision,
    score: row.score,
    extraction: extras.extraction ?? null,
    verdict: extras.verdict,
    rejectionReasons: extras.rejectionReasons ?? [],
  };
}

function scoreOf(score: number | null, displayScore: string | null): JobScore | null {
  if (score === null || displayScore === null) return null;
  return { value: score, display: displayScore };
}

/**
 * Flatten one `JobListRow` into the shape the list renders.
 *
 * Every variant of the union is handled: a variant that is not mapped is a
 * compile error, not a silently dropped row.
 */
export function toJobRowViewModel(row: JobListRow, now: Date = new Date()): JobRowView {
  switch (row.state) {
    case 'all':
      return jobRow(
        {
          id: row.id,
          internalId: row.internalId,
          title: row.title,
          company: row.company,
          location: row.location,
          decision: row.decision,
          score: scoreOf(row.score, row.displayScore),
        },
        {
          discoveredAt: row.firstDiscoveredAt,
          verdict: row.filter === '—' ? 'none' : row.filter,
          extraction: row.extraction,
        },
        now,
      );
    case 'scored':
      return jobRow(
        {
          id: row.id,
          internalId: row.internalId,
          title: row.title,
          company: row.company,
          location: row.location,
          decision: row.decision,
          score: { value: row.overallScore, display: row.displayScore },
        },
        { discoveredAt: row.firstDiscoveredAt, verdict: 'none' },
        now,
      );
    case 'accepted':
      return jobRow(
        {
          id: row.id,
          internalId: row.internalId,
          title: row.title,
          company: row.company,
          location: row.location,
          decision: row.decision,
          score: scoreOf(row.score, row.displayScore),
        },
        { discoveredAt: row.filteredAt, verdict: 'accepted' },
        now,
      );
    case 'rejected':
      return jobRow(
        {
          id: row.id,
          internalId: row.internalId,
          title: row.title,
          company: row.company,
          location: row.location,
          decision: row.decision,
          score: scoreOf(row.score, row.displayScore),
        },
        {
          discoveredAt: row.filteredAt,
          verdict: 'rejected',
          rejectionReasons: rejectionReasonsOf(row.rejectionReason),
        },
        now,
      );
    case 'unscored':
      return jobRow(
        {
          id: row.id,
          internalId: row.internalId,
          title: row.title,
          company: row.company,
          location: row.location,
          decision: row.decision,
          score: scoreOf(row.score, row.displayScore),
        },
        { discoveredAt: row.firstDiscoveredAt, verdict: 'none' },
        now,
      );
    case 'partial':
      return {
        kind: 'problem',
        id: row.id,
        internalId: row.internalId,
        title: row.availableTitle,
        detail:
          row.missingFields.length > 0
            ? `Missing ${row.missingFields.join(', ')}`
            : 'The job was only partly extracted',
        errorCode: row.errorCode,
        decision: row.decision,
        discoveredAt: row.discoveredAt,
        age: relativeAge(row.discoveredAt, now),
      };
    case 'filter-errors':
      return {
        kind: 'problem',
        id: row.id,
        internalId: row.internalId,
        title: row.title.length > 0 ? row.title : 'Untitled job',
        detail: 'The filters could not be evaluated for this job',
        errorCode: row.errorCode,
        decision: row.decision,
        discoveredAt: row.lastAttemptAt,
        age: relativeAge(row.lastAttemptAt, now),
      };
    case 'scoring-errors':
      return {
        kind: 'problem',
        id: row.id,
        internalId: row.internalId,
        title: row.title.length > 0 ? row.title : 'Untitled job',
        detail:
          row.attempts > 0
            ? `Scoring failed ${row.attempts} time${row.attempts === 1 ? '' : 's'}`
            : 'Scoring failed for this job',
        errorCode: row.errorCode,
        decision: row.decision,
        discoveredAt: row.lastAttemptAt,
        age: relativeAge(row.lastAttemptAt, now),
      };
    case 'failed':
      return {
        kind: 'problem',
        id: `discovery_error_${row.errorId}`,
        internalId: row.errorId,
        title: row.searchQuery,
        detail: row.diagnosticMessage,
        errorCode: row.errorCode,
        decision: { status: null, seen: false, hasNote: false },
        discoveredAt: row.discoveredAt,
        age: relativeAge(row.discoveredAt, now),
      };
    default: {
      const exhaustive: never = row;
      throw new Error(`unhandled job list row: ${JSON.stringify(exhaustive)}`);
    }
  }
}
