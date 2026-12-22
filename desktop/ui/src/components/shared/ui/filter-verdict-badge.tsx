import { CircleCheckIcon, CircleXIcon, MinusIcon, TriangleAlertIcon } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from 'cn';

export type FilterVerdict = 'accepted' | 'rejected' | 'error' | 'none';

interface VerdictPresentation {
  readonly label: string;
  readonly className: string;
  readonly Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** Icon + text, never colour alone. */
const VERDICTS: Readonly<Record<FilterVerdict, VerdictPresentation>> = {
  accepted: {
    label: 'Accepted',
    className: 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400',
    Icon: CircleCheckIcon,
  },
  rejected: {
    label: 'Rejected',
    className: 'border-destructive/40 text-destructive',
    Icon: CircleXIcon,
  },
  error: {
    label: 'Filter error',
    className: 'border-amber-500/40 text-amber-600 dark:text-amber-400',
    Icon: TriangleAlertIcon,
  },
  none: {
    label: 'Not filtered',
    className: 'border-border text-muted-foreground',
    Icon: MinusIcon,
  },
};

interface FilterVerdictBadgeProps {
  readonly verdict: FilterVerdict;
  readonly className?: string;
}

export function FilterVerdictBadge({ verdict, className }: FilterVerdictBadgeProps) {
  const { label, className: tone, Icon } = VERDICTS[verdict];
  return (
    <Badge variant="outline" className={cn('gap-1.5 text-[11px]', tone, className)}>
      <Icon className="size-3" aria-hidden />
      <span className="sr-only">Filter verdict: </span>
      <span>{label}</span>
    </Badge>
  );
}
