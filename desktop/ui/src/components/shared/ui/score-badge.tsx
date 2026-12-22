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
      ? 'text-emerald-600 dark:text-emerald-400'
      : score >= 50
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-muted-foreground';
  return (
    <span className={cn('font-mono text-xs tabular-nums', tone, className)}>{displayScore}</span>
  );
}
