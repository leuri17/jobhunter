// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReevaluationPlan, ScoringPlan } from '@jobhunter/core/reevaluation';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/ui/toast';
import { JobReevaluateDialog } from './job-reevaluate-dialog';

vi.mock('@/components/ui/toast', () => ({ toast: { add: vi.fn(), close: vi.fn() } }));
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ApiError: actual.ApiError,
    api: { reevaluateJobs: vi.fn() },
  };
});

afterEach(cleanup);

const SCORING_PLAN: ScoringPlan = {
  schemaVersion: 1,
  runId: 0,
  searchExecutionId: 0,
  jobsDiscovered: 1,
  jobsAccepted: 1,
  scoresReused: 0,
  newAiProviderRequests: 1,
  skippedScoringCategories: [],
  scoringConcurrency: 1,
  perJob: [
    {
      jobId: 7,
      sourceJobId: 'li_7',
      kind: 'complete',
      isEligible: true,
      estimatedInputBytes: 50_000,
      reason: null,
    },
  ],
};

function plan(overrides: Partial<ReevaluationPlan> = {}): ReevaluationPlan {
  return {
    schemaVersion: 2,
    scope: 'job',
    dryRun: true,
    jobId: 'job_7',
    filtersToReevaluate: [],
    jobsToScore: [],
    skipped: [],
    scoringPlan: null,
    jobScoring: { model: 'gpt-5.6-sol', reasoningEffort: 'medium' },
    totals: {
      filtersRerun: 0,
      scoresRerun: 0,
      scoresInvalidated: 0,
      scoresFailed: 0,
      skipped: 0,
      scoringDeclinedByUser: false,
    },
    ...overrides,
  };
}

const FILTER_ENTRY = {
  jobId: 'job_7',
  internalId: 7,
  sourceJobId: 'li_7',
  action: 'would-rerun' as const,
  fingerprint: 'fp',
  scoreInvalidated: false,
};

function renderDialog(filterOutcome: 'accepted' | 'rejected' | 'error' | null = 'accepted') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onConfirmed = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <JobReevaluateDialog
        jobId="job_7"
        internalId={7}
        filterOutcome={filterOutcome}
        onConfirmed={onConfirmed}
      />
    </QueryClientProvider>,
  );
  return { queryClient, onConfirmed };
}

const reevaluate = (): HTMLElement => screen.getByRole('button', { name: 'Re-evaluate' });

