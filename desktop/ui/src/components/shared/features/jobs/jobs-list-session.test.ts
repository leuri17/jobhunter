import { beforeEach, describe, expect, it } from 'vitest';
import { consumeReturnFocusJobId, jobsListSession } from './jobs-list-session';

beforeEach(() => {
  jobsListSession.returnFocusJobId = null;
  jobsListSession.scrollTopBySearch.clear();
});

describe('consumeReturnFocusJobId', () => {
  it('returns the pending job id', () => {
    jobsListSession.returnFocusJobId = 'job_7';

    expect(consumeReturnFocusJobId()).toBe('job_7');
  });

  it('returns it only once', () => {
    jobsListSession.returnFocusJobId = 'job_7';

    consumeReturnFocusJobId();

    expect(consumeReturnFocusJobId()).toBeNull();
    expect(jobsListSession.returnFocusJobId).toBeNull();
  });

  it('answers null when nothing is pending', () => {
    expect(consumeReturnFocusJobId()).toBeNull();
  });

  it('answers an empty string as nothing pending', () => {
    jobsListSession.returnFocusJobId = '';

    expect(consumeReturnFocusJobId()).toBeNull();
  });
});

describe('jobsListSession.scrollTopBySearch', () => {
  it('keeps one scroll position per search string', () => {
    jobsListSession.scrollTopBySearch.set('{"page":1}', 120);
    jobsListSession.scrollTopBySearch.set('{"page":2}', 480);

    expect(jobsListSession.scrollTopBySearch.get('{"page":1}')).toBe(120);
    expect(jobsListSession.scrollTopBySearch.get('{"page":2}')).toBe(480);
    expect(jobsListSession.scrollTopBySearch.get('{"page":3}')).toBeUndefined();
  });
});
