import { useState, type ReactNode } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { cn } from 'cn';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Item, ItemActions, ItemContent, ItemTitle } from '@/components/ui/item';

export interface CollapsibleSectionProps {
  readonly title: string;
  readonly children: ReactNode;
}

/**
 * The disclosure chrome every optional section on the detail page shares, so
 * History, Model & usage and Raw payload read as one family. It starts closed:
 * these sections are there when wanted, not in the way.
 */
export function CollapsibleSection({ title, children }: CollapsibleSectionProps) {
  const [open, setOpen] = useState(false);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Item
        variant="outline"
        size="xs"
        className={cn('cursor-pointer text-muted-foreground', open && 'rounded-b-none')}
        render={<CollapsibleTrigger />}
      >
        <ItemContent>
          <ItemTitle>{title}</ItemTitle>
        </ItemContent>
        <ItemActions>
          <ChevronRightIcon
            className={cn(
              'size-3.5 transition-transform motion-reduce:transition-none',
              open && 'rotate-90',
            )}
            aria-hidden
          />
        </ItemActions>
      </Item>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  );
}
