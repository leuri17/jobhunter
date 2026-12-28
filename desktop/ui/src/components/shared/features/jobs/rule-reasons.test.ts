import { describe, expect, it } from 'vitest';
import { describeRejectionReason } from '@/components/shared/features/filters/rejection-reasons';
import { describeRuleReason, ruleLabel, sortRuleEvaluations } from './rule-reasons';

const PASSED_AND_ABSTAINED: Readonly<Record<string, string>> = {
  company_not_provided: 'No company was extracted for this job',
  company_not_excluded: 'Company is not on the excluded list',
  title_not_provided: 'No title was extracted for this job',
  no_title_excluded_keyword: 'Title contains none of the excluded keywords',
  title_required_any_not_applicable: 'No required title keywords are configured',
  title_required_any_match: 'Title matches a required keyword',
  title_excluded_keyword_internal: 'The title keyword match could not be read',
  description_not_provided: 'No description was extracted for this job',
  no_description_excluded_keyword: 'Description contains none of the excluded keywords',
  description_required_any_not_applicable: 'No required description keywords are configured',
  description_required_any_match: 'Description matches a required keyword',
  description_excluded_keyword_internal: 'The description keyword match could not be read',
  seniority_maximum_not_set: 'No maximum seniority is configured',
  seniority_unknown: 'No seniority signal in the title',
  seniority_within_maximum: 'Seniority is within the maximum',
  language_rejection_disabled: 'The language rule is off',
  language_no_required_phrase: 'No language requirement was found',
  language_only_ambiguous: 'Only ambiguous language mentions were found',
  language_only_reference: 'Only reference language mentions were found',
};

const FAILED_REASONS_DESCRIBED: readonly string[] = [
  'excluded_company:Globex',
  'title_excluded_keyword:senior:senior',
  'description_excluded_keyword:java:java',
  'title_required_any_no_match',
  'description_required_any_no_match',
  'seniority_exceeds_maximum:lead',
  'unsupported_language:Dutch',
];

describe('ruleLabel', () => {
  it('names the seven filter rules', () => {
    expect(ruleLabel('excluded-companies')).toBe('Excluded companies');
    expect(ruleLabel('title-excluded-keywords')).toBe('Title — excluded keywords');
    expect(ruleLabel('title-required-any-keywords')).toBe('Title — required any');
    expect(ruleLabel('description-excluded-keywords')).toBe('Description — excluded keywords');
    expect(ruleLabel('description-required-any-keywords')).toBe('Description — required any');
    expect(ruleLabel('max-seniority')).toBe('Maximum seniority');
    expect(ruleLabel('language-rejection')).toBe('Languages');
  });

  it('returns an unknown rule id verbatim', () => {
    expect(ruleLabel('brand-new-rule')).toBe('brand-new-rule');
  });
});

describe('describeRuleReason', () => {
  it('maps every passed and abstained reason', () => {
    for (const [reason, expected] of Object.entries(PASSED_AND_ABSTAINED)) {
      expect(describeRuleReason({ reason, outcome: 'passed', details: {} })).toBe(expected);
      expect(describeRuleReason({ reason, outcome: 'abstained', details: {} })).toBe(expected);
    }
  });

  it('reuses describeRejectionReason for the failed reasons it covers', () => {
    for (const reason of FAILED_REASONS_DESCRIBED) {
      expect(describeRuleReason({ reason, outcome: 'failed', details: {} })).toBe(
        describeRejectionReason(reason),
      );
    }
  });

  it('labels a failed reason describeRejectionReason leaves alone', () => {
    expect(
      describeRuleReason({ reason: 'evaluator_internal_error', outcome: 'failed', details: {} }),
    ).toBe('The rule could not be evaluated');
  });

  it('names an accepted language', () => {
    expect(
      describeRuleReason({ reason: 'language_in_accepted:Dutch', outcome: 'passed', details: {} }),
    ).toBe('Required language is accepted: Dutch');
  });

  it('renders an unmapped reason verbatim', () => {
    expect(
      describeRuleReason({ reason: 'brand_new_failure', outcome: 'failed', details: {} }),
    ).toBe('brand_new_failure');
    expect(describeRuleReason({ reason: 'brand_new_pass', outcome: 'passed', details: {} })).toBe(
      'brand_new_pass',
    );
    expect(
      describeRuleReason({ reason: 'brand_new_abstain', outcome: 'abstained', details: {} }),
    ).toBe('brand_new_abstain');
  });

  it('enriches a passed seniority reason with the detected and maximum levels', () => {
    expect(
      describeRuleReason({
        reason: 'seniority_within_maximum',
        outcome: 'passed',
        details: { detected: 'senior', maximum: 'lead', matchedPhrases: ['Senior'] },
      }),
    ).toBe('Seniority is within the maximum (detected senior, maximum lead)');
  });

  it('enriches a failed seniority reason with the maximum only', () => {
    expect(
      describeRuleReason({
        reason: 'seniority_exceeds_maximum:lead',
        outcome: 'failed',
        details: { detected: 'lead', maximum: 'senior' },
      }),
    ).toBe('Seniority is above the maximum (detected lead) (maximum senior)');
  });

  it('enriches a language reason with the matched phrase', () => {
    expect(
      describeRuleReason({
        reason: 'unsupported_language:Dutch',
        outcome: 'failed',
        details: { language: 'Dutch', matchedPhrase: 'fluent in Dutch' },
      }),
    ).toBe(`Requires a language you don't accept (Dutch) (matched "fluent in Dutch")`);
  });

  it('adds nothing when the details do not carry the enrichment', () => {
    expect(
      describeRuleReason({ reason: 'seniority_within_maximum', outcome: 'passed', details: {} }),
    ).toBe('Seniority is within the maximum');
    expect(
      describeRuleReason({
        reason: 'seniority_within_maximum',
        outcome: 'passed',
        details: { detected: 42, maximum: null },
      }),
    ).toBe('Seniority is within the maximum');
  });
});

describe('sortRuleEvaluations', () => {
  it('puts failed rules first, passed next and abstained last', () => {
    const rules = [
      { id: 'a', outcome: 'passed' },
      { id: 'b', outcome: 'abstained' },
      { id: 'c', outcome: 'failed' },
      { id: 'd', outcome: 'passed' },
      { id: 'e', outcome: 'failed' },
      { id: 'f', outcome: 'abstained' },
    ];

    expect(sortRuleEvaluations(rules).map((rule) => rule.id)).toEqual([
      'c',
      'e',
      'a',
      'd',
      'b',
      'f',
    ]);
  });

  it('does not mutate its input', () => {
    const rules = [
      { id: 'a', outcome: 'passed' },
      { id: 'b', outcome: 'failed' },
    ];

    sortRuleEvaluations(rules);

    expect(rules.map((rule) => rule.id)).toEqual(['a', 'b']);
  });
});
