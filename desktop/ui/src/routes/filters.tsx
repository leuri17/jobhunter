import { createFileRoute, useBlocker } from '@tanstack/react-router';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { JobFilterConfigSchema, type JobFilterConfig } from '@jobhunter/core/filter/schema';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/ui/toast';
import { ACTION_GUIDANCE } from '@/lib/error-surfaces';
import { PageHeader, PageHeaderTitle } from '@/components/shared/layout/page-header';
import { SectionDivider } from '@/components/shared/features/settings/search-config/section';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiErrorDialog } from '@/components/shared/ui/api-error-dialog';
import type { FilterConfigVersionEntry, FilterPreviewResult } from '@/lib/types';
import { ActiveConfigCard } from '@/components/shared/features/filters/active-config-card';
import { RulesSection } from '@/components/shared/features/filters/rules-section';
import { NormalizationNotice } from '@/components/shared/features/filters/normalization-notice';
import { PreviewSection } from '@/components/shared/features/filters/preview-section';
import { VersionHistorySection } from '@/components/shared/features/filters/version-history-section';
import { FiltersFooter } from '@/components/shared/features/filters/filters-footer';
import {
  describeNormalization,
  draftKey,
  emptyDraft,
  isDirty,
} from '@/components/shared/features/filters/draft';

type FailureSource = 'save' | 'preview' | 'refilter' | 'default';

const SUBTITLE = 'Deterministic rules applied to every discovered job.';

export const Route = createFileRoute('/filters')({
  component: FiltersPage,
  pendingComponent: FiltersSkeleton,
});

