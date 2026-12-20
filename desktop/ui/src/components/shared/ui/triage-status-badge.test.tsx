// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TriageStatusBadge } from './triage-status-badge';

afterEach(cleanup);

describe('TriageStatusBadge', () => {
  it('renders each state with its own label', () => {
    for (const [state, label] of [
      ['saved', 'Saved'],
      ['applied', 'Applied'],
      ['hidden', 'Hidden'],
      ['new', 'New'],
    ] as const) {
      render(<TriageStatusBadge state={state} />);
      expect(screen.getByText(label)).toBeDefined();
      expect(screen.getByText('Triage status:')).toBeDefined();
      cleanup();
    }
  });
});
