import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ChevronDown, Trash } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Button } from '@/components/ui/button';

export interface ArrayEntryRowProps {
  title: string;
  meta?: string;
  badges?: ReactNode;
  hasError?: boolean;
  onRemove: () => void;
  removeLabel: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

interface ArrayEntryGroupValue {
  openKey: string | null;
  setOpenKey: (key: string | null) => void;
}

const ArrayEntryGroupContext = createContext<ArrayEntryGroupValue | null>(null);

/**
 * Shares one open slot between the `ArrayEntryRow`s rendered inside it, so that opening a row
 * closes the others. Renders no DOM element.
 */
export function ArrayEntryGroup({ children }: { children: ReactNode }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const value = useMemo(() => ({ openKey, setOpenKey }), [openKey]);
  return (
    <ArrayEntryGroupContext.Provider value={value}>{children}</ArrayEntryGroupContext.Provider>
  );
}

export function ArrayEntryRow({
  title,
  meta,
  badges,
  hasError,
  onRemove,
  removeLabel,
  defaultOpen = false,
  children,
}: ArrayEntryRowProps) {
  const group = useContext(ArrayEntryGroupContext);
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  const setGroupOpenKey = group?.setOpenKey;

  useEffect(() => {
    if (defaultOpen) {
      setGroupOpenKey?.(id);
    }
  }, [defaultOpen, id, setGroupOpenKey]);

  const isOpen = group ? group.openKey === id : open;

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={(next) => {
        if (group) {
          group.setOpenKey(next ? id : null);
        } else {
          setOpen(next);
        }
      }}
    >
      <div className="rounded-md border bg-card/50 px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <CollapsibleTrigger className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <ChevronDown
              className={`size-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`}
            />
            {hasError && (
              <span className="size-1.5 shrink-0 rounded-full bg-destructive" aria-hidden />
            )}
            <span className="truncate text-sm font-medium">{title}</span>
            {badges}
          </CollapsibleTrigger>
          <Button
            variant="ghost"
            size="icon"
            aria-label={removeLabel}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          >
            <Trash />
          </Button>
        </div>
        {meta && <p className="mt-0.5 pl-6 font-mono text-[11px] text-muted-foreground">{meta}</p>}
        <CollapsibleContent>
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-6">{children}</div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
