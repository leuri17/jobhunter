// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FilterVerdictBadge } from './filter-verdict-badge';

afterEach(cleanup);

describe('FilterVerdictBadge', () => {
  it('renders each verdict with its own label', () => {
    for (const [verdict, label] of [
      ['accepted', 'Accepted'],
      ['rejected', 'Rejected'],
      ['error', 'Filter error'],
      ['none', 'Not filtered'],
    ] as const) {
      render(<FilterVerdictBadge verdict={verdict} />);
      expect(screen.getByText(label)).toBeDefined();
      cleanup();
    }
  });

  it('never relies on colour alone', () => {
    for (const verdict of ['accepted', 'rejected', 'error', 'none'] as const) {
      const { container } = render(<FilterVerdictBadge verdict={verdict} />);
      expect(container.querySelector('svg')).not.toBeNull();
      cleanup();
    }
  });
});
