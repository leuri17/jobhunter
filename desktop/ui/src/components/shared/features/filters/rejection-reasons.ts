const TITLE_KEYWORD_PREFIX = 'title_excluded_keyword:';
const DESCRIPTION_KEYWORD_PREFIX = 'description_excluded_keyword:';
const COMPANY_PREFIX = 'excluded_company:';
const SENIORITY_PREFIX = 'seniority_exceeds_maximum:';
const LANGUAGE_PREFIX = 'unsupported_language:';

/**
 * Plain-language rendering of one `evaluateJob` rejection reason.
 * An unrecognized reason is returned verbatim so a new rule never
 * renders as an empty line.
 */
export function describeRejectionReason(reason: string): string {
  if (reason.startsWith(COMPANY_PREFIX)) {
    return `Excluded company: ${reason.slice(COMPANY_PREFIX.length)}`;
  }
  if (reason.startsWith(TITLE_KEYWORD_PREFIX)) {
    return `Title contains excluded keyword '${keywordOf(reason, TITLE_KEYWORD_PREFIX)}'`;
  }
  if (reason.startsWith(DESCRIPTION_KEYWORD_PREFIX)) {
    return `Description contains excluded keyword '${keywordOf(reason, DESCRIPTION_KEYWORD_PREFIX)}'`;
  }
  if (reason === 'title_required_any_no_match') {
    return 'Title matches none of the required keywords';
  }
  if (reason === 'description_required_any_no_match') {
    return 'Description matches none of the required keywords';
  }
  if (reason.startsWith(SENIORITY_PREFIX)) {
    return `Seniority is above the maximum (detected ${reason.slice(SENIORITY_PREFIX.length)})`;
  }
  if (reason.startsWith(LANGUAGE_PREFIX)) {
    return `Requires a language you don't accept (${reason.slice(LANGUAGE_PREFIX.length)})`;
  }
  return reason;
}

/**
 * Keyword reasons read `<prefix><keyword>:<matchedToken>` and the token
 * repeats the keyword, so the payload is `keyword:keyword`. Splitting at the
 * midpoint keeps keywords that contain colons intact; anything else falls
 * back to the last colon.
 */
function keywordOf(reason: string, prefix: string): string {
  const rest = reason.slice(prefix.length);
  const middle = (rest.length - 1) / 2;
  if (
    Number.isInteger(middle) &&
    rest[middle] === ':' &&
    rest.slice(0, middle) === rest.slice(middle + 1)
  ) {
    return rest.slice(0, middle);
  }
  const separator = rest.lastIndexOf(':');
  return separator === -1 ? rest : rest.slice(0, separator);
}
