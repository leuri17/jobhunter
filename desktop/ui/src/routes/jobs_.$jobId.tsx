import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';
import {
  JobsSearchSchema,
  buildJobsSearch,
  withSearchDefaults,
} from '@/components/shared/features/jobs/jobs-search-schema';
import {
  JobDetailPage,
  JobDetailSkeleton,
} from '@/components/shared/features/jobs/job-detail-page';

/**
 * The job detail route. It validates the **same** search schema as `/jobs`,
 * which is what makes the list's row links, prev/next and "Back to list" land
 * on the result set the user came from.
 *
 * The trailing underscore in `jobs_.$jobId.tsx` keeps this route out of
 * `/jobs`'s nesting, so `/jobs` keeps its own route id, component and pending
 * component and its URLs do not change.
 */
export const Route = createFileRoute('/jobs_/$jobId')({
  validateSearch: (search) => buildJobsSearch(JobsSearchSchema.parse(search)),
  component: JobDetailRoute,
  pendingComponent: JobDetailSkeleton,
});

function JobDetailRoute() {
  const { jobId } = Route.useParams();
  const search = withSearchDefaults(Route.useSearch());
  const navigate = useNavigate();

  // The page owns the focus-return target, so these only navigate.
  const openJob = useCallback(
    (nextJobId: string) => {
      void navigate({
        to: '/jobs/$jobId',
        params: { jobId: nextJobId },
        search: buildJobsSearch(search),
      });
    },
    [navigate, search],
  );

  const back = useCallback(() => {
    void navigate({ to: '/jobs', search: buildJobsSearch(search) });
  }, [navigate, search]);

  return <JobDetailPage jobId={jobId} search={search} onOpenJob={openJob} onBack={back} />;
}
