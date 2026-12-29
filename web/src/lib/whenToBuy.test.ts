import { describe, expect, it } from 'vitest';
import { analyse, windowMonths, yearsOf, type BuySeries } from './whenToBuy';

const series = (offers: (number | null)[], median: (number | null)[], lfl?: (number | null)[]): BuySeries => ({
  offers, special_median: median, special_min: median.map((v) => (v == null ? null : v - 10)), lfl_index: lfl,
});
const D = ['2026-01-05', '2026-02-02', '2026-03-02', '2026-04-06'];

describe('when to buy', () => {
  it('marks every tied run and ignores nulls and empty runs', () => {
    const a = analyse(D, series([0, 8, 5, 8], [null, 100, 90, 90]), 'median', null);
    expect(a.price).toEqual({ status: 'ok', dates: ['2026-03-02', '2026-04-06'], value: 90 });
    expect(a.availability).toEqual({ status: 'ok', dates: ['2026-02-02', '2026-04-06'], value: 8 });
    expect(a.runs.filter((r) => r.isLow && r.isHigh).map((r) => r.date)).toEqual(['2026-04-06']);
    expect(a.latest).toMatchObject({ priceDiff: 0, offersDiff: 0 });
  });

  it('uses the chosen measure', () => {
    const s = series([1, 2, 3, 4], [100, 90, 95, 99], [100, 101, 98, 99]);
    expect(analyse(D, s, 'index', null).price.dates).toEqual(['2026-03-02']);
    expect(analyse(D, s, 'median', null).price.dates).toEqual(['2026-02-02']);
    expect(analyse(D, s, 'lowest', null).price).toMatchObject({ value: 80 });
    expect(analyse(D, s, 'index', null).latest).toMatchObject({ priceDiff: 1, offersDiff: 0 });
  });

  it('marks none when all values are equal', () => {
    const a = analyse(D, series([3, 3, 3, 3], [100, 100, 100, 100]), 'median', null);
    expect([a.price.status, a.availability.status]).toEqual(['unchanged', 'unchanged']);
    expect(a.runs.some((r) => r.isLow || r.isHigh)).toBe(false);
  });

  it('marks none with a single run, and says when there is no data', () => {
    const one = analyse(['2026-01-05'], series([3], [100]), 'median', null);
    expect([one.price.status, one.availability.status]).toEqual(['too_few', 'too_few']);
    const none = analyse(D, series([0, 0, 0, 0], [null, null, null, null]), 'median', null);
    expect([none.price.status, none.availability.status, none.hasData]).toEqual(['no_data', 'no_data', false]);
    expect(analyse([], series([], []), 'median', null)).toMatchObject({ months: [], latest: null, hasData: false });
  });

  it('takes the 12 calendar months ending with the latest run, across a year boundary', () => {
    const dates = ['2025-02-27', '2025-03-01', '2025-12-29', '2026-02-02'];
    const a = analyse(dates, series([9, 1, 2, 3], [50, 100, 110, 120]), 'median', null);
    expect(a.months[0]).toBe('2025-03');
    expect(a.months[11]).toBe('2026-02');
    expect(a.runs.map((r) => r.date)).toEqual(dates.slice(1));
    expect(a.price.dates).toEqual(['2025-03-01']);
  });

  it('takes a calendar year', () => {
    const dates = ['2025-11-03', '2025-12-01', '2026-01-05'];
    const a = analyse(dates, series([5, 4, 9], [100, 90, 10]), 'median', 2025);
    expect(a.runs).toHaveLength(2);
    expect(a.price.dates).toEqual(['2025-12-01']);
    expect(a.availability.dates).toEqual(['2025-11-03']);
    expect(windowMonths('2026-01-05', 2025)[0]).toBe('2025-01');
    expect(yearsOf(dates)).toEqual([2025, 2026]);
  });

  it('falls back to the median when the index is missing', () => {
    for (const lfl of [undefined, [null, null, null, null]]) {
      const a = analyse(D, series([1, 2, 3, 4], [100, 90, 95, 99], lfl), 'index', null);
      expect(a).toMatchObject({ indexMissing: true, measure: 'median' });
      expect(a.price.dates).toEqual(['2026-02-02']);
    }
  });
});
