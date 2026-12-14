import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import AddReturnToCalendar from '../../src/components/sprint2/m8/AddReturnToCalendar';
import { todayUtc } from '../../src/components/sprint2/m5/borrowDates';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const makeReservation = (overrides = {}) => ({
  _id: 'reservation-calendar-test',
  role: 'borrower',
  status: 'active',
  endDate: todayUtc(),
  item: { title: 'Cordless drill' },
  flags: {},
  ...overrides,
});

const dayOffset = (offset) => {
  const date = new Date(`${todayUtc()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

describe('AddReturnToCalendar visibility', () => {
  it('shows a return due today', () => {
    render(<AddReturnToCalendar reservation={makeReservation()} />);
    expect(screen.getByRole('heading', { name: 'Add return to calendar' })).toBeTruthy();
  });

  it('renders nothing when the return date is missing', () => {
    const reservation = makeReservation();
    delete reservation.endDate;
    const { container } = render(<AddReturnToCalendar reservation={reservation} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing for a past return date or missed pickup', () => {
    const { container } = render(
      <>
        <AddReturnToCalendar reservation={makeReservation({ endDate: dayOffset(-1) })} />
        <AddReturnToCalendar reservation={makeReservation({ flags: { pickupMissed: true } })} />
      </>,
    );
    expect(container.firstChild).toBeNull();
  });

  it.each(['pending', 'rejected', 'cancelled', 'completed'])('keeps %s reservations hidden', (status) => {
    const { container } = render(<AddReturnToCalendar reservation={makeReservation({ status })} />);
    expect(container.firstChild).toBeNull();
  });

  it.each(['confirmed', 'active'])('shows %s borrower reservations only', (status) => {
    const { rerender } = render(<AddReturnToCalendar reservation={makeReservation({ status })} />);
    expect(screen.getByRole('button', { name: 'Download .ics' })).toBeTruthy();
    rerender(<AddReturnToCalendar reservation={makeReservation({ status, role: 'lender' })} />);
    expect(screen.queryByRole('button', { name: 'Download .ics' })).toBeNull();
  });

  it('uses the same date as the export in UTC+14', () => {
    vi.stubEnv('TZ', 'Pacific/Kiritimati');
    vi.setSystemTime(new Date('2030-03-09T12:00:00Z'));
    const { rerender } = render(<AddReturnToCalendar reservation={makeReservation({ endDate: '2030-03-10' })} />);
    expect(screen.getByText('Due 10 Mar 2030')).toBeTruthy();
    rerender(<AddReturnToCalendar reservation={makeReservation({ endDate: '2030-03-12' })} />);
    expect(screen.getByText('Due 12 Mar 2030')).toBeTruthy();
  });

  it('hides the action for an impossible date', () => {
    const year = Number(todayUtc().slice(0, 4)) + 1;
    render(<AddReturnToCalendar reservation={makeReservation({ endDate: `${year}-04-31` })} />);
    expect(screen.queryByRole('button', { name: 'Download .ics' })).toBeNull();
  });
});
