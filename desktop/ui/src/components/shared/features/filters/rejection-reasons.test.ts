import { describe, expect, it } from 'vitest';
import { describeRejectionReason } from './rejection-reasons';

describe('describeRejectionReason', () => {
  it('describes an excluded company', () => {
    expect(describeRejectionReason('excluded_company:Acme Corp')).toBe(
      'Excluded company: Acme Corp',
    );
  });

  it('describes title and description keyword exclusions', () => {
    expect(describeRejectionReason('title_excluded_keyword:react:react')).toBe(
      "Title contains excluded keyword 'react'",
    );
    expect(describeRejectionReason('description_excluded_keyword: crypto :crypto ')).toBe(
      "Description contains excluded keyword ' crypto '",
    );
  });

  it('keeps a keyword that contains a colon intact', () => {
    expect(describeRejectionReason('title_excluded_keyword:c++:c++')).toBe(
      "Title contains excluded keyword 'c++'",
    );
    expect(describeRejectionReason('title_excluded_keyword:a:b:a:b')).toBe(
      "Title contains excluded keyword 'a:b'",
    );
  });

  it('describes required-keyword misses', () => {
    expect(describeRejectionReason('title_required_any_no_match')).toBe(
      'Title matches none of the required keywords',
    );
    expect(describeRejectionReason('description_required_any_no_match')).toBe(
      'Description matches none of the required keywords',
    );
  });

  it('describes a seniority rejection', () => {
    expect(describeRejectionReason('seniority_exceeds_maximum:senior')).toBe(
      'Seniority is above the maximum (detected senior)',
    );
  });

  it('describes an unsupported language', () => {
    expect(describeRejectionReason('unsupported_language:Dutch')).toBe(
      "Requires a language you don't accept (Dutch)",
    );
  });

  it('returns an unknown reason verbatim', () => {
    expect(describeRejectionReason('something_new:42')).toBe('something_new:42');
  });
});
