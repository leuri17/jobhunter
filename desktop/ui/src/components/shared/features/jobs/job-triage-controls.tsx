import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { TriageStatus } from '@/lib/types';

export interface JobTriageControlsProps {
  readonly status: TriageStatus | null;
  readonly pending: boolean;
  readonly onSetStatus: (status: TriageStatus | null) => void;
}

type TriageChoice = TriageStatus | 'clear';

const CHOICES: readonly { readonly value: TriageChoice; readonly label: string }[] = [
  { value: 'saved', label: 'Saved' },
  { value: 'applied', label: 'Applied' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'clear', label: 'Clear' },
];

/**
 * The status segmented control in the detail header. The current status is the
 * pressed choice; `Clear` is an action, so it is never pressed. Clicking the
 * pressed choice again clears it too, which is what a single-select toggle
 * group does natively.
 */
export function JobTriageControls({ status, pending, onSetStatus }: JobTriageControlsProps) {
  return (
    <ToggleGroup
      aria-label="Triage status"
      variant="outline"
      size="sm"
      value={status === null ? [] : [status]}
      onValueChange={(next) => {
        const choice = next[0];
        onSetStatus(choice === undefined || choice === 'clear' ? null : (choice as TriageStatus));
      }}
      disabled={pending}
    >
      {CHOICES.map((choice) => (
        <ToggleGroupItem key={choice.value} value={choice.value}>
          {choice.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
