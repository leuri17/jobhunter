import { describe, expect, it } from 'vitest';
import {
  JOBS_PAGE_SIZE,
  jobsListQueryKey,
  jobsListSearchFromKey,
  listJobsParams,
} from './jobs-list-query';
import { withSearchDefaults } from './jobs-search-schema';

describe('listJobsParams', () => {
  it('always sends state, limit, page and sort', () => {
    expect(listJobsParams(withSearchDefaults({}))).toEqual({
      state: 'accepted',
      limit: JOBS_PAGE_SIZE,
      page: 1,
      sort: 'newest',
    });
  });

  it('sends every refinement that is set and no key that is not', () => {
    const params = listJobsParams(
      withSearchDefaults({
        state: 'scored',
        q: 'acme',
        sort: 'company',
        page: 3,
        run: 'run_12',
        triage: 'saved',
        minScore: 70,
      }),
    );

    expect(params).toEqual({
      state: 'scored',
      limit: JOBS_PAGE_SIZE,
      page: 3,
      sort: 'company',
      q: 'acme',
      run: 'run_12',
      triage: 'saved',
      minScore: 70,
    });
    expect(Object.keys(params).sort()).toEqual(
      ['limit', 'minScore', 'page', 'q', 'run', 'sort', 'state', 'triage'].sort(),
    );
  });

  it('omits q, run, triage and minScore when they are absent', () => {
    const params = listJobsParams(withSearchDefaults({ state: 'rejected' }));

    expect('q' in params).toBe(false);
    expect('run' in params).toBe(false);
    expect('triage' in params).toBe(false);
    expect('minScore' in params).toBe(false);
  });
});

describe('jobsListQueryKey', () => {
  it('keys the list query on the full search', () => {
    const search = withSearchDefaults({ state: 'rejected', page: 2 });

    expect(jobsListQueryKey(search)).toEqual(['jobs', search]);
  });

  it('builds the same key from a default search and from an explicit one', () => {
    // The detail page's prev/next and the list page must hit one cache entry:
    // a route that spells the defaults out may not produce a second key.
    expect(jobsListQueryKey(withSearchDefaults({}))).toEqual(
      jobsListQueryKey(withSearchDefaults({ state: 'accepted', sort: 'newest', page: 1 })),
    );
  });
});

describe('jobsListSearchFromKey', () => {
  it('reads the search out of a list query key', () => {
    const search = withSearchDefaults({ state: 'all', q: 'acme' });

    expect(jobsListSearchFromKey(['jobs', search])).toEqual(search);
  });

  it('returns null for the probe queries and for a bare prefix', () => {
    expect(jobsListSearchFromKey(['jobs', 'probe', 'all'])).toBeNull();
    expect(jobsListSearchFromKey(['jobs', 'probe', 'hidden'])).toBeNull();
    expect(jobsListSearchFromKey(['jobs'])).toBeNull();
  });

  it('returns null for a key whose search is not a jobs search', () => {
    expect(jobsListSearchFromKey(['jobs', { state: 'nope' }])).toBeNull();
    expect(
      jobsListSearchFromKey(['jobs', { state: 'accepted', sort: 'newest', page: 0 }]),
    ).toBeNull();
    expect(jobsListSearchFromKey(['jobs', null])).toBeNull();
  });
});
