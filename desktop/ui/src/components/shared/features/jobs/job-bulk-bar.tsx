import { Button } from '@/components/ui/button';
import type { TriageStatus } from '@/lib/types';

export interface JobBulkBarProps {
  readonly count: number;
  readonly pending: boolean;
  readonly onSetStatus: (status: TriageStatus | null) => void;
  readonly onClearSelection: () => void;
}

const STATUS_ACTIONS: readonly { readonly label: string; readonly status: TriageStatus | null }[] =
  [
    { label: 'Saved', status: 'saved' },
    { label: 'Applied', status: 'applied' },
    { label: 'Hidden', status: 'hidden' },
    { label: 'Clear status', status: null },
  ];

/**
 * The sticky bar that replaces the pager while a selection exists. It only
 * ever writes triage status — no AI action is part of a bulk operation.
 */
export function JobBulkBar({ count, pending, onSetStatus, onClearSelection }: JobBulkBarProps) {
  if (count === 0) return null;

  return (
    <div
      role="group"
      aria-label="Bulk triage"
      className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t bg-background/95 py-3"
    >
      <p className="text-sm">{count === 1 ? '1 job selected' : `${count} jobs selected`}</p>
      {STATUS_ACTIONS.map((action) => (
        <Button
          key={action.label}
          size="sm"
          variant={action.status === null ? 'ghost' : 'outline'}
          disabled={pending}
          onClick={() => onSetStatus(action.status)}
        >
          {action.label}
        </Button>
      ))}
      <Button size="sm" variant="ghost" onClick={onClearSelection}>
        Clear selection
      </Button>
    </div>
  );
}
