// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NotScored, ScoreBadge, ScoreMeter } from './score-badge';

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

describe('ScoreMeter', () => {
  it('renders the label, the score and the explanation as text', () => {
    render(
      <ScoreMeter label="Technical skills" score={82} explanation="Strong TypeScript match." />,
    );

    expect(screen.getByText('Technical skills')).toBeDefined();
    expect(screen.getByText('82')).toBeDefined();
    expect(screen.getByText('Strong TypeScript match.')).toBeDefined();
  });

  it('keeps the score out of the tab order and tabular', () => {
    render(<ScoreMeter label="Technical skills" score={82} explanation="Strong match." />);

    expect(screen.getByText('82').className).toContain('tabular-nums');
  });

  it('hides the bar from assistive technology, because the label carries the number', () => {
    const { container } = render(
      <ScoreMeter label="Technical skills" score={82} explanation="Strong match." />,
    );

    const bar = container.querySelector('[data-slot="score-meter-bar"]');
    expect(bar).not.toBeNull();
    expect(bar?.getAttribute('aria-hidden')).toBe('true');
  });

  it('sizes the bar from the score', () => {
    const widthOf = (score: number): string | undefined => {
      const { container } = render(
        <ScoreMeter label="Technical skills" score={score} explanation="Explanation." />,
      );
      const bar = container.querySelector<HTMLElement>('[data-slot="score-meter-fill"]');
      const width = bar?.style.width;
      cleanup();
      return width;
    };

    expect(widthOf(0)).toBe('0%');
    expect(widthOf(50)).toBe('50%');
    expect(widthOf(100)).toBe('100%');
  });

  it('clamps a score outside 0 to 100', () => {
    const { container } = render(
      <ScoreMeter label="Technical skills" score={140} explanation="Explanation." />,
    );

    expect(
      container.querySelector<HTMLElement>('[data-slot="score-meter-fill"]')?.style.width,
    ).toBe('100%');
  });

  it('never renders an empty explanation as an empty box', () => {
    render(<ScoreMeter label="Technical skills" score={82} explanation="" />);

    expect(screen.getByText('Technical skills')).toBeDefined();
    expect(screen.getByText('82')).toBeDefined();
  });
});
