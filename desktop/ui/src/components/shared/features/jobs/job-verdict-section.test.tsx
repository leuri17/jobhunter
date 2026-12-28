// @vitest-environment happy-dom
import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JobShowRuleEvaluation } from '@jobhunter/core/inspection';
import { jobPayload } from './job-test-fixtures';
import { JobVerdictSection } from './job-verdict-section';
import type { GetJobResponse } from '@/lib/types';

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    Link: ({
      to,
      children,
      ...rest
    }: { to?: string; children?: ReactNode } & Record<string, unknown>) => (
      <a href={typeof to === 'string' ? to : '#'} {...rest}>
        {children}
      </a>
    ),
  };
});

afterEach(cleanup);

function rule(overrides: Partial<JobShowRuleEvaluation> = {}): JobShowRuleEvaluation {
  return {
    ruleId: 'excluded-companies',
    field: 'company',
    outcome: 'passed',
    reason: 'company_not_excluded',
    details: {},
    ...overrides,
  };
}

function filter(overrides: Partial<GetJobResponse['currentFilter']> = {}) {
  return { ...jobPayload(7, null).currentFilter, ...overrides };
}

describe('JobVerdictSection', () => {
  it('shows the verdict badge and the rule table when rules were evaluated', () => {
    render(
      <JobVerdictSection
        filter={filter({
          outcome: 'accepted',
          rules: [
            rule(),
            rule({
              ruleId: 'max-seniority',
              field: 'seniority',
              outcome: 'abstained',
              reason: 'seniority_unknown',
            }),
          ],
        })}
      />,
    );

    expect(screen.getByText('Accepted')).toBeDefined();
    expect(screen.getByText('0 of 2 rules failed')).toBeDefined();
    expect(screen.getByRole('columnheader', { name: 'Why' })).toBeDefined();
  });

  it('says the job has not been filtered yet and points at the filters page', () => {
    render(<JobVerdictSection filter={filter({ outcome: null, rules: [] })} />);

    expect(screen.getByText("This job hasn't been filtered yet.")).toBeDefined();
    expect(screen.getByRole('link', { name: 'Open filters' }).getAttribute('href')).toBe(
      '/filters',
    );
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows the filter error badge and the failing rule with its stored reason', () => {
    render(
      <JobVerdictSection
        filter={filter({
          outcome: 'error',
          rules: [
            rule({
              ruleId: 'language-rejection',
              field: 'languages',
              outcome: 'failed',
              reason: 'evaluator_internal_error',
              details: { errorMessage: 'boom' },
            }),
          ],
        })}
      />,
    );

    expect(screen.getByText('Filter error')).toBeDefined();
    expect(screen.getByText('1 of 1 rules failed')).toBeDefined();
    expect(screen.getByText('The rule could not be evaluated')).toBeDefined();
  });

  it('renders no rules table when a filter result carries no rules', () => {
    render(<JobVerdictSection filter={filter({ outcome: 'accepted', rules: [] })} />);

    expect(screen.getByText('Accepted')).toBeDefined();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
