import { useEffect, type RefObject } from 'react';
import { jobsListSession } from './jobs-list-session';

/**
 * Remember and restore the list's scroll position per search-param string.
 *
 * `__root.tsx` scrolls inside `<main className="flex-1 overflow-auto">`, so
 * TanStack Router's window-level scroll restoration does not apply. The hook
 * resolves that scroller from `containerRef` and keeps its `scrollTop` in a
 * module-level map, so returning from a detail page lands where the user left.
 */
export function useJobsScrollRestoration(
  searchKey: string,
  containerRef: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    const scroller = containerRef.current?.closest('main') ?? null;
    if (scroller === null) return;

    scroller.scrollTop = jobsListSession.scrollTopBySearch.get(searchKey) ?? 0;

    return () => {
      jobsListSession.scrollTopBySearch.set(searchKey, scroller.scrollTop);
    };
  }, [searchKey, containerRef]);
}
