import { describe, expect, it } from 'vitest';
import { pick, weeklyIndices, weeklyInPeriod, weeklyPublished } from './weekly';

const day = (n: number) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);
const every2 = (count: number) => Array.from({ length: count }, (_, i) => day(2 * i));

describe('weekly points', () => {
  it('keeps every run of the weekly history', () => {
    const real = ['2026-10-13', '2026-10-22', '2026-10-29', '2026-11-16', '2026-11-22', '2026-12-07', '2026-12-21', '2026-12-29'];
    expect(weeklyIndices(real)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
  it('thins runs every other day and always keeps the newest', () => {
    expect(weeklyIndices(every2(11))).toEqual([0, 3, 6, 9, 10]);
    expect(weeklyIndices(every2(10))).toEqual([0, 3, 6, 9]);
  });
  it('does not move kept points when runs are appended', () => {
    const all = every2(30);
    for (let n = 1; n < all.length; n++) {
      const settled = weeklyIndices(all.slice(0, n)).slice(0, -1);
      expect(weeklyIndices(all).slice(0, settled.length)).toEqual(settled);
    }
  });
  it('handles empty and single input', () => {
    expect(weeklyIndices([])).toEqual([]);
    expect(weeklyIndices(['2026-10-13'])).toEqual([0]);
  });
  it('filters by period after thinning', () => {
    const dates = every2(100);
    const inPeriod = weeklyInPeriod(dates, '3m');
    expect(inPeriod[0]).toBeGreaterThan(0);
    expect(weeklyInPeriod(dates, 'all').slice(-inPeriod.length)).toEqual(inPeriod);
  });
  it('thins the published runs only', () => {
    const values = [null, 2, 3, 4, 5, null, null];
    expect(weeklyPublished(every2(7), values)).toEqual([1, 4]);
  });
  it('picks values, leaving a missing series empty', () => {
    expect(pick([1, 2, 3], [0, 2])).toEqual([1, 3]);
    expect(pick(undefined, [0])).toEqual([]);
    expect(pick([], [0])).toEqual([]);
  });
});
