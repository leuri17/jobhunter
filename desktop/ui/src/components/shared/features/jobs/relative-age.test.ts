import { describe, expect, it } from 'vitest';
import { formatRelativeAge } from './relative-age';

const NOW = Date.parse('2026-12-22T12:00:00.000Z');

describe('formatRelativeAge', () => {
  it('reports the age in the largest sensible unit', () => {
    expect(formatRelativeAge('2026-12-22T11:59:30.000Z', NOW)).toBe('just now');
    expect(formatRelativeAge('2026-12-22T11:30:00.000Z', NOW)).toBe('30 minutes ago');
    expect(formatRelativeAge('2026-12-22T11:00:00.000Z', NOW)).toBe('1 hour ago');
    expect(formatRelativeAge('2026-12-22T08:00:00.000Z', NOW)).toBe('4 hours ago');
    expect(formatRelativeAge('2026-12-21T12:00:00.000Z', NOW)).toBe('yesterday');
    expect(formatRelativeAge('2026-12-19T12:00:00.000Z', NOW)).toBe('3 days ago');
    expect(formatRelativeAge('2026-12-08T12:00:00.000Z', NOW)).toBe('2 weeks ago');
    expect(formatRelativeAge('2026-10-22T12:00:00.000Z', NOW)).toBe('2 months ago');
  });

  it('never reports a negative age', () => {
    expect(formatRelativeAge('2026-12-23T12:00:00.000Z', NOW)).toBe('just now');
  });

  it('says "unknown" for an unparseable timestamp', () => {
    expect(formatRelativeAge('not-a-date', NOW)).toBe('unknown');
  });
});
