import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import AddReturnToCalendar from '../../src/components/sprint2/m8/AddReturnToCalendar';
import { todayUtc } from '../../src/components/sprint2/m5/borrowDates';

afterEach(() => cleanup());

const makeReservation = (overrides = {}) => ({
  _id: 'reservation-calendar-test',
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

  it.each(['cancelled', 'completed'])('keeps %s reservations hidden', (status) => {
    const { container } = render(<AddReturnToCalendar reservation={makeReservation({ status })} />);
    expect(container.firstChild).toBeNull();
  });
});
