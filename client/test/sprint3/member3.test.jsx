// Sprint 3 Feature 1 - Next available dates (Member 3). Run from client/:
//   npx vitest run --environment jsdom test/sprint3/member3.test.jsx
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AvailabilityCalendar from '../../src/components/sprint2/m7/AvailabilityCalendar';
import NextDates, { findNextOpenings } from '../../src/components/sprint2/m7/NextDates';
import { getAvailability } from '../../src/api/catalog.api';
import { addDays, daysBetween } from '../../src/components/sprint2/m7/dateUtils';

vi.mock('../../src/api/catalog.api', () => ({ getAvailability: vi.fn() }));

beforeEach(() => { vi.setSystemTime(new Date('2030-12-01T12:00:00Z')); });
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.useRealTimers(); });

const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

describe('findNextOpenings (pure)', () => {
  const today = '2030-12-01';

  it('a hold ending on 19 Dec permits pickup on the 19th', () => {
    const blocks = [{ start: '2030-12-17', end: '2030-12-19', type: 'held' }];
    expect(findNextOpenings(blocks, '2030-12-17', '2030-12-19', { today })[0]).toEqual({ start: '2030-12-19', end: '2030-12-21' });
  });

  it('a hold starting on the 20th blocks a 19-21 trip', () => {
    const blocks = [
      { start: '2030-12-17', end: '2030-12-19', type: 'booked' },
      { start: '2030-12-20', end: '2030-12-22', type: 'held' },
    ];
    const found = findNextOpenings(blocks, '2030-12-17', '2030-12-19', { today });
    expect(found.map((r) => r.start)).not.toContain('2030-12-19');
    expect(found[0]).toEqual({ start: '2030-12-22', end: '2030-12-24' });
  });

  it('keeps the trip length, returns at most three, in date order', () => {
    const found = findNextOpenings([{ start: '2030-12-17', end: '2030-12-18', type: 'booked' }], '2030-12-17', '2030-12-20', { today });
    expect(found).toEqual([
      { start: '2030-12-18', end: '2030-12-21' },
      { start: '2030-12-19', end: '2030-12-22' },
      { start: '2030-12-20', end: '2030-12-23' },
    ]);
  });

  it('only searches until 14 days after the original return', () => {
    // Booked solidly for the whole window: nothing to suggest.
    const blocks = [{ start: '2030-12-01', end: '2031-01-31', type: 'booked' }];
    expect(findNextOpenings(blocks, '2030-12-10', '2030-12-12', { today })).toEqual([]);
    // Free only from the 30th: a 2-day trip would end on Jan 1, past the window end of Dec 26.
    const late = [{ start: '2030-12-10', end: '2030-12-30', type: 'booked' }];
    expect(findNextOpenings(late, '2030-12-10', '2030-12-12', { today })).toEqual([]);
  });

  it('never suggests a pickup in the past, and rejects empty ranges', () => {
    const found = findNextOpenings([], '2030-11-28', '2030-11-30', { today: '2030-12-01' });
    expect(found[0].start >= '2030-12-01').toBe(true);
    expect(findNextOpenings([], '2030-12-10', '2030-12-10', { today })).toEqual([]);
  });
});

