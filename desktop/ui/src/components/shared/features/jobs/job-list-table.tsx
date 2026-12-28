import { Link } from '@tanstack/react-router';
import { StickyNoteIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { FilterVerdictBadge } from '@/components/shared/ui/filter-verdict-badge';
import { NotScored, ScoreBadge } from '@/components/shared/ui/score-badge';
import {
  TriageStatusBadge,
  type TriageBadgeState,
} from '@/components/shared/ui/triage-status-badge';
import { describeRejectionReason } from '@/components/shared/features/filters/rejection-reasons';
import type { JobListDecision } from '@/lib/types';
import { rowTitle, type JobRowDiagnostic, type JobRowViewModel } from './job-row-view-model';
import type { JobState, JobsSearchPatch } from './jobs-search-schema';

const MAX_VISIBLE_REASONS = 3;

export interface JobListTableProps {
  readonly rows: readonly JobRowViewModel[];
  readonly state: JobState;
  readonly selected: ReadonlySet<number>;
  /** The search the detail link carries, so the detail page's prev/next matches this result set. */
  readonly linkSearch: JobsSearchPatch;
  readonly onToggleRow: (internalId: number, shiftKey: boolean) => void;
  readonly onToggleAll: () => void;
  readonly onRowFocus?: (index: number) => void;
}

function triageBadgeState(decision: JobListDecision): TriageBadgeState | null {
  if (decision.status !== null) return decision.status;
  return decision.seen ? null : 'new';
}

function RejectionReasons({ reasons }: { readonly reasons: readonly string[] }) {
  const shown = reasons.slice(0, MAX_VISIBLE_REASONS);
  const rest = reasons.slice(MAX_VISIBLE_REASONS);
  return (
    <ul className="mt-1 space-y-0.5 text-xs break-words text-muted-foreground">
      {shown.map((reason, index) => (
        <li key={`${reason}-${index}`}>{describeRejectionReason(reason)}</li>
      ))}
      {rest.length > 0 && (
        <li>
          <Tooltip>
            <TooltipTrigger className="underline">{`+${rest.length} more`}</TooltipTrigger>
            <TooltipContent>{rest.map(describeRejectionReason).join(' · ')}</TooltipContent>
          </Tooltip>
        </li>
      )}
    </ul>
  );
}

function Diagnostics({ diagnostics }: { readonly diagnostics: readonly JobRowDiagnostic[] }) {
  return (
    <p className="flex flex-wrap gap-x-2 text-xs break-words text-muted-foreground">
      {diagnostics.map((diagnostic) => (
        <span key={diagnostic.label}>
          {diagnostic.label}: {diagnostic.value}
        </span>
      ))}
    </p>
  );
}

function ExtractionBadge({ extraction }: { readonly extraction: 'partial' | 'failed' }) {
  return (
    <Badge
      variant="outline"
      className={
        extraction === 'failed'
          ? 'border-destructive/40 text-destructive'
          : 'border-amber-500/40 text-amber-600 dark:text-amber-400'
      }
    >
      {extraction === 'failed' ? 'Extraction failed' : 'Partial extraction'}
    </Badge>
  );
}

interface JobRowProps {
  readonly row: Exclude<JobRowViewModel, { kind: 'excluded' }>;
  readonly index: number;
  readonly showScoreColumn: boolean;
  readonly showVerdict: boolean;
  readonly selected: boolean;
  readonly linkSearch: JobsSearchPatch;
  readonly onToggleRow: (internalId: number, shiftKey: boolean) => void;
  readonly onRowFocus: ((index: number) => void) | undefined;
}

function JobRow({
  row,
  index,
  showScoreColumn,
  showVerdict,
  selected,
  linkSearch,
  onToggleRow,
  onRowFocus,
}: JobRowProps) {
  const title = rowTitle(row);
  const badgeState = triageBadgeState(row.decision);
  const { score, displayScore } = row;

  return (
    <TableRow data-state={selected ? 'selected' : undefined}>
      <TableCell className="w-8 py-2.5">
        <Checkbox
          checked={selected}
          aria-label={`Select ${title}`}
          onClick={(event) => onToggleRow(row.internalId, event.shiftKey)}
        />
      </TableCell>
      <TableCell className="whitespace-normal py-2.5">
        <Link
          to="/jobs/$jobId"
          params={{ jobId: row.id }}
          search={linkSearch}
          data-job-row-index={index}
          onFocus={() => onRowFocus?.(index)}
          className="break-words text-left text-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {title}
        </Link>
        {row.kind === 'job' ? (
          <>
            <p className="text-xs break-words text-muted-foreground">
              {[row.company, row.location, row.age]
                .filter((part) => part !== null && part !== '')
                .join(' · ')}
            </p>
            {row.rejectionReasons.length > 0 && <RejectionReasons reasons={row.rejectionReasons} />}
          </>
        ) : (
          <>
            <p className="text-xs break-words text-muted-foreground">
              {[row.company, row.age].filter((part) => part !== null && part !== '').join(' · ')}
            </p>
            <Diagnostics diagnostics={row.diagnostics} />
          </>
        )}
      </TableCell>
      <TableCell className="w-[180px] py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {badgeState !== null && <TriageStatusBadge state={badgeState} />}
          {row.decision.hasNote && (
            <span role="img" aria-label="Has a note" className="inline-flex">
              <StickyNoteIcon className="size-3.5 text-muted-foreground" aria-hidden />
            </span>
          )}
          {showVerdict && row.kind === 'job' && <FilterVerdictBadge verdict={row.verdict} />}
          {row.extraction !== 'complete' && <ExtractionBadge extraction={row.extraction} />}
          {!showScoreColumn && score !== null && displayScore !== null && (
            <ScoreBadge value={score} display={displayScore} />
          )}
        </div>
      </TableCell>
      {showScoreColumn && (
        <TableCell className="w-[72px] py-2.5 text-right">
          {score !== null && displayScore !== null ? (
            <ScoreBadge value={score} display={displayScore} />
          ) : (
            <NotScored />
          )}
        </TableCell>
      )}
    </TableRow>
  );
}

export function JobListTable({
  rows,
  state,
  selected,
  linkSearch,
  onToggleRow,
  onToggleAll,
  onRowFocus,
}: JobListTableProps) {
  const showScoreColumn = state === 'scored' || state === 'all';
  const showVerdict = state === 'all';
  const rendered = rows.filter(
    (row): row is Exclude<JobRowViewModel, { kind: 'excluded' }> => row.kind !== 'excluded',
  );
  const allSelected = rendered.length > 0 && rendered.every((row) => selected.has(row.internalId));
  const someSelected = rendered.some((row) => selected.has(row.internalId));

  return (
    <Table>
      <TableCaption className="sr-only">
        {state === 'all' ? 'Every job' : `Jobs in the ${state} view`}
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8">
            <Checkbox
              checked={allSelected}
              indeterminate={someSelected && !allSelected}
              aria-label="Select all jobs on this page"
              onClick={onToggleAll}
            />
          </TableHead>
          <TableHead>Job</TableHead>
          <TableHead className="w-[180px]">Status</TableHead>
          {showScoreColumn && <TableHead className="w-[72px] text-right">Score</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) =>
          row.kind === 'excluded' ? null : (
            <JobRow
              key={row.id}
              row={row}
              index={index}
              showScoreColumn={showScoreColumn}
              showVerdict={showVerdict}
              selected={selected.has(row.internalId)}
              linkSearch={linkSearch}
              onToggleRow={onToggleRow}
              onRowFocus={onRowFocus}
            />
          ),
        )}
      </TableBody>
    </Table>
  );
}
