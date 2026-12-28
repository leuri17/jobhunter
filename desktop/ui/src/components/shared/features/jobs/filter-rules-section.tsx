import { CircleCheckIcon, CircleXIcon, MinusIcon } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
import type { JobShowRuleEvaluation } from '@jobhunter/core/inspection';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  FilterVerdictBadge,
  type FilterVerdict,
} from '@/components/shared/ui/filter-verdict-badge';
import { describeRuleReason, ruleLabel, sortRuleEvaluations } from './rule-reasons';

export interface FilterRulesSectionProps {
  readonly rules: readonly JobShowRuleEvaluation[];
  readonly verdict: FilterVerdict;
}

interface OutcomePresentation {
  readonly label: string;
  readonly className: string;
  readonly Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** Icon + word, never colour alone. Abstained is a real outcome, not a pass. */
const OUTCOMES: Readonly<Record<JobShowRuleEvaluation['outcome'], OutcomePresentation>> = {
  passed: {
    label: 'Passed',
    className: 'text-emerald-600 dark:text-emerald-400',
    Icon: CircleCheckIcon,
  },
  failed: { label: 'Failed', className: 'text-destructive', Icon: CircleXIcon },
  abstained: { label: 'Abstained', className: 'text-muted-foreground', Icon: MinusIcon },
};

const FIELD_LABELS: Readonly<Record<JobShowRuleEvaluation['field'], string>> = {
  company: 'Company',
  title: 'Title',
  description: 'Description',
  seniority: 'Seniority',
  languages: 'Languages',
};

function OutcomeCell({ outcome }: { readonly outcome: JobShowRuleEvaluation['outcome'] }) {
  const { label, className, Icon } = OUTCOMES[outcome];
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <Icon className="size-3.5" aria-hidden />
      <span>{label}</span>
    </span>
  );
}

/**
 * The one component that answers "why was this job accepted or rejected": every
 * rule the filter engine evaluated, what it decided, and why. Failed rules come
 * first because they are the reason the verdict is what it is; abstained rules
 * go last because "the rule does not apply" is the least interesting outcome.
 */
export function FilterRulesSection({ rules, verdict }: FilterRulesSectionProps) {
  if (rules.length === 0) return null;

  const ordered = sortRuleEvaluations(rules);
  const failed = rules.filter((rule) => rule.outcome === 'failed').length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <FilterVerdictBadge verdict={verdict} />
        <p className="text-sm text-muted-foreground">{`${failed} of ${rules.length} rules failed`}</p>
      </div>

      <Table>
        <TableCaption className="sr-only">
          Every filter rule evaluated for this job, with its outcome and reason
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Rule</TableHead>
            <TableHead>Field</TableHead>
            <TableHead>Outcome</TableHead>
            <TableHead>Why</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ordered.map((rule, index) => (
            <TableRow key={`${rule.ruleId}-${index}`}>
              <TableCell className="font-medium">{ruleLabel(rule.ruleId)}</TableCell>
              <TableCell>{FIELD_LABELS[rule.field]}</TableCell>
              <TableCell>
                <OutcomeCell outcome={rule.outcome} />
              </TableCell>
              <TableCell className="whitespace-normal">{describeRuleReason(rule)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
