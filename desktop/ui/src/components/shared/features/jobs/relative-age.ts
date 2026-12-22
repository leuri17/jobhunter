const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

/**
 * Relative age of an ISO 8601 timestamp, in the largest unit that still reads
 * naturally ("3 days ago", "yesterday"). An unparseable timestamp reads
 * "unknown" rather than "NaN ago".
 */
export function formatRelativeAge(iso: string, now: number = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return 'unknown';

  const seconds = Math.max(0, Math.floor((now - then) / 1000));
  if (seconds < MINUTE) return 'just now';
  if (seconds < HOUR) return plural(Math.floor(seconds / MINUTE), 'minute');

  const hours = Math.floor(seconds / HOUR);
  if (hours < 24) return plural(hours, 'hour');

  const days = Math.floor(seconds / DAY);
  if (days === 1) return 'yesterday';
  if (days < 7) return plural(days, 'day');

  const weeks = Math.floor(days / 7);
  if (weeks < 5) return plural(weeks, 'week');

  return plural(Math.floor(days / 30), 'month');
}
