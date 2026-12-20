import { Button } from '@/components/ui/button';
import {
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { cn } from 'cn';
import type { FilterPreviewResult } from '@/lib/types';
import { describeRejectionReason } from './rejection-reasons';

export interface PreviewSectionProps {
  readonly preview: FilterPreviewResult | null;
  /** True when the draft changed after the last preview ran. */
  readonly stale: boolean;
  readonly pending: boolean;
  readonly onRun: () => void;
}

const STATS = [
  { key: 'accepted', label: 'Accepted' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'error', label: 'Errors' },
] as const;

function formatDelta(delta: number): string {
  if (delta === 0) return '(0)';
  return delta > 0 ? `(+${delta})` : `(−${Math.abs(delta)})`;
}

function pluralJobs(count: number): string {
  return `${count} ${count === 1 ? 'job' : 'jobs'}`;
}

export function PreviewSection({ preview, stale, pending, onRun }: PreviewSectionProps) {
  return (
    <>
      <CardHeader>
        <CardTitle>Preview</CardTitle>
        <CardDescription>
          Runs your draft rules against the jobs already in JobHunter. Nothing is saved and no AI
          provider is called.
        </CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" disabled={pending} onClick={onRun}>
            {stale ? 'Run preview again' : 'Run preview'}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {pending && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner />
            Running the preview…
          </p>
        )}
        {stale && (
          <p className="text-sm text-amber-400">You changed the rules since this preview ran.</p>
        )}

        {preview === null ? (
          <p className="text-sm text-muted-foreground">
            Run the preview to see how your draft rules would treat the jobs you already have.
          </p>
        ) : preview.jobsEvaluated === 0 ? (
          <p className="text-sm text-muted-foreground">
            No jobs to preview yet. Run the pipeline once to collect jobs, then come back.
          </p>
        ) : (
          <>
            <p className={cn('text-sm', stale && 'text-muted-foreground')}>
              {`Evaluated ${pluralJobs(preview.jobsEvaluated)}.`}
            </p>

            <div className="grid grid-cols-3 divide-x divide-border rounded-lg border bg-card/50 p-3.5">
              {STATS.map(({ key, label }) => (
                <div key={key} className="px-4 first:pl-0 last:pr-0">
                  <p className="text-[11px] font-medium tracking-wider uppercase text-muted-foreground">
                    {label}
                  </p>
                  <p
                    className={cn(
                      'text-sm font-medium tabular-nums',
                      stale && 'text-muted-foreground',
                    )}
                  >
                    {preview.active === null
                      ? `${preview.draft[key]}`
                      : `${preview.active[key]} → ${preview.draft[key]}`}
                  </p>
                  {preview.delta !== null && (
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      {formatDelta(preview.delta[key])}
                    </p>
                  )}
                </div>
              ))}
            </div>
            {(preview.draft.error > 0 || (preview.active?.error ?? 0) > 0) && (
              <p className="text-xs text-muted-foreground">
                A rule failed to evaluate; these jobs are neither accepted nor rejected.
              </p>
            )}

            {preview.changedJobs !== null && (
              <p className={cn('text-sm', stale && 'text-muted-foreground')}>
                {`Jobs whose outcome changes: ${preview.changedJobs}`}
              </p>
            )}

            {preview.topRejectionReasons.length > 0 && (
              <div className="flex flex-col gap-2">
                <h2 className="text-sm font-medium">Top rejection reasons</h2>
                <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                  {preview.topRejectionReasons.map((entry) => (
                    <li key={entry.reason}>
                      {`${describeRejectionReason(entry.reason)} — ${pluralJobs(entry.count)}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </CardContent>
    </>
  );
}
