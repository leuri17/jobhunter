// @vitest-environment happy-dom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RefObject } from 'react';
import { jobsListSession } from './jobs-list-session';
import { useJobsScrollRestoration } from './use-jobs-scroll-restoration';

afterEach(cleanup);

beforeEach(() => {
  jobsListSession.scrollTopBySearch.clear();
  document.body.innerHTML = '';
});

function mountScroller(): {
  main: HTMLElement;
  container: HTMLElement;
  ref: RefObject<HTMLElement>;
} {
  const main = document.createElement('main');
  const container = document.createElement('div');
  main.appendChild(container);
  document.body.appendChild(main);
  return { main, container, ref: { current: container } };
}

describe('useJobsScrollRestoration', () => {
  it('restores the remembered position on mount', () => {
    const { main, ref } = mountScroller();
    jobsListSession.scrollTopBySearch.set('a', 240);

    renderHook(() => useJobsScrollRestoration('a', ref));

    expect(main.scrollTop).toBe(240);
  });

  it('starts at the top when nothing was remembered', () => {
    const { main, ref } = mountScroller();
    main.scrollTop = 999;

    renderHook(() => useJobsScrollRestoration('a', ref));

    expect(main.scrollTop).toBe(0);
  });

  it('remembers the position on unmount', () => {
    const { main, ref } = mountScroller();
    const { unmount } = renderHook(() => useJobsScrollRestoration('a', ref));

    main.scrollTop = 120;
    unmount();

    expect(jobsListSession.scrollTopBySearch.get('a')).toBe(120);
  });

  it('remembers the old position and restores the new one when the search changes', () => {
    const { main, ref } = mountScroller();
    const { rerender } = renderHook(
      ({ searchKey }: { readonly searchKey: string }) => useJobsScrollRestoration(searchKey, ref),
      { initialProps: { searchKey: 'a' } },
    );
    main.scrollTop = 300;

    rerender({ searchKey: 'b' });

    expect(jobsListSession.scrollTopBySearch.get('a')).toBe(300);
    expect(main.scrollTop).toBe(0);

    main.scrollTop = 60;
    rerender({ searchKey: 'a' });

    expect(jobsListSession.scrollTopBySearch.get('b')).toBe(60);
    expect(main.scrollTop).toBe(300);
  });

  it('does nothing when the container is not inside a scrollable main', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const ref = { current: container } as RefObject<HTMLElement>;

    expect(() => renderHook(() => useJobsScrollRestoration('a', ref))).not.toThrow();
    expect(jobsListSession.scrollTopBySearch.size).toBe(0);
  });

  it('does nothing when the ref is empty', () => {
    const ref = { current: null } as unknown as RefObject<HTMLElement>;

    expect(() => renderHook(() => useJobsScrollRestoration('a', ref))).not.toThrow();
    expect(jobsListSession.scrollTopBySearch.size).toBe(0);
  });
});
