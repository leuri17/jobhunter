import { describe, expect, it } from 'vitest';

import { JobsSearchSchema, isProblemState, resolveJobsSearch } from './jobs-search-schema';

describe('JobsSearchSchema', () => {
  it('leaves the defaults implicit, so the default view is a clean URL', () => {
    const parsed = JobsSearchSchema.parse({});
    expect(parsed).toEqual({});
    const resolved = resolveJobsSearch(parsed);
    expect(resolved.state).toBe('accepted');
    expect(resolved.sort).toBe('newest');
    expect(resolved.page).toBe(1);
    expect(resolved.q).toBeUndefined();
    expect(resolved.triage).toBeUndefined();
    expect(resolved.run).toBeUndefined();
    expect(resolved.minScore).toBeUndefined();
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

  it('drops the values it does not understand', () => {
    const parsed = JobsSearchSchema.parse({
      state: 'sideways',
      sort: 'upwards',
      page: 'abc',
      triage: 'maybe',
    });
    expect(parsed.state).toBeUndefined();
    expect(parsed.sort).toBeUndefined();
    expect(parsed.page).toBeUndefined();
    expect(parsed.triage).toBeUndefined();
    const resolved = resolveJobsSearch(parsed);
    expect(resolved.state).toBe('accepted');
    expect(resolved.sort).toBe('newest');
    expect(resolved.page).toBe(1);
  });

  it('rejects a page below the first and a run that is not a run id', () => {
    expect(JobsSearchSchema.parse({ page: '0' }).page).toBeUndefined();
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
