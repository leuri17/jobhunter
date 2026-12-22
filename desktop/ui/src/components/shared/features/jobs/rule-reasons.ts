import { describeRejectionReason } from '@/components/shared/features/filters/rejection-reasons';

/** The seven rule ids `evaluateJob` runs, in a form a person can read. */
export const RULE_LABELS: Readonly<Record<string, string>> = {
  'excluded-companies': 'Excluded companies',
  'title-excluded-keywords': 'Title — excluded keywords',
  'title-required-any-keywords': 'Title — required any',
  'description-excluded-keywords': 'Description — excluded keywords',
  'description-required-any-keywords': 'Description — required any',
  'max-seniority': 'Maximum seniority',
  'language-rejection': 'Languages',
};

/**
 * Plain-language copy for the reasons `evaluateJob` emits when a rule passed or
 * abstained. A reason that is not here renders verbatim, so a new rule never
 * shows an empty cell.
 */
const RULE_REASON_LABELS: Readonly<Record<string, string>> = {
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
  evaluator_internal_error: 'The rule could not be evaluated',
};

const LANGUAGE_ACCEPTED_PREFIX = 'language_in_accepted:';

/** The rule's name; an unknown id renders verbatim. */
export function ruleLabel(ruleId: string): string {
  return RULE_LABELS[ruleId] ?? ruleId;
}

function baseCopy(reason: string, outcome: 'passed' | 'failed' | 'abstained'): string {
  if (outcome === 'failed') {
    const described = describeRejectionReason(reason);
    // `describeRejectionReason` returns an unmapped reason unchanged; a label
    // for it is still better than showing a snake_case token to the user.
    return described === reason ? (RULE_REASON_LABELS[reason] ?? reason) : described;
  }
  if (reason.startsWith(LANGUAGE_ACCEPTED_PREFIX)) {
    return `Required language is accepted: ${reason.slice(LANGUAGE_ACCEPTED_PREFIX.length)}`;
  }
  return RULE_REASON_LABELS[reason] ?? reason;
}

/**
 * Append the stored `details` the base copy does not already carry. Only the
 * seniority and language rules store enrichable details, so keying off the
 * reason is enough and the caller does not have to pass the rule id.
 */
function enrich(base: string, reason: string, details: Readonly<Record<string, unknown>>): string {
  const parts: string[] = [];
  const detected = details['detected'];
  const maximum = details['maximum'];
  const matchedPhrase = details['matchedPhrase'];

  // The failed seniority copy already names the detected level.
  if (typeof detected === 'string' && !reason.startsWith('seniority_exceeds_maximum:')) {
    parts.push(`detected ${detected}`);
  }
  if (typeof maximum === 'string') parts.push(`maximum ${maximum}`);
  if (typeof matchedPhrase === 'string') parts.push(`matched "${matchedPhrase}"`);

  return parts.length === 0 ? base : `${base} (${parts.join(', ')})`;
}

/** Why one rule came out the way it did, in words. */
export function describeRuleReason(rule: {
  readonly reason: string;
  readonly outcome: 'passed' | 'failed' | 'abstained';
  readonly details: Readonly<Record<string, unknown>>;
}): string {
  return enrich(baseCopy(rule.reason, rule.outcome), rule.reason, rule.details);
}

const OUTCOME_ORDER: Readonly<Record<string, number>> = {
  failed: 0,
  passed: 1,
  abstained: 2,
};

/**
 * Failed rules first, abstained rules last, stored order preserved inside each
 * group. Returns a new array; the input is untouched.
 */
export function sortRuleEvaluations<T extends { readonly outcome: string }>(
  rules: readonly T[],
): readonly T[] {
  return [...rules].sort(
    (a, b) => (OUTCOME_ORDER[a.outcome] ?? 3) - (OUTCOME_ORDER[b.outcome] ?? 3),
  );
}
