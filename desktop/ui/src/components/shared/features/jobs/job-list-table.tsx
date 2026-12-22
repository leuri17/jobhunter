import { FilterVerdictBadge } from '@/components/shared/ui/filter-verdict-badge';
import { ScoreBadge } from '@/components/shared/ui/score-badge';
import { TriageStatusBadge } from '@/components/shared/ui/triage-status-badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { JobListDecision } from '@jobhunter/core/inspection';

import type { JobRowView } from './job-row-view-model';

interface JobListTableProps {
  readonly rows: readonly JobRowView[];
  /** The verdict badge is only useful where the verdict varies between rows. */
  readonly showVerdict: boolean;
  /** The score column is only useful where some rows carry a score. */
  readonly showScoreColumn: boolean;
  readonly selectedIds: ReadonlySet<number>;
  readonly onToggle: (index: number, shiftKey: boolean) => void;
  readonly onToggleAll: () => void;
  readonly onOpen: (index: number) => void;
}

/** The triage badge of a row — nothing for a job that was seen and not decided. */
function DecisionBadge({ decision }: { readonly decision: JobListDecision }) {
  if (decision.status !== null) return <TriageStatusBadge state={decision.status} />;
  if (!decision.seen) return <TriageStatusBadge state="new" />;
  return null;
}

function metaOf(row: JobRowView): string {
  const parts: string[] = [];
  if (row.kind === 'job') {
    if (row.company !== null) parts.push(row.company);
    if (row.location !== null) parts.push(row.location);
  }
  if (row.age.length > 0) parts.push(row.age);
  return parts.join(' · ');
}

/**
 * The job list.
 *
 * A job without a score renders no score at all — never a placeholder — and
 * a rejected job carries the reason the filters gave. The row buttons carry
 * `data-job-row-button` so the keyboard shortcuts can move between them.
 */
export function JobListTable({
  rows,
  showVerdict,
  showScoreColumn,
  selectedIds,
  onToggle,
  onToggleAll,
  onOpen,
}: JobListTableProps) {
  const allSelected = rows.length > 0 && rows.every((row) => selectedIds.has(row.internalId));

  return (
    <Table>
      <TableCaption className="sr-only">Jobs</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">
            <Checkbox
              checked={allSelected}
              aria-label={allSelected ? 'Clear the selection' : 'Select every job on this page'}
              onCheckedChange={() => onToggleAll()}
            />
          </TableHead>
          <TableHead>Job</TableHead>
          {showVerdict && <TableHead>Verdict</TableHead>}
          <TableHead>Status</TableHead>
          {showScoreColumn && <TableHead className="text-right">Score</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow key={row.id}>
            <TableCell>
              <Checkbox
                checked={selectedIds.has(row.internalId)}
                aria-label={`Select ${row.title}`}
                onClick={(event) => onToggle(index, event.shiftKey)}
              />
            </TableCell>
            <TableCell>
              <div className="flex flex-col gap-0.5">
                <button
                  type="button"
                  data-job-row-button
                  className="text-left text-sm font-medium break-words hover:underline"
                  onClick={() => onOpen(index)}
                >
                  {row.title}
                </button>
                {metaOf(row).length > 0 && (
                  <span className="text-xs text-muted-foreground">{metaOf(row)}</span>
                )}
                {row.kind === 'job' && row.rejectionReasons.length > 0 && (
                  <ul className="text-xs text-muted-foreground">
                    {row.rejectionReasons.slice(0, 3).map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                )}
                {row.kind === 'problem' && (
                  <span className="text-xs text-muted-foreground">
                    {row.detail} · {row.errorCode}
                  </span>
                )}
              </div>
            </TableCell>
            {showVerdict && (
              <TableCell>
                {row.kind === 'job' && <FilterVerdictBadge verdict={row.verdict} />}
              </TableCell>
            )}
            <TableCell>
              <DecisionBadge decision={row.decision} />
            </TableCell>
            {showScoreColumn && (
              <TableCell className="text-right">
                {row.kind === 'job' && row.score !== null ? (
                  <ScoreBadge
                    score={row.score}
                    displayScore={row.displayScore ?? String(row.score)}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">Not scored</span>
                )}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
