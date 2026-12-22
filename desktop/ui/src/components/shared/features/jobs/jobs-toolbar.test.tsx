// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RefObject } from 'react';
import { JobsToolbar } from './jobs-toolbar';
import type { JobsSearch } from './jobs-search-schema';

afterEach(cleanup);

/** Opens a Base UI select and picks one option — it selects on pointerup. */
function choose(control: string, option: string): void {
  fireEvent.click(screen.getByRole('combobox', { name: control }));
  const item = screen.getByRole('option', { name: option });
  fireEvent.pointerDown(item);
  fireEvent.pointerUp(item);
  fireEvent.click(item);
}

function renderToolbar(search: Partial<JobsSearch> = {}) {
  const onNavigate = vi.fn();
  const searchInputRef: RefObject<HTMLInputElement | null> = { current: null };
  render(
    <JobsToolbar
      search={{ state: 'accepted', sort: 'newest', page: 1, ...search }}
      onNavigate={onNavigate}
      searchInputRef={searchInputRef}
    />,
  );
  return { onNavigate, searchInputRef };
}

describe('JobsToolbar', () => {
  it('offers the Jobs and Problems tabs and marks the active one', () => {
    renderToolbar();
    expect(screen.getByRole('tab', { name: 'Jobs', selected: true })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Problems', selected: false })).toBeDefined();
  });

  it('switches to the Problems tab with the partial view', () => {
    const { onNavigate } = renderToolbar();
    fireEvent.click(screen.getByRole('tab', { name: 'Problems' }));
    expect(onNavigate).toHaveBeenCalledWith({ state: 'partial', page: 1 });
  });

  it('switches back to the Jobs tab with the accepted view', () => {
    const { onNavigate } = renderToolbar({ state: 'scoring-errors' });
    expect(screen.getByRole('tab', { name: 'Problems', selected: true })).toBeDefined();
    fireEvent.click(screen.getByRole('tab', { name: 'Jobs' }));
    expect(onNavigate).toHaveBeenCalledWith({ state: 'accepted', page: 1 });
  });

  it('shows the triage states as chips in the Jobs tab', () => {
    renderToolbar();
    for (const label of ['Accepted', 'Rejected', 'All', 'Scored', 'Unscored']) {
      expect(screen.getByRole('button', { name: label })).toBeDefined();
    }
    expect(screen.queryByRole('button', { name: 'Filter errors' })).toBeNull();
  });

  it('shows the problem states as chips in the Problems tab', () => {
    renderToolbar({ state: 'partial' });
    for (const label of ['Partial extraction', 'Filter errors', 'Scoring errors']) {
      expect(screen.getByRole('button', { name: label })).toBeDefined();
    }
    expect(screen.queryByRole('button', { name: 'Accepted' })).toBeNull();
  });

  it('writes the chosen state and resets the page', () => {
    const { onNavigate } = renderToolbar({ page: 4 });
    fireEvent.click(screen.getByRole('button', { name: 'Rejected' }));
    expect(onNavigate).toHaveBeenCalledWith({ state: 'rejected', page: 1 });
  });

  it('keeps the raw search text while the URL receives the trimmed value', () => {
    const { onNavigate } = renderToolbar();
    const input = screen.getByRole('searchbox', { name: 'Search jobs' });

    fireEvent.change(input, { target: { value: 'senior ' } });

    expect((input as HTMLInputElement).value).toBe('senior ');
    expect(onNavigate).toHaveBeenCalledWith({ q: 'senior', page: 1 }, { replace: true });
  });

  it('drops the query from the URL when the box is emptied', () => {
    const { onNavigate } = renderToolbar({ q: 'senior' });
    const input = screen.getByRole('searchbox', { name: 'Search jobs' });
    expect((input as HTMLInputElement).value).toBe('senior');

    fireEvent.change(input, { target: { value: '   ' } });

    expect(onNavigate).toHaveBeenCalledWith({ q: undefined, page: 1 }, { replace: true });
  });

  it('clears the query on Escape', () => {
    const { onNavigate } = renderToolbar({ q: 'senior' });
    const input = screen.getByRole('searchbox', { name: 'Search jobs' });

    fireEvent.keyDown(input, { key: 'Escape' });

    expect(onNavigate).toHaveBeenCalledWith({ q: undefined, page: 1 }, { replace: true });
  });

  it('renders the run chip only when a run is scoped', () => {
    const { onNavigate } = renderToolbar({ run: 'run_12' });
    fireEvent.click(screen.getByRole('button', { name: 'Remove run_12' }));
    expect(onNavigate).toHaveBeenCalledWith({ run: undefined, page: 1 });

    cleanup();
    renderToolbar();
    expect(screen.queryByRole('button', { name: 'Remove run_12' })).toBeNull();
  });

  it('offers the minimum score only in the scored view', () => {
    renderToolbar({ state: 'scored' });
    expect(screen.getByRole('spinbutton', { name: 'Minimum score' })).toBeDefined();

    cleanup();
    renderToolbar({ state: 'accepted' });
    expect(screen.queryByRole('spinbutton', { name: 'Minimum score' })).toBeNull();
  });

  it('writes the minimum score as a number', () => {
    const { onNavigate } = renderToolbar({ state: 'scored' });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Minimum score' }), {
      target: { value: '70' },
    });
    expect(onNavigate).toHaveBeenCalledWith({ minScore: 70, page: 1 }, { replace: true });
  });

  it('offers the triage and sort controls', () => {
    renderToolbar({ triage: 'saved', sort: 'company' });
    expect(screen.getByRole('combobox', { name: 'Triage filter' })).toBeDefined();
    expect(screen.getByRole('combobox', { name: 'Sort' })).toBeDefined();
  });

  it('writes the triage filter to the URL', () => {
    const { onNavigate } = renderToolbar();

    choose('Triage filter', 'Saved');

    expect(onNavigate).toHaveBeenCalledWith({ triage: 'saved', page: 1 });
  });

  it('writes the sort to the URL', () => {
    const { onNavigate } = renderToolbar();

    choose('Sort', 'Company');

    expect(onNavigate).toHaveBeenCalledWith({ sort: 'company', page: 1 });
  });
});