beforeEach(() => {
  vi.mocked(api.reevaluateJobs).mockResolvedValue({ schemaVersion: 1, plan: plan() });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('JobReevaluateDialog', () => {
  it('asks for a dry run and nothing else', async () => {
    renderDialog();

    fireEvent.click(reevaluate());

    await waitFor(() => expect(api.reevaluateJobs).toHaveBeenCalledTimes(1));
    expect(api.reevaluateJobs).toHaveBeenCalledWith({ scope: 'job', jobId: 7, dryRun: true });
  });

  it('disables the button while the dry run is in flight', async () => {
    vi.mocked(api.reevaluateJobs).mockReturnValue(new Promise(() => undefined));
    renderDialog();

    fireEvent.click(reevaluate());

    await waitFor(() => expect(reevaluate()).toHaveProperty('disabled', true));
  });

  it('says everything is up to date and opens no dialog for an empty plan', async () => {
    renderDialog();

    fireEvent.click(reevaluate());

    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith({
        type: 'success',
        title: 'Everything is already up to date.',
      }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.reevaluateJobs).toHaveBeenCalledTimes(1);
  });

  it('states what will happen, from the plan alone', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({
        filtersToReevaluate: [FILTER_ENTRY],
        jobsToScore: [{ ...FILTER_ENTRY, action: 'would-rerun' }],
        scoringPlan: SCORING_PLAN,
        totals: {
          filtersRerun: 1,
          scoresRerun: 1,
          scoresInvalidated: 0,
          scoresFailed: 0,
          skipped: 0,
          scoringDeclinedByUser: false,
        },
      }),
    });
    renderDialog();

    fireEvent.click(reevaluate());

    expect(await screen.findByRole('alertdialog')).toBeDefined();
    expect(screen.getByText('Re-runs the filters for this job')).toBeDefined();
    expect(
      screen.getByText('Sends 1 scoring request to gpt-5.6-sol (reasoning effort: medium)'),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Re-evaluate' })).toBeDefined();
  });

  it('pluralises more than one scoring request', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({
        filtersToReevaluate: [FILTER_ENTRY],
        scoringPlan: { ...SCORING_PLAN, newAiProviderRequests: 3 },
      }),
    });
    renderDialog();

    fireEvent.click(reevaluate());

    expect(
      await screen.findByText('Sends 3 scoring requests to gpt-5.6-sol (reasoning effort: medium)'),
    ).toBeDefined();
  });

  it('says the filters are current when the plan re-runs none', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({ jobsToScore: [FILTER_ENTRY], scoringPlan: SCORING_PLAN }),
    });
    renderDialog();

    fireEvent.click(reevaluate());

    expect(await screen.findByText('Filters are already current')).toBeDefined();
  });

  it('offers Re-run filters and says no AI request will be sent when the plan has none', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({ filtersToReevaluate: [FILTER_ENTRY] }),
    });
    renderDialog();

    fireEvent.click(reevaluate());

    expect(await screen.findByRole('alertdialog')).toBeDefined();
    expect(screen.getByText('No AI request will be sent.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Re-run filters' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Re-evaluate' })).toBeNull();
  });

  it('treats a scoring plan with zero requests as no AI request', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({
        filtersToReevaluate: [FILTER_ENTRY],
        scoringPlan: { ...SCORING_PLAN, newAiProviderRequests: 0 },
      }),
    });
    renderDialog();

    fireEvent.click(reevaluate());

    expect(await screen.findByText('No AI request will be sent.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Re-run filters' })).toBeDefined();
  });

  it('says the score is current when an accepted job needs no scoring', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({ filtersToReevaluate: [FILTER_ENTRY] }),
    });
    renderDialog('accepted');

    fireEvent.click(reevaluate());

    expect(await screen.findByText('No scoring request — the score is current')).toBeDefined();
  });

  it('says the job is not accepted when a rejected job needs no scoring', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({ filtersToReevaluate: [FILTER_ENTRY] }),
    });
    renderDialog('rejected');

    fireEvent.click(reevaluate());

    expect(
      await screen.findByText('No scoring request — the job is not accepted by the filters'),
    ).toBeDefined();
  });

  it('says the job has not been filtered yet when it never was', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({ filtersToReevaluate: [FILTER_ENTRY] }),
    });
    renderDialog(null);

    fireEvent.click(reevaluate());

    expect(
      await screen.findByText('No scoring request — the job has not been filtered yet'),
    ).toBeDefined();
  });

  it('says the last filter run failed when it did', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({ filtersToReevaluate: [FILTER_ENTRY] }),
    });
    renderDialog('error');

    fireEvent.click(reevaluate());

    expect(
      await screen.findByText('No scoring request — the last filter run failed'),
    ).toBeDefined();
  });

  it('sends nothing when the dialog is cancelled', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({ filtersToReevaluate: [FILTER_ENTRY], scoringPlan: SCORING_PLAN }),
    });
    renderDialog();

    fireEvent.click(reevaluate());
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(api.reevaluateJobs).toHaveBeenCalledTimes(1);
  });

  it('confirms the scoring request and refreshes everything the rerun can change', async () => {
    vi.mocked(api.reevaluateJobs)
      .mockResolvedValueOnce({
        schemaVersion: 1,
        plan: plan({ filtersToReevaluate: [FILTER_ENTRY], scoringPlan: SCORING_PLAN }),
      })
      .mockResolvedValueOnce({
        schemaVersion: 1,
        plan: plan({
          dryRun: false,
          filtersToReevaluate: [{ ...FILTER_ENTRY, action: 'reran' }],
          jobsToScore: [{ ...FILTER_ENTRY, action: 'reran' }],
          scoringPlan: SCORING_PLAN,
          totals: {
            filtersRerun: 1,
            scoresRerun: 1,
            scoresInvalidated: 0,
            scoresFailed: 0,
            skipped: 0,
            scoringDeclinedByUser: false,
          },
        }),
      });
    const { queryClient, onConfirmed } = renderDialog();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    fireEvent.click(reevaluate());
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: 'Re-evaluate' }));

    await waitFor(() => expect(api.reevaluateJobs).toHaveBeenCalledTimes(2));
    expect(api.reevaluateJobs).toHaveBeenLastCalledWith({
      scope: 'job',
      jobId: 7,
      confirmScoring: true,
    });
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['job', 'job_7'] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['jobs'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['runs'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['job-history', 'job_7'] });
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith({
        type: 'success',
        title: 'Re-evaluated: 1 filter re-run, 1 score re-run.',
      }),
    );
  });

  it('confirms a filter-only rerun through the same confirm call', async () => {
    vi.mocked(api.reevaluateJobs)
      .mockResolvedValueOnce({
        schemaVersion: 1,
        plan: plan({ filtersToReevaluate: [FILTER_ENTRY] }),
      })
      .mockResolvedValueOnce({
        schemaVersion: 1,
        plan: plan({
          dryRun: false,
          filtersToReevaluate: [{ ...FILTER_ENTRY, action: 'reran' }],
          totals: {
            filtersRerun: 1,
            scoresRerun: 0,
            scoresInvalidated: 0,
            scoresFailed: 0,
            skipped: 0,
            scoringDeclinedByUser: false,
          },
        }),
      });
    renderDialog();

    fireEvent.click(reevaluate());
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: 'Re-run filters' }));

    await waitFor(() =>
      expect(api.reevaluateJobs).toHaveBeenLastCalledWith({
        scope: 'job',
        jobId: 7,
        confirmScoring: true,
      }),
    );
    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith({
        type: 'success',
        title: 'Re-evaluated: 1 filter re-run.',
      }),
    );
  });

  it('reports a failed dry run in a dialog with the re-evaluate guidance', async () => {
    vi.mocked(api.reevaluateJobs).mockRejectedValue(
      new ApiError(503, 'ai_provider_unavailable', 'no key'),
    );
    renderDialog();

    fireEvent.click(reevaluate());

    expect(await screen.findByTestId('api-error-dialog')).toBeDefined();
    expect(screen.queryByTestId('job-reevaluate-dialog')).toBeNull();
  });

  it('reports a failed confirm in a dialog and keeps the plan dialog closed', async () => {
    vi.mocked(api.reevaluateJobs)
      .mockResolvedValueOnce({
        schemaVersion: 1,
        plan: plan({ filtersToReevaluate: [FILTER_ENTRY], scoringPlan: SCORING_PLAN }),
      })
      .mockRejectedValueOnce(new ApiError(500, 'internal_error', 'boom'));
    renderDialog();

    fireEvent.click(reevaluate());
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: 'Re-evaluate' }));

    expect(await screen.findByTestId('api-error-dialog')).toBeDefined();
  });

  it('never sends a scoring request without the confirm click', async () => {
    vi.mocked(api.reevaluateJobs).mockResolvedValue({
      schemaVersion: 1,
      plan: plan({ filtersToReevaluate: [FILTER_ENTRY], scoringPlan: SCORING_PLAN }),
    });
    renderDialog();

    fireEvent.click(reevaluate());
    await screen.findByRole('alertdialog');

    for (const call of vi.mocked(api.reevaluateJobs).mock.calls) {
      expect(call[0]).not.toHaveProperty('confirmScoring');
    }
  });
});
