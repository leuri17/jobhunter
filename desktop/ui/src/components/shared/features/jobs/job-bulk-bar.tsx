import { Button } from '@/components/ui/button';
import type { TriageStatus } from '@/lib/types';

interface JobBulkBarProps {
  readonly count: number;
  readonly pending: boolean;
  readonly onSetStatus: (status: TriageStatus | null) => void;
  readonly onClear: () => void;
}

/**
 * The bulk action bar.
 *
 * It replaces the pager while rows are selected. Every action here only
 * writes the user's own decision — none of them spends AI tokens.
 */
export function JobBulkBar({ count, pending, onSetStatus, onClear }: JobBulkBarProps) {
  return (
    <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background/95 p-3 backdrop-blur">
      <span className="text-sm">
        {count} {count === 1 ? 'job' : 'jobs'} selected
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={pending} onClick={() => onSetStatus('saved')}>
          Saved
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => onSetStatus('applied')}
        >
          Applied
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => onSetStatus('hidden')}
        >
          Hidden
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => onSetStatus(null)}>
          Clear status
        </Button>
        <Button size="sm" variant="ghost" onClick={onClear}>
          Clear selection
        </Button>
      </div>
    </div>
  );
}
