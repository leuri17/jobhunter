import { useState, type ReactNode, type RefObject } from 'react';
import { ExternalLinkIcon, LinkIcon, TriangleAlertIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { openExternal } from '@/lib/open-external';
import type { GetJobResponse } from '@/lib/types';
import { formatRelativeAge } from './relative-age';

export interface JobDetailHeaderProps {
  readonly payload: GetJobResponse;
  /** The `h1` is the page's focus-on-arrival target. */
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  /** The Re-evaluate control; the page owns the dry-run dialog behind it. */
  readonly reevaluate?: ReactNode;
}

const FIELD_LABELS: readonly {
  readonly key: 'title' | 'company' | 'location' | 'description';
  readonly label: string;
}[] = [
  { key: 'title', label: 'title' },
  { key: 'company', label: 'company' },
  { key: 'location', label: 'location' },
  { key: 'description', label: 'description' },
];

function missingFields(payload: GetJobResponse): readonly string[] {
  return FIELD_LABELS.filter(({ key }) => payload[key] === null).map(({ label }) => label);
}

/**
 * The detail page's header: what the job is, where it came from, and the actions
 * that leave the app. It renders the job's own state — partial extraction and a
 * failed scoring attempt — because both change what the reader should expect
 * below.
 */
export function JobDetailHeader({ payload, headingRef, reevaluate }: JobDetailHeaderProps) {
  const [announcement, setAnnouncement] = useState('');
  const title =
    payload.title === null || payload.title.trim() === '' ? 'Untitled job' : payload.title;
  const missing = missingFields(payload);
  const scoreFailed = !payload.currentScore.success && payload.currentScore.errorCode !== null;

  const meta = [
    payload.company,
    payload.location,
    `first seen ${formatRelativeAge(payload.timestamps.firstDiscoveredAt)}`,
    `last seen ${formatRelativeAge(payload.timestamps.lastRediscoveryAt)}`,
  ].filter((part): part is string => part !== null && part !== '');

  async function openOnLinkedIn(): Promise<void> {
    try {
      await openExternal(payload.linkedinUrl);
    } catch {
      toast.add({ type: 'error', title: "Couldn't open the job on LinkedIn." });
    }
  }

  async function copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(payload.linkedinUrl);
      setAnnouncement('Link copied');
    } catch {
      toast.add({ type: 'error', title: "Couldn't copy the link." });
    }
  }

  return (
    <header className="flex flex-col gap-3">
      <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold break-words">
        {title}
      </h1>

      <p className="text-sm break-words text-muted-foreground">{meta.join(' · ')}</p>

      {payload.extractionStatus !== 'complete' && (
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="gap-1.5 border-amber-500/40 text-amber-600 dark:text-amber-400"
          >
            <TriangleAlertIcon className="size-3" aria-hidden />
            {payload.extractionStatus === 'failed' ? 'Extraction failed' : 'Partial extraction'}
          </Badge>
          {missing.length > 0 && (
            <p className="text-sm text-muted-foreground">{`Missing: ${missing.join(', ')}`}</p>
          )}
        </div>
      )}

      {scoreFailed && (
        <p className="text-sm break-words text-muted-foreground">
          {`Last scoring attempt failed (${payload.currentScore.errorCode})`}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void openOnLinkedIn()}>
          <ExternalLinkIcon data-icon="inline-start" aria-hidden />
          Open on LinkedIn
        </Button>
        <Button variant="outline" onClick={() => void copyLink()}>
          <LinkIcon data-icon="inline-start" aria-hidden />
          Copy link
        </Button>
        {reevaluate}
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>
    </header>
  );
}
