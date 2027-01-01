import { describe, expect, it } from 'vitest';
import { addDay, daysPlayedIn, localDay } from '../src/core/kid/days';

describe('kid days played', () => {
  it('uses the local date', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });

  it('adds a day once and keeps the last 60', () => {
    expect(addDay(['2026-01-01'], '2026-01-01')).toEqual(['2026-01-01']);
    expect(addDay(['2026-01-02'], '2026-01-01')).toEqual(['2026-01-01', '2026-01-02']);
    const many = Array.from({ length: 60 }, (_, i) => localDay(new Date(2026, 0, 1 + i)));
    const after = addDay(many, '2026-12-31');
    expect(after).toHaveLength(60);
    expect(after[0]).toBe('2026-01-02');
    expect(after.at(-1)).toBe('2026-12-31');
  });

  it('counts days in a window ending today, across a month end', () => {
    const today = new Date(2026, 2, 2); // 2 March
    const days = ['2026-02-23', '2026-02-24', '2026-02-28', '2026-03-01', '2026-03-02', '2026-03-03'];
    expect(daysPlayedIn(days, 7, today)).toBe(4); // 24 Feb to 2 Mar
    expect(daysPlayedIn(days, 28, today)).toBe(5);
    expect(daysPlayedIn([], 7, today)).toBe(0);
  });
});
