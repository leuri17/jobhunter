import { createFileRoute, Link } from '@tanstack/react-router';
import {
  JobsSearchSchema,
  buildJobsSearch,
} from '@/components/shared/features/jobs/jobs-search-schema';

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
});

function JobDetailRoute() {
  const { jobId } = Route.useParams();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{jobId}</h1>
      <Link to="/jobs" className="text-sm underline">
        Back to jobs
      </Link>
    </div>
  );
}
