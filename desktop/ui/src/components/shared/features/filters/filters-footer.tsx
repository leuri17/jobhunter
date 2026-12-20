import { CircleCheck, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

export interface FiltersFooterProps {
  readonly isDirty: boolean;
  readonly invalid: boolean;
  readonly isSubmitting: boolean;
  readonly refiltering: boolean;
  readonly onDiscard: () => void;
  readonly onSave: () => void;
}

export function FiltersFooter({
  isDirty,
  invalid,
  isSubmitting,
  refiltering,
  onDiscard,
  onSave,
}: FiltersFooterProps) {
  return (
    <div className="sticky bottom-0 flex items-center justify-between gap-3 bg-background/95 p-4 backdrop-blur">
      <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        {isSubmitting ? (
          <>
            <Spinner className="size-4" />
            <span>Saving filters…</span>
          </>
        ) : refiltering ? (
          <>
            <Spinner className="size-4" />
            <span>Re-filtering jobs…</span>
          </>
        ) : invalid ? (
          <>
            <TriangleAlert className="size-4 text-destructive" aria-hidden="true" />
            <span className="text-destructive">Some rules need attention before saving</span>
          </>
        ) : isDirty ? (
          <span>Unsaved changes — saving creates a new filter version.</span>
        ) : (
          <>
            <CircleCheck className="size-4 text-emerald-500" aria-hidden="true" />
            <span>Filters are up to date.</span>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {isDirty && (
          <Button variant="ghost" onClick={onDiscard} disabled={isSubmitting}>
            Discard changes
          </Button>
        )}
        <Button onClick={onSave} disabled={!isDirty || invalid || isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Save filters'}
        </Button>
      </div>
    </div>
  );
}
