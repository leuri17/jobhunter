import { describe, expect, it } from 'vitest';
import {
  JOB_SORTS,
  JOB_STATES,
  JOB_TRIAGE_FILTERS,
  JobsSearchSchema,
  buildJobsSearch,
  tabForState,
  withSearchDefaults,
  type JobState,
} from './jobs-search-schema';

describe('JobsSearchSchema', () => {
  it('defaults to the accepted view, newest first, page 1', () => {
    const parsed = JobsSearchSchema.parse({});
    expect(parsed).toEqual({ state: 'accepted', sort: 'newest', page: 1 });
    expect('q' in parsed).toBe(false);
    expect('run' in parsed).toBe(false);
    expect('triage' in parsed).toBe(false);
    expect('minScore' in parsed).toBe(false);
  });

  it('coerces the page from a string', () => {
    expect(JobsSearchSchema.parse({ page: '2' }).page).toBe(2);
  });

  it('falls back to the default for every invalid value', () => {
    expect(JobsSearchSchema.parse({ state: 'nope' }).state).toBe('accepted');
    expect(JobsSearchSchema.parse({ sort: 'nope' }).sort).toBe('newest');
    expect(JobsSearchSchema.parse({ page: 'abc' }).page).toBe(1);
    expect(JobsSearchSchema.parse({ page: '0' }).page).toBe(1);
    expect(JobsSearchSchema.parse({ page: '-3' }).page).toBe(1);
    expect(JobsSearchSchema.parse({ triage: 'nope' }).triage).toBeUndefined();
    expect(JobsSearchSchema.parse({ minScore: 'zz' }).minScore).toBeUndefined();
    expect(JobsSearchSchema.parse({ minScore: '150' }).minScore).toBeUndefined();
    expect(JobsSearchSchema.parse({ run: '12' }).run).toBeUndefined();
  });

  it('trims the query and drops one longer than 120 characters', () => {
    expect(JobsSearchSchema.parse({ q: '  senior  ' }).q).toBe('senior');
    expect(JobsSearchSchema.parse({ q: '   ' }).q).toBeUndefined();
    expect(JobsSearchSchema.parse({ q: 'x'.repeat(120) }).q).toHaveLength(120);
    expect(JobsSearchSchema.parse({ q: 'x'.repeat(121) }).q).toBeUndefined();
  });

  it('keeps every documented value', () => {
    for (const state of JOB_STATES) {
      expect(JobsSearchSchema.parse({ state }).state).toBe(state);
    }
    for (const sort of JOB_SORTS) {
      expect(JobsSearchSchema.parse({ sort }).sort).toBe(sort);
    }
    for (const triage of JOB_TRIAGE_FILTERS) {
      expect(JobsSearchSchema.parse({ triage }).triage).toBe(triage);
    }
    expect(JobsSearchSchema.parse({ run: 'run_12' }).run).toBe('run_12');
    expect(JobsSearchSchema.parse({ minScore: '70' }).minScore).toBe(70);
    expect(JobsSearchSchema.parse({ minScore: '70.5' }).minScore).toBe(70.5);
  });

  it('drops unknown keys', () => {
    expect(JobsSearchSchema.parse({ junk: 1 })).toEqual({
      state: 'accepted',
      sort: 'newest',
      page: 1,
    });
  });
});

describe('tabForState', () => {
  it('puts the triage states in the Jobs tab and the problem states in the Problems tab', () => {
    const triageStates: JobState[] = ['accepted', 'rejected', 'all', 'scored', 'unscored'];
    const problemStates: JobState[] = ['partial', 'filter-errors', 'scoring-errors', 'failed'];

    expect(triageStates.map(tabForState)).toEqual(Array<string>(5).fill('jobs'));
    expect(problemStates.map(tabForState)).toEqual(Array<string>(4).fill('problems'));
  });
});

describe('buildJobsSearch', () => {
  it('drops every default so the default view is a clean /jobs', () => {
    expect(buildJobsSearch({ state: 'accepted', sort: 'newest', page: 1 })).toEqual({});
  });

  it('keeps only the values that differ from the defaults', () => {
    expect(buildJobsSearch({ state: 'rejected', sort: 'newest', page: 1 })).toEqual({
      state: 'rejected',
    });
    expect(
      buildJobsSearch({
        state: 'accepted',
        sort: 'company',
        page: 3,
        q: 'senior',
        run: 'run_12',
        triage: 'saved',
        minScore: 70,
      }),
    ).toEqual({
      sort: 'company',
      page: 3,
      q: 'senior',
      run: 'run_12',
      triage: 'saved',
      minScore: 70,
    });
  });
});

describe('withSearchDefaults', () => {
  it('fills the defaults back in for a stripped search', () => {
    expect(withSearchDefaults({})).toEqual({ state: 'accepted', sort: 'newest', page: 1 });
  });

  it('keeps what the URL carries', () => {
    expect(
      withSearchDefaults({ state: 'partial', sort: 'company', page: 3, q: 'senior', minScore: 70 }),
    ).toEqual({
      state: 'partial',
      sort: 'company',
      page: 3,
      q: 'senior',
      minScore: 70,
    });
  });

  it('round-trips a validated search', () => {
    const parsed = JobsSearchSchema.parse({ state: 'rejected', q: '  senior  ', page: '2' });
    expect(withSearchDefaults(buildJobsSearch(parsed))).toEqual(parsed);
  });
});
