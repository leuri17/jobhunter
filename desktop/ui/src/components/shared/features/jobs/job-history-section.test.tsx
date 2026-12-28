// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { filterHistoryRow, historyPayload, scoreHistoryRow } from './job-test-fixtures';
import { JobHistorySection } from './job-history-section';

afterEach(cleanup);

const OLDER = '2026-12-19T09:00:00.000Z';
const NEWER = '2026-12-21T09:00:00.000Z';

const FULL_HISTORY = historyPayload(
  [
    filterHistoryRow({
      id: 13,
      timestamp: NEWER,
      outcome: 'accepted',
      active: true,
      rejectionReasons: [],
    }),
    filterHistoryRow({
      id: 12,
      timestamp: OLDER,
      outcome: 'rejected',
      active: false,
      rejectionReasons: ['excluded_company:Globex'],
    }),
  ],
  [
    scoreHistoryRow({ id: 32, timestamp: NEWER, overallScore: 85, active: true }),
    scoreHistoryRow({ id: 31, timestamp: OLDER, overallScore: 60, active: false }),
  ],
);

describe('JobHistorySection', () => {
  it('renders nothing while the history is still loading', () => {
    const { container } = render(<JobHistorySection history={undefined} />);

    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when there is only the current row', () => {
    const { container } = render(
      <JobHistorySection
        history={historyPayload([filterHistoryRow({ active: true })], [scoreHistoryRow()])}
      />,
    );

    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when a job has never been filtered or scored', () => {
    const { container } = render(<JobHistorySection history={historyPayload()} />);

    expect(container.innerHTML).toBe('');
  });

  it('starts collapsed', () => {
    render(<JobHistorySection history={FULL_HISTORY} />);

    expect(screen.getByRole('button', { name: 'History' }).getAttribute('aria-expanded')).toBe(
      'false',
    );
  });

  it('lists previous filter results with their outcome and reasons', () => {
    render(<JobHistorySection history={FULL_HISTORY} />);

    fireEvent.click(screen.getByRole('button', { name: 'History' }));

    expect(screen.getByText('accepted')).toBeDefined();
    expect(screen.getByText('rejected')).toBeDefined();
    expect(screen.getByText('Excluded company: Globex')).toBeDefined();
  });

  it('lists previous scores with their score and model', () => {
    render(<JobHistorySection history={FULL_HISTORY} />);

    fireEvent.click(screen.getByRole('button', { name: 'History' }));

    expect(screen.getByText('85')).toBeDefined();
    expect(screen.getByText('60')).toBeDefined();
    expect(screen.getAllByText('gpt-5.6-sol').length).toBeGreaterThan(0);
  });

  it('marks the active row', () => {
    render(<JobHistorySection history={FULL_HISTORY} />);

    fireEvent.click(screen.getByRole('button', { name: 'History' }));

    expect(screen.getAllByText('Current')).toHaveLength(2);
  });

  it('renders only the score list when only scores have history', () => {
    render(
      <JobHistorySection
        history={historyPayload(
          [filterHistoryRow({ active: true })],
          [
            scoreHistoryRow({ active: true }),
            scoreHistoryRow({ id: 30, active: false, overallScore: 60 }),
          ],
        )}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'History' }));

    expect(screen.getByText('60')).toBeDefined();
    expect(screen.queryByText('rejected')).toBeNull();
  });
});
