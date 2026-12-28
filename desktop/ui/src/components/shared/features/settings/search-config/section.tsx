import { Separator } from '@/components/ui/separator';
import { cn } from 'cn';

export interface SectionDividerProps {
  /**
   * Extra classes for the wrapper. The default `px-4` matches the padded
   * settings layout; a page that already sits inside a padded container passes
   * `px-0` so the rule spans the same width as its content.
   */
  readonly className?: string;
}

export function SectionDivider({ className }: SectionDividerProps) {
  return (
    <div data-slot="section-divider" className={cn('px-4 my-6', className)}>
      <Separator />
    </div>
  );
}
