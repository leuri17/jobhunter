import { CircleCheckIcon, CircleXIcon, TriangleAlertIcon } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { cn } from 'cn';
/** What the deterministic filters decided about a job. */
export type JobVerdict = 'accepted' | 'rejected' | 'error' | 'none';

const LABELS: Record<JobVerdict, string> = {
  accepted: 'Accepted',
  rejected: 'Rejected',
  error: 'Filter error',
  none: 'Not filtered',
};

/**
 * The filter verdict of a job: what the deterministic filters decided.
 *
 * The icon and the label carry the meaning — the colour only reinforces it.
 */
export function FilterVerdictBadge({
  verdict,
  className,
}: {
  readonly verdict: JobVerdict;
  readonly className?: string;
}) {
  const icon =
    verdict === 'accepted' ? (
      <CircleCheckIcon className="size-3" aria-hidden />
    ) : verdict === 'rejected' ? (
      <CircleXIcon className="size-3" aria-hidden />
    ) : verdict === 'error' ? (
      <TriangleAlertIcon className="size-3" aria-hidden />
    ) : null;

  const tone =
    verdict === 'accepted'
      ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
      : verdict === 'rejected'
        ? 'border-destructive/40 text-destructive'
        : verdict === 'error'
          ? 'border-amber-500/40 text-amber-600 dark:text-amber-400'
          : 'text-muted-foreground';

  return (
    <Badge variant="outline" className={cn('gap-1 text-[11px]', tone, className)}>
      {icon}
      {LABELS[verdict]}
    </Badge>
  );
}
