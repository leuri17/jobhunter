// @vitest-environment happy-dom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobsSearch } from './jobs-search-schema';

const { linkProps } = vi.hoisted(() => ({
  linkProps: [] as { to: string | undefined; search: unknown }[],
}));

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    Link: ({ to, search, children }: { to?: string; search?: unknown; children?: ReactNode }) => {
      linkProps.push({ to, search });
      return <a href={to ?? '#'}>{children}</a>;
    },
  };
});

const { JobsEmptyState } = await import('./jobs-list-states');

beforeEach(() => {
  linkProps.length = 0;
});

afterEach(cleanup);

function renderEmpty(
  search: Partial<JobsSearch>,
  allTotal: number | null,
  hiddenTotal: number | null = 0,
) {
  const onClearFilters = vi.fn();
  render(
    <JobsEmptyState
      search={{ state: 'accepted', sort: 'newest', page: 1, ...search }}
      allTotal={allTotal}
      hiddenTotal={hiddenTotal}
      onClearFilters={onClearFilters}
    />,
  );
  return { onClearFilters };
}

describe('JobsEmptyState', () => {
  it('explains where discovery errors live', () => {
    renderEmpty({ state: 'failed' }, 12);
    expect(screen.getByText('Discovery errors belong to their run')).toBeDefined();
    expect(linkProps.some((link) => link.to === '/runs')).toBe(true);
  });

  it('says there are no jobs at all when the library is empty', () => {
    renderEmpty({}, 0);
    expect(screen.getByText('No jobs yet')).toBeDefined();
    expect(linkProps.some((link) => link.to === '/pipeline')).toBe(true);
  });

  it('says every job is hidden when the library holds only hidden jobs', () => {
    renderEmpty({}, 0, 3);
    expect(screen.getByText('Nothing left in this view')).toBeDefined();
    expect(screen.queryByText('No jobs yet')).toBeNull();
    expect(linkProps.some((link) => link.search !== undefined)).toBe(true);
  });

  it('says nothing was accepted when jobs exist', () => {
    renderEmpty({}, 12);
    expect(screen.getByText('No accepted jobs')).toBeDefined();
    expect(linkProps.some((link) => link.to === '/filters')).toBe(true);
    expect(linkProps.some((link) => link.search !== undefined)).toBe(true);
  });

  it('gives the rejected view its own copy', () => {
    renderEmpty({ state: 'rejected' }, 12);
    expect(screen.getByText('No rejected jobs')).toBeDefined();
  });

  it('gives the scored and unscored views their own copy', () => {
    renderEmpty({ state: 'scored' }, 12);
    expect(screen.getByText('No scored jobs')).toBeDefined();

    cleanup();
    renderEmpty({ state: 'unscored' }, 12);
    expect(screen.getByText('No unscored jobs')).toBeDefined();
  });

  it('gives each problem state its own copy', () => {
    renderEmpty({ state: 'partial' }, 12);
    expect(screen.getByText('No partial extractions')).toBeDefined();

    cleanup();
    renderEmpty({ state: 'filter-errors' }, 12);
    expect(screen.getByText('No filter errors')).toBeDefined();

    cleanup();
    renderEmpty({ state: 'scoring-errors' }, 12);
    expect(screen.getByText('No scoring errors')).toBeDefined();
  });

  it('offers to clear the filters when the search or a filter is active', () => {
    const { onClearFilters } = renderEmpty({ q: 'senior' }, 12);
    expect(screen.getByText('No jobs match these filters')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it('says there are no hidden jobs for triage=hidden', () => {
    renderEmpty({ triage: 'hidden' }, 12);
    expect(screen.getByText('No hidden jobs')).toBeDefined();
    expect(screen.queryByText('No jobs match these filters')).toBeNull();
  });
});
