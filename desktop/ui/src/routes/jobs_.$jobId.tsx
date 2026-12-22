import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';
import {
  JobsSearchSchema,
  buildJobsSearch,
  withSearchDefaults,
} from '@/components/shared/features/jobs/jobs-search-schema';
import { jobsListSession } from '@/components/shared/features/jobs/jobs-list-session';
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

  const openJob = useCallback(
    (nextJobId: string) => {
      jobsListSession.returnFocusJobId = nextJobId;
      void navigate({
        to: '/jobs/$jobId',
        params: { jobId: nextJobId },
        search: buildJobsSearch(search),
      });
    },
    [navigate, search],
  );

  const back = useCallback(() => {
    // Returning to the list focuses the row this page is showing (§6.6).
    jobsListSession.returnFocusJobId = jobId;
    void navigate({ to: '/jobs', search: buildJobsSearch(search) });
  }, [jobId, navigate, search]);

  return <JobDetailPage jobId={jobId} search={search} onOpenJob={openJob} onBack={back} />;
}
