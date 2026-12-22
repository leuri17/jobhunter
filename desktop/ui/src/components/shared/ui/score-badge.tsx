import { Badge } from '@/components/ui/badge';
import { cn } from 'cn';

/**
 * A low score is information, not an error, so the tone never uses
 * `destructive` — only the outline colour changes.
 */
const TONE_CLASSES = {
  strong: 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400',
  middle: 'border-amber-500/40 text-amber-600 dark:text-amber-400',
  weak: 'border-border text-muted-foreground',
} as const;

function toneFor(value: number): keyof typeof TONE_CLASSES {
  if (value >= 75) return 'strong';
  if (value >= 50) return 'middle';
  return 'weak';
}

interface ScoreBadgeProps {
  readonly value: number;
  readonly display: string;
  readonly className?: string;
}

/** The score pill. Rendered only where a score exists. */
export function ScoreBadge({ value, display, className }: ScoreBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn('tabular-nums', TONE_CLASSES[toneFor(value)], className)}
    >
      <span className="sr-only">Score: </span>
      {display}
    </Badge>
  );
}

/**
 * "This row has no score" — real information, so it exists only inside the
 * score column of the `scored` / `all` views. Everywhere else a missing score
 * renders nothing at all.
 */
export function NotScored({ className }: { readonly className?: string }) {
  return <span className={cn('text-xs text-muted-foreground', className)}>Not scored</span>;
}
