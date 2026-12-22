import { describe, expect, it } from 'vitest';

import { JobsSearchSchema, isProblemState } from './jobs-search-schema';

describe('JobsSearchSchema', () => {
  it('fills the defaults for an empty search', () => {
    const parsed = JobsSearchSchema.parse({});
    expect(parsed.state).toBe('accepted');
    expect(parsed.sort).toBe('newest');
    expect(parsed.page).toBe(1);
    expect(parsed.q).toBeUndefined();
    expect(parsed.triage).toBeUndefined();
    expect(parsed.run).toBeUndefined();
    expect(parsed.minScore).toBeUndefined();
  });

  it('keeps the values it understands', () => {
    const parsed = JobsSearchSchema.parse({
      state: 'rejected',
      q: 'acme',
      sort: 'company',
      page: '3',
      run: 'run_12',
      triage: 'hidden',
      minScore: '70',
    });
    expect(parsed).toEqual({
      state: 'rejected',
      q: 'acme',
      sort: 'company',
      page: 3,
      run: 'run_12',
      triage: 'hidden',
      minScore: 70,
    });
  });

  it('falls back to the defaults for values it does not understand', () => {
    const parsed = JobsSearchSchema.parse({
      state: 'sideways',
      sort: 'upwards',
      page: 'abc',
      page2: 'ignored',
    });
    expect(parsed.state).toBe('accepted');
    expect(parsed.sort).toBe('newest');
    expect(parsed.page).toBe(1);
  });

  it('rejects a page below the first and a run that is not a run id', () => {
    expect(JobsSearchSchema.parse({ page: '0' }).page).toBe(1);
    expect(JobsSearchSchema.parse({ run: 'nope' }).run).toBeUndefined();
    expect(JobsSearchSchema.parse({ run: 'run_12' }).run).toBe('run_12');
  });

  it('trims the query and drops the unknown keys', () => {
    const parsed = JobsSearchSchema.parse({ q: '  acme  ', something: 'else' });
    expect(parsed.q).toBe('acme');
    expect('something' in parsed).toBe(false);
  });

  it('knows which states belong to the problems tab', () => {
    expect(isProblemState('partial')).toBe(true);
    expect(isProblemState('filter-errors')).toBe(true);
    expect(isProblemState('scoring-errors')).toBe(true);
    expect(isProblemState('accepted')).toBe(false);
  });
});
