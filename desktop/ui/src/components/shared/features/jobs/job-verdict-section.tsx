import { Link } from '@tanstack/react-router';
import { buttonVariants } from '@/components/ui/button';
import {
  FilterVerdictBadge,
  type FilterVerdict,
} from '@/components/shared/ui/filter-verdict-badge';
import type { GetJobResponse } from '@/lib/types';
import { FilterRulesSection } from './filter-rules-section';

export interface JobVerdictSectionProps {
  readonly filter: GetJobResponse['currentFilter'];
}

/**
 * The filter verdict and every rule behind it. This is the explanation that
 * exists without any score, so it comes before the description.
 */
export function JobVerdictSection({ filter }: JobVerdictSectionProps) {
  const verdict: FilterVerdict = filter.outcome ?? 'none';

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Filter verdict</h2>

      {filter.outcome === null ? (
        <div className="flex flex-col items-start gap-2">
          <FilterVerdictBadge verdict="none" />
          <p className="text-sm text-muted-foreground">This job hasn't been filtered yet.</p>
          <Link to="/filters" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Open filters
          </Link>
        </div>
      ) : filter.rules.length === 0 ? (
        <FilterVerdictBadge verdict={verdict} />
      ) : (
        <FilterRulesSection rules={filter.rules} verdict={verdict} />
      )}
    </section>
  );
}
