import { BookmarkIcon, EyeOffIcon, SendIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from 'cn';

export type TriageBadgeState = 'saved' | 'applied' | 'hidden' | 'new';

const LABELS: Record<TriageBadgeState, string> = {
  saved: 'Saved',
  applied: 'Applied',
  hidden: 'Hidden',
  new: 'New',
};

interface TriageStatusBadgeProps {
  readonly state: TriageBadgeState;
  readonly className?: string;
}

export function TriageStatusBadge({ state, className }: TriageStatusBadgeProps) {
  return (
    <Badge variant="outline" className={cn('gap-1.5 text-[11px]', className)}>
      {state === 'saved' && <BookmarkIcon className="size-3" aria-hidden />}
      {state === 'applied' && <SendIcon className="size-3" aria-hidden />}
      {state === 'hidden' && <EyeOffIcon className="size-3" aria-hidden />}
      {state === 'new' && (
        <span className="size-1.5 rounded-full bg-muted-foreground" aria-hidden />
      )}
      <span className="sr-only">Triage status: </span>
      <span>{LABELS[state]}</span>
    </Badge>
  );
}
