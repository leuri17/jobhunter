import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface JobDetailNavProps {
  /** The job the page is showing. */
  readonly currentId: string;
  /** The ids on the page of the current result set, in order. */
  readonly rowIds: readonly string[];
  /** The result set's offset, so the position counts from the first page. */
  readonly offset: number;
  readonly total: number;
  readonly onOpenJob: (jobId: string) => void;
  readonly onBack: () => void;
}

/**
 * Prev / next, scoped to the result set the user came from. When the job is not
 * on the current page — a deep link with a mismatched `page`, or a job that has
 * since left the default view — both directions are disabled and "Back to list"
 * is the only way out.
 */
export function JobDetailNav({
  currentId,
  rowIds,
  offset,
  total,
  onOpenJob,
  onBack,
}: JobDetailNavProps) {
  const index = rowIds.indexOf(currentId);
  const onPage = index !== -1;
  const previousId = onPage ? (rowIds[index - 1] ?? null) : null;
  const nextId = onPage ? (rowIds[index + 1] ?? null) : null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={previousId === null}
        onClick={() => {
          if (previousId !== null) onOpenJob(previousId);
        }}
      >
        <ChevronLeftIcon data-icon="inline-start" aria-hidden />
        Previous job
      </Button>
      {onPage && (
        <p className="text-sm text-muted-foreground">{`${offset + index + 1} of ${total}`}</p>
      )}
      <Button
        variant="outline"
        size="sm"
        disabled={nextId === null}
        onClick={() => {
          if (nextId !== null) onOpenJob(nextId);
        }}
      >
        Next job
        <ChevronRightIcon data-icon="inline-end" aria-hidden />
      </Button>
      <Button variant="ghost" size="sm" onClick={onBack}>
        Back to list
      </Button>
    </div>
  );
}
