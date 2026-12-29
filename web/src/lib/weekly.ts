// Time charts have a category axis with equal width per run, so they show about one point per week although runs
// are every other day. Always thin on the full dates and filter by period afterwards, so points do not move.
import { periodSlice, type Period } from './filters';
import { daysBetween } from './format';

/** A stable empty list, so that memos keyed on array identity hold while a file is loading. */
export const EMPTY: never[] = [];

/** Ascending indices into `dates`: the first date, then each date at least `minGapDays` after the last one kept,
 * and always the newest date. */
export function weeklyIndices(dates: string[], minGapDays = 6): number[] {
  const keep: number[] = [];
  dates.forEach((d, i) => {
    if (!keep.length || daysBetween(dates[keep[keep.length - 1]], d) >= minGapDays) keep.push(i);
  });
  if (dates.length && keep[keep.length - 1] !== dates.length - 1) keep.push(dates.length - 1);
  return keep;
}

/** Weekly indices of the whole history that fall inside the period filter. */
export function weeklyInPeriod(dates: string[], period: Period): number[] {
  const [i0] = periodSlice(dates, period);
  return weeklyIndices(dates).filter((i) => i >= i0);
}

/** Weekly indices counted over only those dates that have a published value. */
export function weeklyPublished(dates: string[], values: (number | null)[]): number[] {
  const published = dates.map((_, i) => i).filter((i) => values[i] != null);
  return weeklyIndices(published.map((i) => dates[i])).map((k) => published[k]);
}

/** The values at the given indices; a missing or empty series stays empty. */
export function pick<T>(values: T[] | undefined, indices: number[]): T[] {
  return values && values.length ? indices.map((i) => values[i]) : [];
}
