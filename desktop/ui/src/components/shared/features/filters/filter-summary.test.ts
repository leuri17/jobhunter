import { describe, expect, it } from 'vitest';
import { DEFAULT_JOB_FILTER_CONFIG, type JobFilterConfig } from '@jobhunter/core/filter/schema';
import { humanizeSeniority, shortHash, summarizeConfig } from './filter-summary';

function config(overrides: Partial<JobFilterConfig> = {}): JobFilterConfig {
  return { ...DEFAULT_JOB_FILTER_CONFIG, ...overrides };
}

describe('humanizeSeniority', () => {
  it('capitalizes the level', () => {
    expect(humanizeSeniority('intern')).toBe('Intern');
    expect(humanizeSeniority('executive')).toBe('Executive');
  });
});

describe('shortHash', () => {
  it('shortens a sha256 digest the way the Profile page does', () => {
    expect(shortHash('4b91f00000000000000000000000000000000000000000000000000000090de')).toBe(
      'sha256:4b91f0…90de',
    );
  });
});

describe('summarizeConfig', () => {
  it('describes an accept-all config', () => {
    expect(summarizeConfig(config())).toEqual([
      { label: 'Excluded companies', text: 'No companies excluded' },
      { label: 'Title', text: 'No title rules' },
      { label: 'Description', text: 'No description rules' },
      { label: 'Seniority', text: 'No cap' },
      { label: 'Languages', text: 'Language rule off' },
    ]);
  });

  it('describes a fully populated config', () => {
    expect(
      summarizeConfig(
        config({
          excludedCompanies: ['Acme Corp'],
          title: { excludedKeywords: ['sales', 'marketing'], requiredAnyKeywords: ['react'] },
          description: { excludedKeywords: ['crypto'], requiredAnyKeywords: [] },
          seniority: { maximum: 'senior' },
          languages: {
            accepted: ['English', 'French'],
            rejectWhenExplicitlyRequiresOtherLanguage: true,
          },
        }),
      ),
    ).toEqual([
      { label: 'Excluded companies', text: '1 company excluded' },
      { label: 'Title', text: 'Excludes 2 keywords · Requires any of 1 keyword' },
      { label: 'Description', text: 'Excludes 1 keyword' },
      { label: 'Seniority', text: 'Up to senior' },
      {
        label: 'Languages',
        text: 'Accepts English, French · Rejects jobs that explicitly require another language',
      },
    ]);
  });

  it('describes a language rule without accepted languages', () => {
    expect(
      summarizeConfig(
        config({
          languages: { accepted: [], rejectWhenExplicitlyRequiresOtherLanguage: true },
        }),
      ).at(-1),
    ).toEqual({
      label: 'Languages',
      text: 'Rejects every job that explicitly requires a language',
    });
  });

  it('describes accepted languages when rejection is off', () => {
    expect(
      summarizeConfig(
        config({
          languages: { accepted: ['English'], rejectWhenExplicitlyRequiresOtherLanguage: false },
        }),
      ).at(-1),
    ).toEqual({ label: 'Languages', text: 'Accepts English' });
  });
});
