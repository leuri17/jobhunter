// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NotScored, ScoreBadge } from './score-badge';

afterEach(cleanup);

describe('ScoreBadge', () => {
  it('renders the display score', () => {
    render(<ScoreBadge value={82} display="82.0" />);
    expect(screen.getByText('82.0')).toBeDefined();
  });

  it('tones a strong score differently from a weak one, and never as an error', () => {
    const strong = render(<ScoreBadge value={82} display="82.0" />).container.firstElementChild
      ?.className;
    cleanup();
    const middle = render(<ScoreBadge value={60} display="60.0" />).container.firstElementChild
      ?.className;
    cleanup();
    const weak = render(<ScoreBadge value={30} display="30.0" />).container.firstElementChild
      ?.className;

    expect(strong).toBeDefined();
    expect(new Set([strong, middle, weak]).size).toBe(3);
    for (const className of [strong, middle, weak]) {
      expect(className).not.toContain('bg-destructive');
      expect(className).not.toContain('text-destructive');
    }
  });
});

describe('NotScored', () => {
  it('renders the muted label', () => {
    render(<NotScored />);
    expect(screen.getByText('Not scored')).toBeDefined();
  });
});
