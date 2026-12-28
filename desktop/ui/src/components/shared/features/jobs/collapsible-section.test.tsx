// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CollapsibleSection } from './collapsible-section';

afterEach(cleanup);

describe('CollapsibleSection', () => {
  it('starts collapsed', () => {
    render(
      <CollapsibleSection title="History">
        <p>Previous filter results</p>
      </CollapsibleSection>,
    );

    expect(screen.getByRole('button', { name: 'History' }).getAttribute('aria-expanded')).toBe(
      'false',
    );
  });

  it('reveals its content when the trigger is clicked', () => {
    render(
      <CollapsibleSection title="History">
        <p>Previous filter results</p>
      </CollapsibleSection>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'History' }));

    expect(screen.getByRole('button', { name: 'History' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(screen.getByText('Previous filter results')).toBeDefined();
  });

  it('closes again on a second click', () => {
    render(
      <CollapsibleSection title="History">
        <p>Previous filter results</p>
      </CollapsibleSection>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    fireEvent.click(screen.getByRole('button', { name: 'History' }));

    expect(screen.getByRole('button', { name: 'History' }).getAttribute('aria-expanded')).toBe(
      'false',
    );
  });

  it('drops the chevron motion when the reader asked for less of it', () => {
    const { container } = render(
      <CollapsibleSection title="History">
        <p>Previous filter results</p>
      </CollapsibleSection>,
    );

    expect(container.querySelector('svg')?.getAttribute('class')).toContain(
      'motion-reduce:transition-none',
    );
  });
});
