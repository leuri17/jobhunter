import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';

/**
 * The interim detail surface of the Jobs page.
 *
 * It shows the raw job payload while the job detail page (#366) is being
 * built. PR 3 replaces this with `/jobs/$jobId`.
 */
export function JobDetailDrawer({
  jobId,
  onClose,
}: {
  readonly jobId: string;
  readonly onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: ['job', jobId],
    queryFn: () => api.getJob(jobId),
  });
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <aside
      role="dialog"
      aria-label={`Job ${jobId}`}
      className="fixed inset-y-0 right-0 z-40 w-1/2 overscroll-contain overflow-auto border-l bg-card p-6"
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-medium">Job {jobId}</h2>
        <Button ref={closeRef} variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
      {detail.isError ? (
        <p className="text-sm text-muted-foreground">The job could not be loaded.</p>
      ) : (
        <pre className="text-xs whitespace-pre-wrap">
          {detail.data === undefined ? 'Loading…' : JSON.stringify(detail.data, null, 2)}
        </pre>
      )}
    </aside>
  );
}
