// When to buy: the runs with the lowest price and the highest availability, for all vehicles, one model (optionally
// one engine group) or one body type, marked in a year calendar. It reports collected data and gives no advice.
import { useId, useMemo } from 'react';
import { useLatestState } from '../app/latest';
import { Delta, EmptyState, ErrorState, ShowData, SimpleTable } from '../components/common';
import { MarkIcon, YearCalendar, marksText } from '../components/YearCalendar';
import { useData } from '../lib/data';
import { SEGMENT_LABEL, useUrlState } from '../lib/filters';
import { daysBetween, fmtDate, fmtIndex, fmtInt, fmtPLN } from '../lib/format';
import { BODY_ORDER, type ModelFile, type Segment, type Trends } from '../lib/types';
import { analyse, yearsOf, type Analysis, type BuySeries, type Mark, type Measure } from '../lib/whenToBuy';

type Scope = 'all' | 'model' | 'body';
const SCOPES: [Scope, string][] = [['all', 'All vehicles'], ['model', 'One model'], ['body', 'Body type']];
const MEASURES: [Measure, string][] = [['index', 'Like-for-like index'], ['median', 'Median price'], ['lowest', 'Lowest price']];
const MEASURE_NAME: Record<Measure, string> = { index: 'like-for-like index', median: 'median special price', lowest: 'lowest special price' };
const SEGMENTS: Segment[] = ['A', 'Q', 'S/RS', 'e-tron'];

const REASON = {
  price: { no_data: 'No price data in this period.', too_few: 'Too few runs: at least two with a price are needed.', unchanged: 'Price unchanged between runs.' },
  availability: { no_data: 'No offers in this period.', too_few: 'Too few runs: at least two with offers are needed.', unchanged: 'Offer count unchanged between runs.' },
};

function dateList(dates: string[]): string {
  return dates.length > 3 ? `${fmtDate(dates[0])} to ${fmtDate(dates[dates.length - 1])}, ${fmtInt(dates.length)} runs in total` : dates.map(fmtDate).join(', ');
}

const fmtMeasure = (m: Measure) => (m === 'index' ? fmtIndex : fmtPLN);

function Cards({ a }: { a: Analysis }) {
  const fmt = fmtMeasure(a.measure);
  const low = [...a.runs].reverse().find((r) => r.isLow);
  const l = a.latest;
  const card = (title: string, kind: 'low' | 'high', m: Mark, reason: string, body: () => JSX.Element) => (
    <div className="card kpi">
      <h2 className="label"><MarkIcon kind={kind} /> {title}</h2>
      {m.status === 'ok' ? body() : <p>{reason}</p>}
    </div>
  );
  return (
    <section className="grid-3" aria-label="Summary">
      {card('Lowest price', 'low', a.price, a.price.status === 'ok' ? '' : REASON.price[a.price.status], () => (
        <>
          <p className="value">{a.measure === 'index' ? 'Index ' : ''}{fmt(a.price.value)}</p>
          <p>{dateList(a.price.dates)}</p>
          <p className="sub">By {MEASURE_NAME[a.measure]}. On {fmtDate(low?.date)}: median {fmtPLN(low?.median)}, lowest {fmtPLN(low?.lowest)}.</p>
        </>
      ))}
      {card('Highest availability', 'high', a.availability, a.availability.status === 'ok' ? '' : REASON.availability[a.availability.status], () => (
        <>
          <p className="value">{fmtInt(a.availability.value)} offers</p>
          <p>{dateList(a.availability.dates)}</p>
        </>
      ))}
      <div className="card kpi">
        <h2 className="label">Latest run compared</h2>
        {!l || a.runs.length < 2 ? <p>Too few runs to compare.</p> : (
          <>
            <p>{fmtDate(l.run.date)}: {fmtInt(l.run.offers)} offers</p>
            <p className="small">
              Offers against the highest: {l.offersDiff == null ? 'not available' : <Delta value={l.offersDiff} format={fmtInt} />}
            </p>
            <p className="small">
              Price ({MEASURE_NAME[a.measure]}) against the lowest: {l.priceDiff == null ? 'no price in this run' : <Delta value={l.priceDiff} format={fmt} upIsGood={false} />}
            </p>
          </>
        )}
      </div>
    </section>
  );
}

function sameRun(a: Analysis): string | null {
  if (a.price.status !== 'ok' || a.availability.status !== 'ok') return null;
  const both = a.runs.filter((r) => r.isLow && r.isHigh).map((r) => r.date);
  return both.length ? `The lowest price and the highest availability fell on the same run: ${dateList(both)}.` : 'The lowest price and the highest availability did not fall on the same run.';
}

