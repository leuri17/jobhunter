import { describe, expect, it } from 'vitest';
import { DEFAULT_JOB_FILTER_CONFIG, type JobFilterConfig } from '@jobhunter/core/filter/schema';
import { describeNormalization, draftKey, emptyDraft, isDirty, normalizeDraft } from './draft';

function config(overrides: Partial<JobFilterConfig> = {}): JobFilterConfig {
  return { ...DEFAULT_JOB_FILTER_CONFIG, ...overrides };
}

describe('emptyDraft', () => {
  it('is the accept-all default', () => {
    expect(emptyDraft()).toEqual(DEFAULT_JOB_FILTER_CONFIG);
  });
});

describe('draftKey', () => {
  it('ignores key order', () => {
    const a = config({ excludedCompanies: ['Acme'] });
    const b: JobFilterConfig = {
      languages: a.languages,
      seniority: a.seniority,
      description: a.description,
      title: a.title,
      excludedCompanies: a.excludedCompanies,
      schemaVersion: 1,
    };
    expect(draftKey(a)).toBe(draftKey(b));
  });

  it('changes when a list changes', () => {
    expect(draftKey(config())).not.toBe(draftKey(config({ excludedCompanies: ['Acme'] })));
  });
});

describe('isDirty', () => {
  it('is false for identical configs', () => {
    expect(
      isDirty(config({ excludedCompanies: ['Acme'] }), config({ excludedCompanies: ['Acme'] })),
    ).toBe(false);
  });

  it('is true when a list, the seniority cap or the language flag differs', () => {
    const baseline = config();
    expect(isDirty(config({ excludedCompanies: ['Acme'] }), baseline)).toBe(true);
    expect(isDirty(config({ seniority: { maximum: 'mid' } }), baseline)).toBe(true);
    expect(
      isDirty(
        config({ languages: { accepted: [], rejectWhenExplicitlyRequiresOtherLanguage: true } }),
        baseline,
      ),
    ).toBe(true);
  });
});

describe('normalizeDraft', () => {
  it('applies the shared core normalizer', () => {
    expect(normalizeDraft(config({ excludedCompanies: ['  Acme  ', 'acme', ''] }))).toEqual(
      config({ excludedCompanies: ['Acme'] }),
    );
  });
});

describe('describeNormalization', () => {
  it('reports nothing for an already-normalized draft', () => {
    expect(describeNormalization(config({ excludedCompanies: ['Acme', 'Globex'] }))).toEqual([]);
  });

  it('reports dropped duplicates and empty entries', () => {
    const changes = describeNormalization(
      config({ excludedCompanies: ['Acme', 'acme', '   ', 'Globex'] }),
    );

    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      list: 'Excluded companies',
      before: 4,
      after: 2,
      dropped: [
        { entry: 'acme', duplicateOf: 'Acme' },
        { entry: '   ', duplicateOf: null },
      ],
    });
  });

  it('reports entries that are only trimmed', () => {
    const changes = describeNormalization(
      config({ title: { excludedKeywords: ['  react  '], requiredAnyKeywords: [] } }),
    );

    expect(changes[0]).toMatchObject({
      list: 'Title — excluded keywords',
      before: 1,
      after: 1,
      dropped: [],
      trimmed: ['  react  '],
    });
  });

  it('reports a list that will be reordered', () => {
    const changes = describeNormalization(config({ excludedCompanies: ['Globex', 'Acme'] }));

    expect(changes[0]).toMatchObject({
      list: 'Excluded companies',
      before: 2,
      after: 2,
      dropped: [],
      reordered: true,
    });
  });

  it('covers every string list', () => {
    const changes = describeNormalization(
      config({
        excludedCompanies: ['b', 'a'],
        title: { excludedKeywords: ['b', 'a'], requiredAnyKeywords: ['b', 'a'] },
        description: { excludedKeywords: ['b', 'a'], requiredAnyKeywords: ['b', 'a'] },
        languages: { accepted: ['b', 'a'], rejectWhenExplicitlyRequiresOtherLanguage: false },
      }),
    );

    expect(changes.map((change) => change.list)).toEqual([
      'Excluded companies',
      'Title — excluded keywords',
      'Title — required any keywords',
      'Description — excluded keywords',
      'Description — required any keywords',
      'Accepted languages',
    ]);
  });
});
