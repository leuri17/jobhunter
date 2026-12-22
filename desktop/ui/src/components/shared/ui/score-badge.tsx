import { Badge } from '@/components/ui/badge';
import { cn } from 'cn';

/**
 * A job's score.
 *
 * The badge is only rendered when the job has a score — a job without one
 * renders nothing at all, never a placeholder.
 */
export function ScoreBadge({
  score,
  displayScore,
  className,
}: {
  readonly score: number;
  readonly displayScore: string;
  readonly className?: string;
}) {
  const tone =
    score >= 75
      ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
      : score >= 50
        ? 'border-amber-500/40 text-amber-600 dark:text-amber-400'
        : 'text-muted-foreground';
  return (
    <Badge
      variant="outline"
      className={cn('gap-1 font-mono text-[11px] tabular-nums', tone, className)}
    >
      {displayScore}
    </Badge>
  );
}
