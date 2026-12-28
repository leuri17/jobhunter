// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { historyPayload, jobPayload, scoreHistoryRow } from './job-test-fixtures';
import { JobModelUsageSection } from './job-model-usage-section';
import type { GetJobResponse } from '@/lib/types';

afterEach(cleanup);

type Score = GetJobResponse['currentScore'];

const SCORED: Score = {
  ...jobPayload(7, null).currentScore,
  overallScore: 82,
  displayScore: '82.0',
  success: true,
  model: 'gpt-5.6-sol',
  reasoningEffort: 'medium',
  promptVersion: 'prompt-v1',
  rubricVersion: 'rubric-v1',
};

const UNSCORED: Score = { ...jobPayload(7, null).currentScore };

describe('JobModelUsageSection', () => {
  it('renders nothing when the job has no score', () => {
    const { container } = render(
      <JobModelUsageSection score={UNSCORED} history={historyPayload()} />,
    );

    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when the active score attempt failed', () => {
    const { container } = render(
      <JobModelUsageSection
        score={{ ...SCORED, success: false, errorCode: 'scoring_provider_error' }}
        history={historyPayload()}
      />,
    );

    expect(container.innerHTML).toBe('');
  });

  it('starts collapsed', () => {
    render(<JobModelUsageSection score={SCORED} history={historyPayload()} />);

    expect(
      screen.getByRole('button', { name: 'Model & usage' }).getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('shows the model, reasoning effort and prompt and rubric versions', () => {
    render(<JobModelUsageSection score={SCORED} history={historyPayload()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Model & usage' }));

    expect(screen.getByText('gpt-5.6-sol')).toBeDefined();
    expect(screen.getByText('medium')).toBeDefined();
    expect(screen.getByText('prompt-v1')).toBeDefined();
    expect(screen.getByText('rubric-v1')).toBeDefined();
  });

  it('shows the token usage of the active score row', () => {
    render(
      <JobModelUsageSection
        score={SCORED}
        history={historyPayload([], [scoreHistoryRow({ active: true })])}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Model & usage' }));

    expect(screen.getByText('4,120')).toBeDefined();
    expect(screen.getByText('380')).toBeDefined();
  });

  it('ignores the usage of a row that is not the active one', () => {
    render(
      <JobModelUsageSection
        score={SCORED}
        history={historyPayload(
          [],
          [
            scoreHistoryRow({ active: true, usage: null }),
            scoreHistoryRow({
              id: 30,
              active: false,
              usage: { promptTokens: 9, completionTokens: 9 },
            }),
          ],
        )}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Model & usage' }));

    expect(screen.getByText('Usage was not recorded')).toBeDefined();
    expect(screen.queryByText('9')).toBeNull();
  });

  it('says the usage was not recorded when the history has not loaded', () => {
    render(<JobModelUsageSection score={SCORED} history={undefined} />);

    fireEvent.click(screen.getByRole('button', { name: 'Model & usage' }));

    expect(screen.getByText('Usage was not recorded')).toBeDefined();
  });

  it('says the usage was not recorded when no row carries any', () => {
    render(
      <JobModelUsageSection
        score={SCORED}
        history={historyPayload([], [scoreHistoryRow({ active: true, usage: null })])}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Model & usage' }));

    expect(screen.getByText('Usage was not recorded')).toBeDefined();
  });
});
