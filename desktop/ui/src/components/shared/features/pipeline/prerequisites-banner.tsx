// Prerequisites banner: the three persisted gates a run needs (AiProvider
// key, approved profile, active filter) plus the config hash. Missing
// gates link to where they're fixed; the missing filter gate keeps the
// one-click accept-all default and links to the Filters page.

import { Link } from '@tanstack/react-router';
import { CheckIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiErrorDialog } from '@/components/shared/ui/api-error-dialog';
import { api, ApiError } from '@/lib/api';
import { cn } from 'cn';
import type { PipelinePrerequisitesResponse } from '@/lib/types';

interface PrerequisitesBannerProps {
  readonly data: PipelinePrerequisitesResponse | undefined;
  /** Query settled with an error — say so instead of skeletoning forever. */
  readonly failed: boolean;
}

function shortHash(hash: string): string {
  return hash.slice(0, 8);
}

export function PrerequisitesBanner({ data, failed }: PrerequisitesBannerProps) {
  const queryClient = useQueryClient();
  const [createError, setCreateError] = useState<ApiError | null>(null);
  // First-run unblock (issue #307): when no filter configuration exists
  // yet, the missing filter gate offers the one-click accept-all default.
  const createFilter = useMutation({
    mutationFn: api.createDefaultFilter,
    onSuccess: () => {
      setCreateError(null);
      void queryClient.invalidateQueries({ queryKey: ['pipeline', 'prerequisites'] });
    },
    onError: (err: unknown) => {
      setCreateError(err as ApiError);
    },
  });

  if (data === undefined) {
    return (
      <section
        aria-label="Prerequisites"
        className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
      >
        <span className="text-sm font-medium">Prerequisites</span>
        {failed ? (
          <p className="text-sm text-muted-foreground">
            Couldn't check prerequisites. Starting a run re-checks them.
          </p>
        ) : (
          <div className="flex flex-wrap gap-6">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-36" />
          </div>
        )}
      </section>
    );
  }

  const missing = [
    !data.aiProviderKeyConfigured,
    data.activeProfile === null,
    data.activeFilter === null,
  ].filter(Boolean).length;

  const allClear = missing === 0;

  return (
    <section
      aria-label="Prerequisites"
      className={cn(
        'rounded-xl p-4 ring-1',
        allClear ? 'bg-card ring-foreground/10' : 'bg-amber-500/5 ring-amber-500/40',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">Prerequisites</span>
        <Badge
          variant="outline"
          className={cn(
            allClear
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-400',
          )}
        >
          {allClear ? 'All gates clear' : `${missing} missing`}
        </Badge>
      </div>

      <div className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
        <div className="flex items-start gap-2 text-sm">
          {data.aiProviderKeyConfigured ? (
            <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
          ) : (
            <XIcon className="mt-0.5 size-3.5 shrink-0 text-amber-500" aria-hidden="true" />
          )}
          <span className="text-muted-foreground">
            AiProvider API key:{' '}
            {data.aiProviderKeyConfigured ? (
              <span className="text-foreground">configured</span>
            ) : (
              <span className="text-foreground">
                missing — add one in{' '}
                <Link to="/settings" className="underline underline-offset-4 hover:text-primary">
                  Settings
                </Link>
              </span>
            )}
          </span>
        </div>

        <div className="flex items-start gap-2 text-sm">
          {data.activeProfile !== null ? (
            <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
          ) : (
            <XIcon className="mt-0.5 size-3.5 shrink-0 text-amber-500" aria-hidden="true" />
          )}
          <span className="text-muted-foreground">
            Active profile:{' '}
            {data.activeProfile !== null ? (
              <span
                className="font-mono text-xs text-foreground"
                title={data.activeProfile.contentHash}
              >
                {shortHash(data.activeProfile.contentHash)}
              </span>
            ) : (
              <span className="text-foreground">
                none — approve one on the{' '}
                <Link to="/profile" className="underline underline-offset-4 hover:text-primary">
                  Profile
                </Link>{' '}
                page
              </span>
            )}
          </span>
        </div>

        <div className="flex items-start gap-2 text-sm">
          {data.activeFilter !== null ? (
            <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
          ) : (
            <XIcon className="mt-0.5 size-3.5 shrink-0 text-amber-500" aria-hidden="true" />
          )}
          <span className="text-muted-foreground">
            Active filter:{' '}
            {data.activeFilter !== null ? (
              <span
                className="font-mono text-xs text-foreground"
                title={data.activeFilter.contentHash}
              >
                {shortHash(data.activeFilter.contentHash)}
              </span>
            ) : (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-foreground">
                none
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => createFilter.mutate()}
                  disabled={createFilter.isPending}
                >
                  {createFilter.isPending ? 'Creating…' : 'Create default filter'}
                </Button>
                <span className="text-xs text-muted-foreground">
                  accept-all · manage your rules on the{' '}
                  <Link to="/filters" className="underline underline-offset-4 hover:text-primary">
                    Filters
                  </Link>{' '}
                  page
                </span>
              </span>
            )}
          </span>
        </div>
      </div>

      <p className="mt-3 font-mono text-xs text-muted-foreground/80" title={data.configHash}>
        config {shortHash(data.configHash)}…
      </p>

      <ApiErrorDialog
        error={createError}
        title="Couldn't create the default filter"
        onDismiss={() => setCreateError(null)}
      />
    </section>
  );
}
