import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { NormalizationChange } from './draft';

export interface NormalizationNoticeProps {
  readonly changes: readonly NormalizationChange[];
}

function quoteAll(entries: readonly string[]): string {
  return entries.map((entry) => `'${entry}'`).join(', ');
}

/**
 * Shows what saving will change in the draft before it happens, so
 * normalization (trim, case-insensitive dedupe, drop empties, sort) is
 * never applied silently.
 */
export function NormalizationNotice({ changes }: NormalizationNoticeProps) {
  if (changes.length === 0) return null;

  return (
    <Alert>
      <AlertTitle>Saving will tidy these lists</AlertTitle>
      <AlertDescription>
        <ul className="flex flex-col gap-1">
          {changes.map((change) => (
            <li key={change.list}>
              {`${change.list}: ${change.before} ${change.before === 1 ? 'entry' : 'entries'} → ${change.after} saved.`}
              {change.dropped.length > 0 && ` Dropped: ${quoteAll(change.dropped)}.`}
              {change.trimmed.length > 0 && ` Trimmed: ${quoteAll(change.trimmed)}.`}
              {change.reordered && ' Sorted alphabetically.'}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
