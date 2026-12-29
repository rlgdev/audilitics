// "When to buy": which collection runs had the lowest price and the highest availability inside a window. Pure
// functions over aggregate series; every array is aligned with the `dates` of the file it came from.
import type { Series } from './types';

export type Measure = 'index' | 'median' | 'lowest';
export type MarkStatus = 'ok' | 'no_data' | 'too_few' | 'unchanged';

/** The part of a series this module reads; model, body and engine series all satisfy it. */
export interface BuySeries { offers: (number | null)[]; special_min: Series; special_median: Series; lfl_index?: Series }

export interface RunDay {
  date: string; offers: number | null; median: number | null; lowest: number | null; index: number | null;
  isLow: boolean; isHigh: boolean;
}

export interface Mark { status: MarkStatus; dates: string[]; value: number | null }

export interface Analysis {
  months: string[]; // the twelve months of the window, 'YYYY-MM'
  runs: RunDay[]; // the runs inside the window
  measure: Measure; // the measure used
  indexMissing: boolean; // the index was asked for and is not there, so the median is used
  price: Mark;
  availability: Mark;
  latest: { run: RunDay; priceDiff: number | null; offersDiff: number | null } | null;
  hasData: boolean;
}

/** The twelve months of a calendar year, or the twelve ending with the month of `lastDate`. */
export function windowMonths(lastDate: string, year: number | null): string[] {
  const y = year ?? Number(lastDate.slice(0, 4));
  const last = year == null ? Number(lastDate.slice(5, 7)) - 1 : 11;
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, last - 11 + i, 1)).toISOString().slice(0, 7));
}

export function yearsOf(dates: string[]): number[] {
  return [...new Set(dates.map((d) => Number(d.slice(0, 4))))].sort((a, b) => a - b);
}

const known = (v: number | null): v is number => v != null;

function mark(runs: RunDay[], get: (r: RunDay) => number | null, pick: (...v: number[]) => number): Mark {
  const usable = runs.map(get).filter(known);
  if (!usable.length) return { status: 'no_data', dates: [], value: null };
  const value = pick(...usable);
  if (usable.length < 2) return { status: 'too_few', dates: [], value };
  if (usable.every((v) => v === value)) return { status: 'unchanged', dates: [], value };
  return { status: 'ok', dates: runs.filter((r) => get(r) === value).map((r) => r.date), value };
}

export function analyse(dates: string[], series: BuySeries, requested: Measure, year: number | null): Analysis {
  const indexMissing = requested === 'index' && !series.lfl_index?.some((v) => v != null);
  const measure: Measure = indexMissing ? 'median' : requested;
  const months = dates.length ? windowMonths(dates[dates.length - 1], year) : [];
  const inWindow = new Set(months);
  const runs: RunDay[] = dates.flatMap((date, i) => (inWindow.has(date.slice(0, 7)) ? [{
    date, offers: series.offers[i] ?? null, median: series.special_median[i] ?? null, lowest: series.special_min[i] ?? null,
    index: series.lfl_index?.[i] ?? null, isLow: false, isHigh: false,
  }] : []));

  const priceOf = (r: RunDay) => (measure === 'index' ? r.index : measure === 'median' ? r.median : r.lowest);
  const offersOf = (r: RunDay) => (r.offers ? r.offers : null); // a run with no offers is never "most available"
  const price = mark(runs, priceOf, Math.min);
  const availability = mark(runs, offersOf, Math.max);
  const low = new Set(price.dates);
  const high = new Set(availability.dates);
  for (const r of runs) {
    r.isLow = low.has(r.date);
    r.isHigh = high.has(r.date);
  }

  const last = runs[runs.length - 1];
  const value = last ? priceOf(last) : null;
  const latest = last ? {
    run: last,
    priceDiff: value != null && price.value != null ? Math.round((value - price.value) * 100) / 100 : null,
    offersDiff: last.offers != null && availability.value != null ? last.offers - availability.value : null,
  } : null;

  return { months, runs, measure, indexMissing, price, availability, latest, hasData: runs.some((r) => !!r.offers || priceOf(r) != null) };
}
