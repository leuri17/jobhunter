import { describeRejectionReason } from '@/components/shared/features/filters/rejection-reasons';
import type { GetJobHistoryResponse } from '@/lib/types';
import { CollapsibleSection } from './collapsible-section';
import { formatRelativeAge } from './relative-age';

export interface JobHistorySectionProps {
  readonly history: GetJobHistoryResponse | undefined;
}

/**
 * Previous filter results and scores, collapsed. It renders only when there is
 * more than the current row — a job with a single verdict has no history to
 * show, and an empty disclosure would be noise.
 */
export function JobHistorySection({ history }: JobHistorySectionProps) {
  if (history === undefined) return null;
  const showFilters = history.filterResults.length > 1;
  const showScores = history.scoreResults.length > 1;
  if (!showFilters && !showScores) return null;

  return (
    <CollapsibleSection title="History">
      <div className="flex flex-col gap-4 pt-3">
        {showFilters && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Filter results</h3>
            <ul className="flex flex-col gap-2 text-sm">
              {history.filterResults.map((row) => (
                <li key={row.id} className="flex flex-col gap-0.5">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground">
                      {formatRelativeAge(row.timestamp)}
                    </span>
                    <span>{row.outcome}</span>
                    {row.active && <span className="text-xs text-muted-foreground">Current</span>}
                  </p>
                  {row.rejectionReasons.length > 0 && (
                    <ul className="list-disc pl-5 text-muted-foreground">
                      {row.rejectionReasons.map((reason, index) => (
                        <li key={`${reason}-${index}`}>{describeRejectionReason(reason)}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {showScores && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Scores</h3>
            <ul className="flex flex-col gap-2 text-sm">
              {history.scoreResults.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground">{formatRelativeAge(row.timestamp)}</span>
                  <span className="tabular-nums">{row.overallScore}</span>
                  <span className="text-muted-foreground">{row.model}</span>
                  {!row.success && row.errorCode !== null && (
                    <span className="text-muted-foreground">{`failed (${row.errorCode})`}</span>
                  )}
                  {row.active && <span className="text-xs text-muted-foreground">Current</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </CollapsibleSection>
  );
}
