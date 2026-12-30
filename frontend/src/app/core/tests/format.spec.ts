import { formatDateTime, formatNumber, timeAgo } from '../format';

describe('format helpers', () => {
  it('timeAgo returns "just now" for very recent timestamps', () => {
    expect(timeAgo(new Date().toISOString())).toBe('just now');
  });

  it('timeAgo formats minutes, hours and days', () => {
    expect(timeAgo(new Date(Date.now() - 5 * 60_000).toISOString())).toBe('5m ago');
    expect(timeAgo(new Date(Date.now() - 3 * 3600_000).toISOString())).toBe('3h ago');
    expect(timeAgo(new Date(Date.now() - 2 * 86400_000).toISOString())).toBe('2d ago');
  });

  it('timeAgo returns an em dash for null/undefined', () => {
    expect(timeAgo(null)).toBe('—');
    expect(timeAgo(undefined)).toBe('—');
  });

  it('formatDateTime returns an em dash for null and a string otherwise', () => {
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('2026-01-01T00:00:00.000Z')).not.toBe('—');
  });

  it('formatNumber applies maxDecimals', () => {
    expect(formatNumber(12.3456, 2)).toBe('12.35');
    expect(formatNumber(3, 1)).toBe('3');
  });
});