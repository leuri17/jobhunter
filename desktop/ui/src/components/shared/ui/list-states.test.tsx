// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmptyState, ListErrorState, ListSkeleton } from './list-states';

afterEach(cleanup);

describe('ListSkeleton', () => {
  it('renders the requested number of row skeletons', () => {
    render(<ListSkeleton rows={3} />);
    expect(screen.getAllByTestId('list-skeleton-row')).toHaveLength(3);
  });
});

describe('EmptyState', () => {
  it('renders the title, the description and the actions', () => {
    render(
      <EmptyState
        title="No accepted jobs"
        description="Your filters rejected everything so far."
        actions={<button type="button">Review the rules</button>}
      />,
    );
    expect(screen.getByText('No accepted jobs')).toBeDefined();
    expect(screen.getByText('Your filters rejected everything so far.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Review the rules' })).toBeDefined();
  });
});

describe('ListErrorState', () => {
  it('offers a retry', () => {
    const onRetry = vi.fn();
    render(
      <ListErrorState
        title="Couldn't load your jobs"
        description="The list didn't load."
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText("Couldn't load your jobs")).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