describe('NextDates', () => {
  it('requests one window from the chosen start to 14 days after the return, and offers clickable ranges', async () => {
    getAvailability.mockResolvedValue({ booked: [{ start: '2030-12-17', end: '2030-12-19', type: 'booked' }] });
    const onChoose = vi.fn();
    render(<NextDates itemId="drill" start="2030-12-17" end="2030-12-19" onChoose={onChoose} />);
    expect(getAvailability).toHaveBeenCalledWith('drill', { from: '2030-12-17', to: '2031-01-02' });
    const buttons = await screen.findAllByRole('button', { name: /^Use / });
    expect(buttons).toHaveLength(3);
    expect(screen.getByText('Next openings for the same 2 days')).toBeTruthy();
    fireEvent.click(buttons[0]);
    expect(onChoose).toHaveBeenCalledWith({ start: '2030-12-19', end: '2030-12-21' });
  });

  it('skips suggestions when the trip is longer than the item allows, without a request', () => {
    render(<NextDates itemId="drill" start="2030-12-10" end="2030-12-15" maxBorrowDays={3} onChoose={vi.fn()} />);
    expect(screen.getByText(/at most 3 days/)).toBeTruthy();
    expect(getAvailability).not.toHaveBeenCalled();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('says when nothing fits, and when the check fails', async () => {
    getAvailability.mockResolvedValueOnce({ booked: [{ start: '2030-12-01', end: '2031-02-01', type: 'booked' }] });
    const { unmount } = render(<NextDates itemId="drill" start="2030-12-10" end="2030-12-12" onChoose={vi.fn()} />);
    expect(await screen.findByText(/No free 2 days in the 14 days after your return date/)).toBeTruthy();
    unmount();
    getAvailability.mockRejectedValueOnce(new Error('offline'));
    render(<NextDates itemId="drill" start="2030-12-10" end="2030-12-12" onChoose={vi.fn()} />);
    expect(await screen.findByText(/could not be checked/)).toBeTruthy();
  });

  it('ignores a stale response after the tool changes', async () => {
    const first = deferred();
    const second = deferred();
    getAvailability.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { rerender } = render(<NextDates itemId="drill" start="2030-12-10" end="2030-12-12" onChoose={vi.fn()} />);
    rerender(<NextDates itemId="sander" start="2030-12-10" end="2030-12-12" onChoose={vi.fn()} />);
    await act(async () => { first.resolve({ booked: [] }); });
    expect(screen.queryAllByRole('button')).toHaveLength(0); // drill's answer must not appear for the sander
    await act(async () => { second.resolve({ booked: [{ start: '2030-12-10', end: '2030-12-11', type: 'booked' }] }); });
    const buttons = await screen.findAllByRole('button', { name: /^Use / });
    expect(buttons[0].getAttribute('aria-label')).toContain('11 Dec 2030');
  });
});

describe('AvailabilityCalendar with next dates', () => {
  const clash = { booked: [{ start: '2030-12-17', end: '2030-12-19', type: 'booked' }] };

  it('shows suggestions only for a clashing range, keeps the original until one is chosen, then rechecks', async () => {
    getAvailability.mockResolvedValue(clash);
    const onChange = vi.fn();
    const onAvailabilityChange = vi.fn();
    render(<AvailabilityCalendar itemId="drill" value={{ start: '2030-12-17', end: '2030-12-19' }}
      onChange={onChange} onAvailabilityChange={onAvailabilityChange} />);
    await waitFor(() => expect(onAvailabilityChange).toHaveBeenLastCalledWith(false));
    const [firstChoice] = await screen.findAllByRole('button', { name: /^Use / });
    expect(onChange).not.toHaveBeenCalled(); // original selection left intact
    const callsBefore = getAvailability.mock.calls.length;
    fireEvent.click(firstChoice);
    expect(onChange).toHaveBeenCalledWith({ start: '2030-12-19', end: '2030-12-21' });
    // Availability is fetched again before Reserve can show for the new dates.
    await waitFor(() => expect(getAvailability.mock.calls.length).toBeGreaterThan(callsBefore));
  });

  it('shows no suggestions for a free range', async () => {
    getAvailability.mockResolvedValue({ booked: [] });
    const onAvailabilityChange = vi.fn();
    render(<AvailabilityCalendar itemId="drill" value={{ start: '2030-12-17', end: '2030-12-19' }}
      onChange={vi.fn()} onAvailabilityChange={onAvailabilityChange} />);
    await waitFor(() => expect(onAvailabilityChange).toHaveBeenLastCalledWith(true));
    expect(screen.queryByText(/Next openings/)).toBeNull();
  });

  it('changing tools clears old suggestions', async () => {
    getAvailability.mockResolvedValue(clash);
    const props = { value: { start: '2030-12-17', end: '2030-12-19' }, onChange: vi.fn(), onAvailabilityChange: vi.fn() };
    const { rerender } = render(<AvailabilityCalendar itemId="drill" {...props} />);
    await screen.findAllByRole('button', { name: /^Use / });
    const pending = deferred();
    getAvailability.mockReturnValue(pending.promise); // the new tool's data has not arrived yet
    rerender(<AvailabilityCalendar itemId="sander" {...props} />);
    expect(screen.queryAllByRole('button', { name: /^Use / })).toHaveLength(0);
    expect(screen.queryByText(/Next openings/)).toBeNull();
  });
});

describe('Next available date boundaries', () => {
  function mockAvailability(blocks) {
    getAvailability.mockImplementation(async (_itemId, { from, to }) => {
      if (daysBetween(from, to) > 400) throw new Error('Availability window exceeds 400 days');
      return { booked: blocks.filter((b) => b.start < to && b.end > from) };
    });
  }

  it('only offers pickups within the next year, including the last allowed day', async () => {
    mockAvailability([{ start: '2031-11-30', end: '2031-12-01', type: 'held' }]);
    render(<NextDates itemId="drill" start="2031-11-30" end="2031-12-02" />);
    const buttons = await screen.findAllByRole('button', { name: /^Use / });
    expect(buttons.map((button) => button.textContent)).toEqual(['1 Dec 2031 to 3 Dec 2031']);
  });

  it('checks both parts of a long search window for blocks', async () => {
    const start = '2030-12-01';
    const end = addDays(start, 390);
    const boundary = addDays(start, 400);
    mockAvailability([
      { start, end: addDays(start, 11), type: 'booked' },
      { start: boundary, end: addDays(boundary, 1), type: 'held' },
    ]);
    render(<NextDates itemId="drill" start={start} end={end} />);
    expect(await screen.findByText(/No free 390 days/)).toBeTruthy();
    expect(getAvailability.mock.calls).toEqual([
      ['drill', { from: start, to: boundary }],
      ['drill', { from: boundary, to: addDays(end, 14) }],
    ]);
  });

  it('moves focus into the calendar and rechecks the full suggested range', async () => {
    const start = '2030-12-01';
    const end = addDays(start, 390);
    const pickup = addDays(start, 11);
    mockAvailability([{ start, end: pickup, type: 'booked' }]);
    const onAvailabilityChange = vi.fn();

    function CalendarWithSelection() {
      const [range, setRange] = useState({ start, end });
      return <AvailabilityCalendar itemId="drill" value={range} onChange={setRange}
        onAvailabilityChange={onAvailabilityChange} />;
    }

    render(<CalendarWithSelection />);
    const [first] = await screen.findAllByRole('button', { name: /^Use / });
    first.focus();
    fireEvent.click(first);
    expect(document.activeElement.dataset.day).toBe(pickup);
    await waitFor(() => expect(onAvailabilityChange).toHaveBeenLastCalledWith(true));
    expect(getAvailability).toHaveBeenCalledWith('drill', {
      from: addDays(start, 400),
      to: addDays(pickup, 390),
    });
  });
});
