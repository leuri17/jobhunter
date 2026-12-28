import { useMemo } from 'react';
import type { GetJobResponse } from '@/lib/types';
import { CollapsibleSection } from './collapsible-section';

export interface JobRawPayloadSectionProps {
  readonly payload: GetJobResponse;
}

/**
 * The stored payload, untruncated, as a secondary debug view. It is collapsed
 * because it is for pasting into a bug report, not for reading a job.
 */
export function JobRawPayloadSection({ payload }: JobRawPayloadSectionProps) {
  // Serialising on every render would re-stringify a large payload even while
  // the section sits collapsed.
  const json = useMemo(() => JSON.stringify(payload, null, 2), [payload]);

  return (
    <CollapsibleSection title="Raw payload">
      <pre className="max-h-96 overflow-auto pt-3 text-xs whitespace-pre-wrap text-muted-foreground">
        {json}
      </pre>
    </CollapsibleSection>
  );
}
