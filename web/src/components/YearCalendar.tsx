// Year calendar of "When to buy": twelve month blocks, weeks from Monday. A day with a collection run is a button;
// lowest price (triangle) and highest availability (circle) differ in shape, not only colour.
import { useEffect, useState } from 'react';
import { fmtDate, fmtIndex, fmtInt, fmtMonth, fmtPLN, fmtWeekday } from '../lib/format';
import type { RunDay } from '../lib/whenToBuy';

export function MarkIcon({ kind }: { kind: 'low' | 'high' }) {
  return (
    <svg className={`mark mark-${kind}`} width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      {kind === 'low' ? <path d="M5 9 L9.5 1.5 L0.5 1.5 Z" fill="currentColor" /> : <circle cx="5" cy="5" r="3.5" fill="none" stroke="currentColor" strokeWidth="2" />}
    </svg>
  );
}

export function marksText(r: RunDay): string {
  return [r.isLow && 'lowest price', r.isHigh && 'highest availability'].filter(Boolean).join(', ');
}

function figures(r: RunDay): string {
  const marks = marksText(r);
  return `${fmtDate(r.date)}: ${fmtInt(r.offers)} offers, median ${fmtPLN(r.median)}, lowest ${fmtPLN(r.lowest)}, index ${fmtIndex(r.index)}${marks ? `. Marked: ${marks}` : ''}`;
}

const WEEK = [0, 1, 2, 3, 4, 5, 6];

/** `resetKey` changes with the choice and the window; the selected day is then cleared. */
export function YearCalendar({ months, runs, resetKey }: { months: string[]; runs: RunDay[]; resetKey: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => setSelected(null), [resetKey]);
  const byDate = new Map(runs.map((r) => [r.date, r]));
  const current = selected ? byDate.get(selected) : undefined;

  return (
    <div className="section">
      <ul className="legend cal-legend" aria-label="Legend">
        <li><span className="cal-key" aria-hidden="true" />Collection run</li>
        <li><MarkIcon kind="low" />Lowest price</li>
        <li><MarkIcon kind="high" />Highest availability</li>
      </ul>
      <p className="card small cal-detail" aria-live="polite">{current ? figures(current) : 'Select a run day to see its figures.'}</p>
      <div className="year-cal">
        {months.map((month) => {
          const [y, m] = month.split('-').map(Number);
          const blank = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
          const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
          const empty = !runs.some((r) => r.date.startsWith(month));
          return (
            <div key={month} className={`card cal-month${empty ? ' empty-month' : ''}`}>
              <h3>{fmtMonth(month)}</h3>
              <p className="xs ink2 cal-note">{empty ? 'No data' : ''}</p>
              <div className="cal-grid">
                {WEEK.map((i) => <span key={`w${i}`} className="cal-weekday" aria-hidden="true">{fmtWeekday(i)}</span>)}
                {Array.from({ length: blank }, (_, i) => <span key={`b${i}`} />)}
                {Array.from({ length }, (_, i) => {
                  const date = `${month}-${String(i + 1).padStart(2, '0')}`;
                  const run = byDate.get(date);
                  if (!run) return <span key={date} className="cal-day" aria-hidden="true">{i + 1}</span>;
                  return (
                    <button key={date} type="button" className={`cal-day run${run.isLow || run.isHigh ? ' marked' : ''}`} data-date={date} aria-label={figures(run)} aria-pressed={selected === date} onClick={() => setSelected(date)}>
                      <span>{i + 1}</span>
                      <span className="cal-marks">
                        {run.isLow && <MarkIcon kind="low" />}
                        {run.isHigh && <MarkIcon kind="high" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
