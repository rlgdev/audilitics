import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { analyse, windowMonths } from '../lib/whenToBuy';
import { YearCalendar } from './YearCalendar';

const { runs } = analyse(['2026-09-07', '2026-10-05'], { offers: [5, 9], special_median: [200, 100], special_min: [150, 90] }, 'median', null);
const months = windowMonths('2026-10-05', null);

describe('YearCalendar', () => {
  it('labels run days with figures and marks, and shows the selected one', () => {
    const { container, rerender } = render(<YearCalendar months={months} runs={runs} resetKey="a" />);
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(12);
    expect(screen.getAllByText('No data')).toHaveLength(10);
    const day = screen.getByRole('button', { name: /5 paź 2026: 9 offers.*lowest price, highest availability/ });
    expect(day.querySelectorAll('svg')).toHaveLength(2);
    expect(container.querySelector('[aria-live]')).toHaveTextContent('Select a run day');
    fireEvent.click(day);
    expect(day).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('[aria-live]')).toHaveTextContent('9 offers');
    rerender(<YearCalendar months={months} runs={runs} resetKey="b" />);
    expect(container.querySelector('[aria-live]')).toHaveTextContent('Select a run day');
  });
});