export function FiltersPage() {
  const queryClient = useQueryClient();
  const active = useQuery({ queryKey: ['filters', 'active'], queryFn: api.getActiveFilter });
  const versions = useQuery({
    queryKey: ['filters', 'versions'],
    queryFn: api.listFilterVersions,
  });

  const [draft, setDraft] = useState<JobFilterConfig | null>(null);
  const [tab, setTab] = useState('rules');
  const [previewState, setPreviewState] = useState<{
    readonly result: FilterPreviewResult;
    readonly key: string;
  } | null>(null);
  const [failure, setFailure] = useState<{
    readonly source: FailureSource;
    readonly error: ApiError;
  } | null>(null);
  const [invalidated, setInvalidated] = useState(0);

  const activeFilter = active.data?.filter ?? null;
  const baseline = activeFilter?.config ?? null;
  const draftConfig = draft ?? baseline;

  const dirty = draftConfig !== null && baseline !== null && isDirty(draftConfig, baseline);
  const invalid = draftConfig !== null && !JobFilterConfigSchema.safeParse(draftConfig).success;
  const normalizationChanges = draftConfig === null ? [] : describeNormalization(draftConfig);
  const previewStale =
    previewState !== null && draftConfig !== null && previewState.key !== draftKey(draftConfig);

  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });

  const createDefault = useMutation({
    mutationFn: () => api.createDefaultFilter(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['filters'] });
      toast.add({ type: 'success', title: 'Default filters created — every job passes.' });
    },
    onError: (error: unknown) => setFailure({ source: 'default', error: error as ApiError }),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (draftConfig === null) {
        throw new ApiError(0, 'invalid_state', 'There is nothing to save.');
      }
      return api.saveActiveFilter(draftConfig);
    },
    onSuccess: async (response) => {
      setDraft(response.filter.config);
      setPreviewState(null);
      setInvalidated(response.unchanged ? 0 : response.invalidatedFilterResults);
      await queryClient.invalidateQueries({ queryKey: ['filters'] });
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['pipeline', 'prerequisites'] });
      void queryClient.invalidateQueries({ queryKey: ['runs'] });
      toast.add({
        type: 'success',
        title: response.unchanged
          ? 'Filters are already up to date.'
          : `Filters saved — ver_${response.filter.id}`,
      });
    },
    onError: (error: unknown) => setFailure({ source: 'save', error: error as ApiError }),
  });

  const preview = useMutation({
    mutationFn: async () => {
      if (draftConfig === null) {
        throw new ApiError(0, 'invalid_state', 'There is nothing to preview.');
      }
      const key = draftKey(draftConfig);
      const response = await api.previewFilter(draftConfig);
      return { result: response.preview, key };
    },
    onSuccess: (value) => setPreviewState(value),
    onError: (error: unknown) => setFailure({ source: 'preview', error: error as ApiError }),
  });

  const refilter = useMutation({
    mutationFn: () => api.refilterJobs(),
    onSuccess: (response) => {
      setInvalidated(0);
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['runs'] });
      const summary = response.refilter;
      toast.add({
        type: 'success',
        title: `Re-filtered ${summary.rerun} of ${summary.total} jobs — ${summary.accepted} accepted, ${summary.rejected} rejected, ${summary.error} errors.`,
      });
    },
    onError: (error: unknown) => setFailure({ source: 'refilter', error: error as ApiError }),
  });

  const header = (
    <PageHeader>
      <PageHeaderTitle subtitle={SUBTITLE}>Filters</PageHeaderTitle>
    </PageHeader>
  );

  if (active.isPending) return <FiltersSkeleton />;

  if (active.isError) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load your filters</AlertTitle>
          <AlertDescription>
            The active filter configuration didn&apos;t load, so JobHunter can&apos;t show your
            rules.
          </AlertDescription>
          <AlertAction>
            <Button variant="outline" size="sm" onClick={() => void active.refetch()}>
              Try again
            </Button>
          </AlertAction>
        </Alert>
      </div>
    );
  }

  if (activeFilter === null) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Card>
          <CardHeader>
            <CardTitle>Get started</CardTitle>
            <CardDescription>No filter configuration is active.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-start gap-4">
            <p className="text-sm text-muted-foreground">
              Create the accept-all default, then tune it — nothing here calls an AI provider.
            </p>
            <Button onClick={() => createDefault.mutate()} disabled={createDefault.isPending}>
              {createDefault.isPending ? 'Creating…' : 'Create default filters'}
            </Button>
          </CardContent>
        </Card>
        <ApiErrorDialog
          error={failure?.source === 'default' ? failure.error : null}
          title="Couldn't create the default filters"
          onDismiss={() => setFailure(null)}
        />
      </div>
    );
  }

  if (draftConfig === null) return <FiltersSkeleton />;

  return (
    <div className="flex flex-col gap-6">
      {header}

      {invalidated > 0 && (
        <Alert className="border-amber-500/40 bg-amber-500/5 text-amber-400">
          <AlertTitle>{`${invalidated} stored filter results were invalidated.`}</AlertTitle>
          <AlertDescription>
            Those jobs have no active filter result until they are re-filtered or the pipeline runs
            again. Re-filtering runs the filters only — no scoring, no tokens.
          </AlertDescription>
          <AlertAction>
            <Button
              size="sm"
              variant="outline"
              disabled={refilter.isPending}
              onClick={() => refilter.mutate()}
            >
              {refilter.isPending ? 'Re-filtering…' : 'Re-filter existing jobs'}
            </Button>
          </AlertAction>
        </Alert>
      )}

      <Tabs
        value={tab}
        onValueChange={(value) => {
          setTab(value);
          if (value === 'preview' && previewState === null) preview.mutate();
        }}
      >
        <TabsList variant="line">
          <TabsTrigger value="rules">Rules</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
          <TabsTrigger value="history">Version history</TabsTrigger>
        </TabsList>

        <TabsContent value="rules">
          <Card>
            <ActiveConfigCard filter={activeFilter} dirty={dirty} />
            <SectionDivider />
            <RulesSection
              draft={draftConfig}
              onChange={setDraft}
              disabled={save.isPending}
              onResetToDefault={() => setDraft(emptyDraft())}
              resetDisabled={!isDirty(emptyDraft(), draftConfig)}
            />
          </Card>
        </TabsContent>

        <TabsContent value="preview">
          <Card>
            <PreviewSection
              preview={previewState?.result ?? null}
              stale={previewStale}
              pending={preview.isPending}
              onRun={() => preview.mutate()}
            />
          </Card>
        </TabsContent>

        <TabsContent value="history">
          {versions.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Couldn&apos;t load your filter history</AlertTitle>
              <AlertDescription>
                The list of filter versions didn&apos;t load, so JobHunter can&apos;t show your
                history.
              </AlertDescription>
              <AlertAction>
                <Button variant="outline" size="sm" onClick={() => void versions.refetch()}>
                  Try again
                </Button>
              </AlertAction>
            </Alert>
          ) : (
            <Card>
              <VersionHistorySection
                versions={versions.data?.versions ?? []}
                draftDirty={dirty}
                onLoad={(version: FilterConfigVersionEntry) => {
                  if (version.config !== null) {
                    setDraft(version.config);
                    setTab('rules');
                  }
                }}
              />
            </Card>
          )}
        </TabsContent>
      </Tabs>

      <NormalizationNotice changes={normalizationChanges} />

      <FiltersFooter
        isDirty={dirty}
        invalid={invalid}
        isSubmitting={save.isPending}
        refiltering={refilter.isPending}
        onDiscard={() => setDraft(null)}
        onSave={() => save.mutate()}
      />

      <ApiErrorDialog
        error={failure?.error ?? null}
        title={
          failure?.source === 'preview'
            ? "Couldn't run the preview"
            : failure?.source === 'refilter'
              ? "Couldn't re-filter your jobs"
              : "Couldn't save filters"
        }
        guidance={failure?.source === 'save' ? ACTION_GUIDANCE.filtersSave : undefined}
        onAction={
          failure === null
            ? undefined
            : () => {
                const source = failure.source;
                setFailure(null);
                if (source === 'save') save.mutate();
                else if (source === 'preview') preview.mutate();
                else if (source === 'refilter') refilter.mutate();
                else createDefault.mutate();
              }
        }
        onDismiss={() => setFailure(null)}
      />

      {blocker.status === 'blocked' && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) blocker.reset();
          }}
        >
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
              <AlertDialogDescription>
                Your filter changes haven&apos;t been saved.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel variant="outline" onClick={() => blocker.reset()}>
                Stay
              </AlertDialogCancel>
              <AlertDialogAction onClick={() => blocker.proceed()}>
                Discard and leave
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

export function FiltersSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader>
        <PageHeaderTitle subtitle={SUBTITLE}>Filters</PageHeaderTitle>
      </PageHeader>
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
