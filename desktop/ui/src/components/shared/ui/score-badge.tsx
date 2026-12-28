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

interface ScoreMeterProps {
  readonly label: string;
  readonly score: number;
  readonly explanation: string;
}

/**
 * One per-category score row: label · score · a thin bar · explanation.
 *
 * The bar is decoration for the same number the label carries, so it is
 * `aria-hidden` and the text does the talking.
 */
export function ScoreMeter({ label, score, explanation }: ScoreMeterProps) {
  const width = Math.min(100, Math.max(0, score));

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-sm tabular-nums text-muted-foreground">{score}</span>
      </div>
      <div
        data-slot="score-meter-bar"
        aria-hidden="true"
        className="h-1 w-full overflow-hidden rounded-full bg-primary/15"
      >
        <div
          data-slot="score-meter-fill"
          className="h-full rounded-full bg-primary"
          style={{ width: `${width}%` }}
        />
      </div>
      {explanation !== '' && (
        <p className="text-sm break-words text-muted-foreground">{explanation}</p>
      )}
    </div>
  );
}