export function WhenToBuy() {
  const latest = useLatestState();
  const trends = useData<Trends>('dashboard/trends.json');
  const { sp, set } = useUrlState();
  const id = useId();

  // Values from the URL are checked against the loaded data and ignored when invalid; the URL is never rewritten.
  const bodies = BODY_ORDER.filter((b) => trends.data?.bodies?.[b]);
  const requested = sp.get('scope');
  const scope: Scope = requested === 'model' ? 'model' : requested === 'body' && (!trends.data || bodies.length) ? 'body' : 'all';
  const models = latest.data?.models ?? [];
  const model = scope === 'model' ? models.find((m) => m.slug === sp.get('model')) : undefined;
  const file = useData<ModelFile>(model ? `models/${model.slug}.json` : null);
  const fileData = model && file.data?.model.slug === model.slug ? file.data : null; // never the previous model's file
  const engines = fileData ? Object.keys(fileData.engines) : [];
  const engine = engines.find((g) => g === sp.get('engine'));
  const body = scope === 'body' ? bodies.find((b) => b === sp.get('body')) : undefined;
  const price = sp.get('price');
  const measure: Measure = price === 'median' || price === 'lowest' ? price : 'index';

  const [dates, series] = useMemo((): [string[], BuySeries | undefined] => {
    const t = trends.data;
    if (scope === 'all' && t) return [t.dates, t.totals];
    if (body && t) return [t.dates, t.bodies?.[body]];
    if (fileData) return [fileData.dates, engine ? fileData.engines[engine] : fileData.timeline];
    return [[], undefined];
  }, [scope, body, engine, fileData, trends.data]);

  const years = yearsOf(dates);
  const year = years.find((y) => String(y) === sp.get('year')) ?? null;
  const a = useMemo(() => (series ? analyse(dates, series, measure, year) : null), [dates, series, measure, year]);

  const error = latest.error ?? trends.error ?? (model ? file.error : null);
  const ask = latest.data && trends.data && ((scope === 'model' && !model) || (scope === 'body' && !body));
  const loading = !error && !ask && !a;
  const shortHistory = dates.length > 0 && daysBetween(dates[0], dates[dates.length - 1]) < 365;

  return (
    <div className="page">
      <div className="page-head">
        <h1>When to buy</h1>
        <p className="ink2">The collection runs with the lowest price and the highest availability, from the data collected so far.</p>
        <div className="filters">
          <div className="seg" role="group" aria-label="Show">
            {SCOPES.filter(([v]) => v !== 'body' || bodies.length > 0).map(([v, label]) => (
              <button key={v} type="button" aria-pressed={scope === v} onClick={() => set({ scope: v === 'all' ? null : v })}>{label}</button>
            ))}
          </div>
          {scope === 'model' && (
            <span className="field"><label htmlFor={`${id}-model`}>Model</label>
              <select id={`${id}-model`} className="filter-select" value={model?.slug ?? ''} onChange={(e) => set({ model: e.target.value, engine: null })}>
                <option value="">Pick a model</option>
                {SEGMENTS.map((s) => (
                  <optgroup key={s} label={SEGMENT_LABEL[s]}>
                    {models.filter((m) => m.segment === s).map((m) => <option key={m.slug} value={m.slug}>{m.name.replace(/^Audi /, '')}{m.status === 'retired' ? ' (retired)' : ''}</option>)}
                  </optgroup>
                ))}
              </select>
            </span>
          )}
          {scope === 'model' && fileData && (
            <span className="field"><label htmlFor={`${id}-engine`}>Engine group</label>
              <select id={`${id}-engine`} className="filter-select" value={engine ?? ''} onChange={(e) => set({ engine: e.target.value })}>
                <option value="">All engines</option>
                {engines.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </span>
          )}
          {scope === 'body' && (
            <span className="field"><label htmlFor={`${id}-body`}>Body type</label>
              <select id={`${id}-body`} className="filter-select" value={body ?? ''} onChange={(e) => set({ body: e.target.value })}>
                <option value="">Pick a body type</option>
                {bodies.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </span>
          )}
          <div className="seg" role="group" aria-label="Price measure">
            {MEASURES.map(([v, label]) => (
              <button key={v} type="button" aria-pressed={measure === v} onClick={() => set({ price: v === 'index' ? null : v })}>{label}</button>
            ))}
          </div>
          <span className="field"><label htmlFor={`${id}-year`}>Period</label>
            <select id={`${id}-year`} className="filter-select" value={year ?? ''} onChange={(e) => set({ year: e.target.value })}>
              <option value="">Last 12 months</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </span>
        </div>
        <p className="small ink2">The like-for-like index compares the same configurations from run to run (first run = 100), so a shift in stock mix does not look like a price cut.</p>
      </div>

      {error && <ErrorState error={error} />}
      {loading && <p className="muted" aria-busy="true">Loading…</p>}
      {ask && <EmptyState>{scope === 'model' ? 'Pick a model to see its calendar.' : 'Pick a body type to see its calendar.'}</EmptyState>}
      {a && !a.hasData && <EmptyState>No data for this choice in this period.</EmptyState>}
      {a && a.hasData && (
        <>
          <div className="page-head">
            {a.indexMissing && <p role="status">The like-for-like index is not available for this choice. The median special price is used instead.</p>}
            <p className="small">
              Based on {fmtInt(a.runs.length)} {a.runs.length === 1 ? 'run' : 'runs'} from {fmtDate(a.runs[0].date)} to {fmtDate(a.runs[a.runs.length - 1].date)}.
              {shortHistory && ' The collected history is shorter than a year, so this shows the best runs so far, not a yearly pattern.'}
            </p>
          </div>
          <Cards a={a} />
          {sameRun(a) && <p>{sameRun(a)}</p>}
          <section className="section" aria-labelledby="calendar-title">
            <h2 id="calendar-title">Year calendar</h2>
            <YearCalendar months={a.months} runs={a.runs} resetKey={[scope, model?.slug, engine, body, year].join('|')} />
            <ShowData><SimpleTable headers={['Date', 'Offers', 'Median', 'Lowest', 'Index', 'Marks']} numeric={[1, 2, 3, 4]}
              rows={a.runs.map((r) => [fmtDate(r.date), fmtInt(r.offers), fmtPLN(r.median), fmtPLN(r.lowest), fmtIndex(r.index), marksText(r) || '–'])} /></ShowData>
          </section>
        </>
      )}
    </div>
  );
}
