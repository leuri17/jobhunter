// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { JobShowRuleEvaluation } from '@jobhunter/core/inspection';
import { FilterRulesSection } from './filter-rules-section';

afterEach(cleanup);

function rule(
  ruleId: string,
  outcome: JobShowRuleEvaluation['outcome'],
  reason: string,
  details: Readonly<Record<string, unknown>> = {},
): JobShowRuleEvaluation {
  return { ruleId, field: 'title', outcome, reason, details };
}

const MIXED_RULES: readonly JobShowRuleEvaluation[] = [
  rule('excluded-companies', 'passed', 'company_not_excluded'),
  rule('title-required-any-keywords', 'abstained', 'title_required_any_not_applicable'),
  rule('max-seniority', 'failed', 'seniority_exceeds_maximum:lead', {
    detected: 'lead',
    maximum: 'senior',
  }),
  rule('language-rejection', 'failed', 'unsupported_language:Dutch', {
    language: 'Dutch',
    matchedPhrase: 'fluent in Dutch',
  }),
];

function bodyRows(): HTMLElement[] {
  return screen.getAllByRole('row').slice(1);
}

describe('FilterRulesSection', () => {
  it('renders a captioned table with the four documented columns', () => {
    render(<FilterRulesSection rules={MIXED_RULES} verdict="rejected" />);

    const table = screen.getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Rule' })).toBeDefined();
    expect(within(table).getByRole('columnheader', { name: 'Field' })).toBeDefined();
    expect(within(table).getByRole('columnheader', { name: 'Outcome' })).toBeDefined();
    expect(within(table).getByRole('columnheader', { name: 'Why' })).toBeDefined();
    expect(within(table).getAllByRole('row').length).toBe(MIXED_RULES.length + 1);
  });

  it('shows the verdict badge and how many rules failed', () => {
    render(<FilterRulesSection rules={MIXED_RULES} verdict="rejected" />);

    expect(screen.getByText('Rejected')).toBeDefined();
    expect(screen.getByText('2 of 4 rules failed')).toBeDefined();
  });

  it('counts one row per evaluation, so a rule with several checks counts several times', () => {
    const rules = [
      rule('language-rejection', 'failed', 'unsupported_language:Dutch'),
      rule('language-rejection', 'failed', 'unsupported_language:French'),
      rule('language-rejection', 'passed', 'language_in_accepted:English'),
    ];
    render(<FilterRulesSection rules={rules} verdict="rejected" />);

    expect(screen.getByText('2 of 3 rules failed')).toBeDefined();
  });

  it('renders failed rules first and abstained rules last', () => {
    render(<FilterRulesSection rules={MIXED_RULES} verdict="rejected" />);

    const outcomes = bodyRows().map((row) => within(row).getAllByRole('cell')[2]?.textContent);
    expect(outcomes).toEqual(['Failed', 'Failed', 'Passed', 'Abstained']);
  });

  it('spells every outcome out, never colour alone', () => {
    render(<FilterRulesSection rules={MIXED_RULES} verdict="rejected" />);

    expect(screen.getAllByText('Failed')).toHaveLength(2);
    expect(screen.getAllByText('Passed')).toHaveLength(1);
    expect(screen.getAllByText('Abstained')).toHaveLength(1);
  });

  it('names each rule and never leaves the Why cell empty', () => {
    const rules = [
      rule('excluded-companies', 'passed', 'company_not_excluded'),
      rule('brand-new-rule', 'failed', 'brand_new_reason'),
    ];
    render(<FilterRulesSection rules={rules} verdict="rejected" />);

    expect(screen.getByText('Excluded companies')).toBeDefined();
    expect(screen.getByText('brand-new-rule')).toBeDefined();

    for (const row of bodyRows()) {
      const why = within(row).getAllByRole('cell')[3]?.textContent?.trim();
      expect(why).toBeTruthy();
    }
    expect(screen.getByText('brand_new_reason')).toBeDefined();
  });

  it('renders nothing when no rule was evaluated', () => {
    const { container } = render(<FilterRulesSection rules={[]} verdict="none" />);

    expect(container.innerHTML).toBe('');
  });
});
