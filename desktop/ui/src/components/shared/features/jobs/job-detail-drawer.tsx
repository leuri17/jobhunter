import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

export interface JobDetailDrawerProps {
  readonly jobId: string;
  readonly onClose: () => void;
}

/**
 * The interim detail surface: today's raw-JSON drawer, kept so the list ships
 * without losing what the old page showed. PR 3 replaces it with the
 * `/jobs/$jobId` page.
 */
export function JobDetailDrawer({ jobId, onClose }: JobDetailDrawerProps) {
  const detail = useQuery({ queryKey: ['job', jobId], queryFn: () => api.getJob(jobId) });

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent side="right" className="w-full overflow-auto overscroll-contain sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{detail.data?.title ?? 'Job details'}</SheetTitle>
          <SheetDescription>
            The raw stored payload. The job detail page replaces this drawer.
          </SheetDescription>
        </SheetHeader>
        <pre className="px-4 pb-6 text-xs whitespace-pre-wrap">
          {detail.data === undefined ? 'Loading…' : JSON.stringify(detail.data, null, 2)}
        </pre>
      </SheetContent>
    </Sheet>
  );
}
