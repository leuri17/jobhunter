// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DEFAULT_JOB_FILTER_CONFIG, type JobFilterConfig } from '@jobhunter/core/filter/schema';

const { blockerCalls, blockerState } = vi.hoisted(() => ({
  blockerCalls: [] as { shouldBlockFn: () => boolean }[],
  blockerState: { status: 'idle' as 'idle' | 'blocked' },
}));

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    createFileRoute: () => (options: unknown) => options,
    useBlocker: (options: { shouldBlockFn: () => boolean }) => {
      blockerCalls.push(options);
      return { status: blockerState.status, proceed: vi.fn(), reset: vi.fn() };
    },
  };
});

vi.mock('@/components/ui/toast', () => ({
  toast: { add: vi.fn() },
}));

vi.mock('@/lib/api', () => ({
  ApiError: class extends Error {
    constructor(
      public readonly status: number,
      public readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
  api: {
    getActiveFilter: vi.fn(),
    listFilterVersions: vi.fn(),
    saveActiveFilter: vi.fn(),
    previewFilter: vi.fn(),
    refilterJobs: vi.fn(),
    createDefaultFilter: vi.fn(),
  },
}));

import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/ui/toast';
import { FiltersPage } from './filters';

const ACTIVE_CONFIG: JobFilterConfig = DEFAULT_JOB_FILTER_CONFIG;

const ACTIVE_FILTER = {
  id: 12,
  schemaVersion: 1,
  contentHash: '4b91f00000000000000000000000000000000000000000000000000000090de',
  createdAt: '2026-12-19T09:00:00.000Z',
  config: ACTIVE_CONFIG,
};

const SAVED_FILTER = {
  ...ACTIVE_FILTER,
  id: 13,
  contentHash: '9999990000000000000000000000000000000000000000000000000000008888',
  createdAt: '2026-12-20T09:00:00.000Z',
  config: { ...DEFAULT_JOB_FILTER_CONFIG, excludedCompanies: ['Acme Corp'] },
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <FiltersPage />
    </QueryClientProvider>,
  );
}

async function addExcludedCompany(name: string): Promise<void> {
  const input = await screen.findByPlaceholderText('Add a company and press Enter…');
  fireEvent.change(input, { target: { value: name } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

beforeEach(() => {
  vi.clearAllMocks();
  blockerCalls.length = 0;
  blockerState.status = 'idle';
  vi.mocked(api.getActiveFilter).mockResolvedValue({ schemaVersion: 1, filter: ACTIVE_FILTER });
  vi.mocked(api.listFilterVersions).mockResolvedValue({
    schemaVersion: 1,
    versions: [{ ...ACTIVE_FILTER, active: true, invalid: false }],
  });
  vi.mocked(api.createDefaultFilter).mockResolvedValue({
    schemaVersion: 1,
    filter: { id: 1, contentHash: 'h' },
    created: true,
  });
  vi.mocked(api.saveActiveFilter).mockResolvedValue({
    schemaVersion: 1,
    filter: SAVED_FILTER,
    invalidatedFilterResults: 0,
    unchanged: false,
  });
  vi.mocked(api.previewFilter).mockResolvedValue({
    schemaVersion: 1,
    preview: {
      jobsEvaluated: 2,
      draft: { accepted: 1, rejected: 1, error: 0 },
      active: { accepted: 2, rejected: 0, error: 0 },
      delta: { accepted: -1, rejected: 1, error: 0 },
      changedJobs: 1,
      topRejectionReasons: [{ reason: 'excluded_company:Acme Corp', count: 1 }],
    },
  });
  vi.mocked(api.refilterJobs).mockResolvedValue({
    schemaVersion: 1,
    refilter: { total: 5, rerun: 5, reused: 0, accepted: 3, rejected: 2, error: 0 },
  });
});

afterEach(cleanup);

describe('FiltersPage', () => {
  it('offers the default filters on first run', async () => {
    vi.mocked(api.getActiveFilter).mockResolvedValue({ schemaVersion: 1, filter: null });

    renderPage();

    await screen.findByText('No filter configuration is active.');
    fireEvent.click(screen.getByRole('button', { name: 'Create default filters' }));

    await waitFor(() => expect(api.createDefaultFilter).toHaveBeenCalled());
  });

  it('loads the active configuration into the editor', async () => {
    renderPage();

    expect(await screen.findByText('ACTIVE · ver_12')).toBeTruthy();
    expect(screen.getByText('No companies excluded')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save filters' })).toBeTruthy();
  });

  it('saves the edited draft', async () => {
    renderPage();
    await screen.findByText('ACTIVE · ver_12');

    await addExcludedCompany('Acme Corp');
    await screen.findByText('UNSAVED DRAFT');
    fireEvent.click(screen.getByRole('button', { name: 'Save filters' }));

    await waitFor(() =>
      expect(api.saveActiveFilter).toHaveBeenCalledWith({
        ...DEFAULT_JOB_FILTER_CONFIG,
        excludedCompanies: ['Acme Corp'],
      }),
    );
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Filters saved — ver_13' }),
    );
  });

  it('arms the navigation blocker only while the draft is dirty', async () => {
    renderPage();
    await screen.findByText('ACTIVE · ver_12');
    expect(blockerCalls.at(-1)?.shouldBlockFn()).toBe(false);

    await addExcludedCompany('Acme Corp');
    await screen.findByText('UNSAVED DRAFT');

    expect(blockerCalls.at(-1)?.shouldBlockFn()).toBe(true);
  });

  it('offers a filter-only re-filter after a save that invalidated results', async () => {
    vi.mocked(api.saveActiveFilter).mockResolvedValue({
      schemaVersion: 1,
      filter: SAVED_FILTER,
      invalidatedFilterResults: 2,
      unchanged: false,
    });
    renderPage();
    await screen.findByText('ACTIVE · ver_12');
    await addExcludedCompany('Acme Corp');
    fireEvent.click(screen.getByRole('button', { name: 'Save filters' }));

    await screen.findByText('2 stored filter results were invalidated.');
    fireEvent.click(screen.getByRole('button', { name: 'Re-filter existing jobs' }));

    await waitFor(() => expect(api.refilterJobs).toHaveBeenCalled());
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Re-filtered 5 of 5 jobs — 3 accepted, 2 rejected, 0 errors.',
      }),
    );
  });

  it('runs the preview when the tab opens', async () => {
    renderPage();
    await screen.findByText('ACTIVE · ver_12');

    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }));

    await waitFor(() => expect(api.previewFilter).toHaveBeenCalled());
    expect(await screen.findByText('Evaluated 2 jobs.')).toBeTruthy();
  });

  it('reports a load failure with a retry', async () => {
    vi.mocked(api.getActiveFilter).mockRejectedValue(new ApiError(500, 'internal_error', 'boom'));

    renderPage();

    await screen.findByText("Couldn't load your filters");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(api.getActiveFilter).toHaveBeenCalledTimes(2));
  });

  it('reports a failed history query instead of an empty history', async () => {
    vi.mocked(api.listFilterVersions).mockRejectedValue(
      new ApiError(500, 'internal_error', 'boom'),
    );

    renderPage();
    await screen.findByText('ACTIVE · ver_12');
    fireEvent.click(screen.getByRole('tab', { name: 'Version history' }));

    expect(await screen.findByText("Couldn't load your filter history")).toBeTruthy();
    expect(screen.queryByText('No filter versions yet.')).toBeNull();
  });

  it('switches to the rules tab after loading a version', async () => {
    renderPage();
    await screen.findByText('ACTIVE · ver_12');
    fireEvent.click(screen.getByRole('tab', { name: 'Version history' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Load into editor' }));

    expect(await screen.findByRole('tab', { name: 'Rules', selected: true })).toBeTruthy();
  });

  it('shows the invalidation alert after saving from the preview tab', async () => {
    vi.mocked(api.saveActiveFilter).mockResolvedValue({
      schemaVersion: 1,
      filter: SAVED_FILTER,
      invalidatedFilterResults: 3,
      unchanged: false,
    });
    renderPage();
    await screen.findByText('ACTIVE · ver_12');
    await addExcludedCompany('Acme Corp');
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }));

    fireEvent.click(screen.getByRole('button', { name: 'Save filters' }));

    expect(await screen.findByText('3 stored filter results were invalidated.')).toBeTruthy();
  });

  it('asks before leaving with unsaved changes', async () => {
    blockerState.status = 'blocked';

    renderPage();

    expect(await screen.findByText('Leave without saving?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stay' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Discard and leave' })).toBeTruthy();
  });
});
