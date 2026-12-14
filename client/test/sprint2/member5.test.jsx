import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { lenderLinks, memberLinks } from '../../src/components/layout/navLinks';
import FeedbackProvider from '../../src/components/feedback/FeedbackProvider';
import BorrowListEntry from '../../src/components/sprint2/m5/BorrowListEntry';
import ReservationDetailsPage from '../../src/pages/lifecycle/ReservationDetailsPage';
import { getReservation } from '../../src/api/reservationLifecycle.api';
import { getDeliveryStatus, setDeliveryStatus } from '../../src/api/delivery.api';
import BorrowListButton from '../../src/components/sprint2/m5/BorrowListButton';
import TripDateCheck from '../../src/components/sprint2/m5/TripDateCheck';
import BorrowListPage from '../../src/pages/borrow/BorrowListPage';
import { getMyBorrowList, updateBorrowListEntry } from '../../src/api/borrowLists.api';
import { getAvailability } from '../../src/api/catalog.api';
import { showRange } from '../../src/components/sprint2/m5/borrowDates';

vi.mock('../../src/api/reservationLifecycle.api', () => ({ getReservation: vi.fn() }));
vi.mock('../../src/api/delivery.api', () => ({ getDeliveryStatus: vi.fn(), setDeliveryStatus: vi.fn() }));
vi.mock('../../src/api/borrowLists.api', () => ({
  getMyBorrowList: vi.fn(),
  addBorrowListEntry: vi.fn(),
  updateBorrowListEntry: vi.fn(),
  removeBorrowListEntry: vi.fn(),
}));
vi.mock('../../src/api/catalog.api', () => ({ getAvailability: vi.fn() }));
vi.mock('../../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { _id: 'member-5' }, loading: false, isMember: true }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const futureDay = (offset) => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

it('includes the borrow list and lending dashboard in their role-based menus', () => {
  expect(memberLinks).toContainEqual({ to: '/borrow-list', label: 'Borrow list' });
  expect(lenderLinks).toContainEqual({ to: '/lender/dashboard', label: 'Lending dashboard' });
});

it('shows old cart lines with missing dates and lets the member edit them', () => {
  const entry = {
    item: { _id: 'item-5', title: 'Fixture drill', depositAmount: 0 }, startDate: '2030-01-01', endDate: null,
    days: null, problem: 'invalid_dates', problemMessage: 'Choose valid start and end dates.',
  };
  const onEdit = vi.fn();
  const view = (editing) => (
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <BorrowListEntry entry={entry} editing={editing} onEdit={onEdit} />
    </MemoryRouter>
  );
  const { rerender } = render(view(false));
  expect(screen.getByText('Dates needed')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Change dates for Fixture drill' }));
  expect(onEdit).toHaveBeenCalledWith(entry);
  rerender(view(true));
  expect(screen.getByRole('button', { name: 'Save dates' })).toBeTruthy();
  expect(screen.getByLabelText(/End date/).value).toBe('');
});

it('previews trip availability without writing, applies half-open overlap and saves only a ready row', async () => {
  const startDate = futureDay(10);
  const endDate = futureDay(12);
  const entries = [
    { _id: 'entry-drill', item: { _id: 'drill', title: 'Cordless drill', maxBorrowDays: 7 } },
    { _id: 'entry-ladder', item: { _id: 'ladder', title: 'Folding ladder', maxBorrowDays: 7 } },
    { _id: 'entry-sander', item: { _id: 'sander', title: 'Orbital sander', maxBorrowDays: 1 } },
  ];
  getAvailability.mockImplementation((itemId) => Promise.resolve({
    booked: itemId === 'drill'
      ? [{ start: futureDay(7), end: startDate, type: 'held' }]
      : [{ start: futureDay(11), end: futureDay(13), type: 'held' }],
  }));
  const onSave = vi.fn().mockRejectedValueOnce(new Error('Those dates are no longer available.')).mockResolvedValueOnce(undefined);
  const { rerender } = render(<TripDateCheck entries={entries} onSave={onSave} />);

  fireEvent.click(screen.getByRole('button', { name: 'Check trip dates' }));
  fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: startDate } });
  fireEvent.change(screen.getByLabelText('Return date'), { target: { value: endDate } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview availability' }));

  expect(await screen.findByText('Available')).toBeTruthy();
  expect(screen.getByText('On hold')).toBeTruthy();
  expect(screen.getByText('Date limit')).toBeTruthy();
  expect(getAvailability).toHaveBeenCalledTimes(2);
  expect(getAvailability).toHaveBeenCalledWith('drill', { from: startDate, to: endDate });
  expect(onSave).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Use dates' }));
  expect(await screen.findByText('Those dates are no longer available.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Use dates' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Use dates' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(entries[0], { startDate, endDate }, { requireAvailable: true }));
  rerender(<TripDateCheck entries={[{ ...entries[0], startDate, endDate }, ...entries.slice(1)]} onSave={onSave} />);
  expect(screen.getByText('Dates saved')).toBeTruthy();

  rerender(<TripDateCheck entries={entries} onSave={onSave} />);
  expect(screen.queryByText('Dates saved')).toBeNull();
  expect(screen.getByRole('button', { name: 'Use dates' })).toBeTruthy();
});

it('ignores a save error after the borrower starts a different preview', async () => {
  const entries = [
    { _id: 'drill-row', item: { _id: 'drill', title: 'Drill' } },
    { _id: 'saw-row', item: { _id: 'saw', title: 'Saw' } },
  ];
  let rejectOldSave;
  const onSave = vi.fn(() => new Promise((_, reject) => { rejectOldSave = reject; }));
  getAvailability.mockResolvedValue({ booked: [] });
  render(<TripDateCheck entries={entries} onSave={onSave} />);
  fireEvent.click(screen.getByRole('button', { name: 'Check trip dates' }));

  const preview = (start, end) => {
    fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: futureDay(start) } });
    fireEvent.change(screen.getByLabelText('Return date'), { target: { value: futureDay(end) } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview availability' }));
  };
  preview(10, 12);
  fireEvent.click((await screen.findAllByRole('button', { name: 'Use dates' }))[0]);
  preview(15, 17);
  await screen.findAllByRole('button', { name: 'Use dates' });

  await act(async () => rejectOldSave(Object.assign(new Error('Old preview was booked'), { response: { status: 409 } })));
  expect(screen.queryByText('Old preview was booked')).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Use dates' })).toHaveLength(2);
});

it('skips unavailable tools and prioritizes confirmed bookings over holds', async () => {
  const entries = [
    { _id: 'drill-row', item: { _id: 'drill', title: 'Drill' }, problem: 'trust_too_low', problemMessage: 'Trust score too low' },
    { _id: 'saw-row', item: { _id: 'saw', title: 'Saw' } },
  ];
  getAvailability.mockResolvedValue({ booked: [
    { start: futureDay(10), end: futureDay(11), type: 'booked' },
    { start: futureDay(11), end: futureDay(12), type: 'held' },
  ] });
  render(<TripDateCheck entries={entries} onSave={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Check trip dates' }));
  fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: futureDay(10) } });
  fireEvent.change(screen.getByLabelText('Return date'), { target: { value: futureDay(12) } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview availability' }));
  expect(await screen.findByText('Trust score too low')).toBeTruthy();
  expect(screen.getByText('Booked')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Use dates' })).toBeNull();
  expect(getAvailability).toHaveBeenCalledTimes(1);
});

it('shows availability failures as unknown and ignores a response for an outdated date range', async () => {
  const entries = [
    { _id: 'entry-one', item: { _id: 'item-one', title: 'First item', maxBorrowDays: 7 } },
    { _id: 'entry-two', item: { _id: 'item-two', title: 'Second item', maxBorrowDays: 7 } },
  ];
  const onSave = vi.fn();
  getAvailability.mockRejectedValue(new Error('Availability service unavailable'));
  const { rerender } = render(<TripDateCheck entries={entries} onSave={onSave} />);

  fireEvent.click(screen.getByRole('button', { name: 'Check trip dates' }));
  fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: futureDay(10) } });
  fireEvent.change(screen.getByLabelText('Return date'), { target: { value: futureDay(12) } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview availability' }));
  expect((await screen.findAllByText('Availability unknown')).length).toBe(2);
  expect((await screen.findAllByText('Availability service unavailable')).length).toBe(2);
  expect(screen.queryByRole('button', { name: 'Use dates' })).toBeNull();

  let resolveFirstRequest;
  getAvailability.mockImplementationOnce(() => new Promise((resolve) => { resolveFirstRequest = resolve; }))
    .mockResolvedValueOnce({ booked: [] })
    .mockResolvedValueOnce({ booked: [] });
  rerender(<TripDateCheck entries={entries} onSave={onSave} />);
  fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: futureDay(15) } });
  fireEvent.change(screen.getByLabelText('Return date'), { target: { value: futureDay(17) } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview availability' }));
  fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: futureDay(20) } });
  fireEvent.change(screen.getByLabelText('Return date'), { target: { value: futureDay(22) } });
  await act(async () => {
    resolveFirstRequest({ booked: [] });
  });
  expect(screen.queryByText(`Results for ${showRange(futureDay(15), futureDay(17))}`)).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Preview availability' }));
  expect(await screen.findByText(`Results for ${showRange(futureDay(20), futureDay(22))}`)).toBeTruthy();
  expect(getAvailability).toHaveBeenCalledTimes(6);
});

it('integrates the preview with the borrow list and changes saved dates only after the API succeeds', async () => {
  const oldStart = futureDay(10);
  const oldEnd = futureDay(12);
  const proposedStart = futureDay(20);
  const proposedEnd = futureDay(22);
  const entry = {
    _id: 'entry-drill',
    item: { _id: 'drill', title: 'Cordless drill', maxBorrowDays: 7, owner: { _id: 'lender', name: 'Lender' } },
    startDate: oldStart,
    endDate: oldEnd,
    days: 2,
    estimatedDepositMinor: 1000,
  };
  const borrowList = { count: 2, max: 10, entries: [entry, { ...entry, _id: 'entry-ladder', item: { ...entry.item, _id: 'ladder', title: 'Folding ladder' } }] };
  const updatedList = {
    ...borrowList,
    entries: [{ ...entry, startDate: proposedStart, endDate: proposedEnd }, borrowList.entries[1]],
  };
  getMyBorrowList.mockResolvedValue({ borrowList });
  getAvailability.mockResolvedValue({ booked: [] });
  updateBorrowListEntry.mockResolvedValue({ borrowList: updatedList });

  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <FeedbackProvider><BorrowListPage /></FeedbackProvider>
    </MemoryRouter>,
  );
  await screen.findByRole('button', { name: 'Check trip dates' });
  fireEvent.click(screen.getByRole('button', { name: 'Check trip dates' }));
  fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: proposedStart } });
  fireEvent.change(screen.getByLabelText('Return date'), { target: { value: proposedEnd } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview availability' }));

  expect((await screen.findAllByText('Available')).length).toBe(2);
  const drill = screen.getByRole('article', { name: 'Cordless drill' });
  expect(drill.textContent).toContain(`${showRange(oldStart, oldEnd)} · 2 days`);
  fireEvent.click(within(screen.getByRole('region', { name: 'Trip date check' })).getAllByRole('button', { name: 'Use dates' })[0]);
  await waitFor(() => expect(updateBorrowListEntry).toHaveBeenCalledWith('entry-drill', { startDate: proposedStart, endDate: proposedEnd, requireAvailable: true }));
  await waitFor(() => expect(screen.getByRole('article', { name: 'Cordless drill' }).textContent).toContain(`${showRange(proposedStart, proposedEnd)} · 2 days`));
});

it('shows delivery controls and refreshes the reservation for the return after handover', async () => {
  const reservation = {
    _id: 'loan-5', role: 'lender', status: 'confirmed', item: { title: 'Delivery drill' },
    borrower: { name: 'Fixture borrower' }, startDate: '2030-01-01', endDate: '2030-01-03', days: 2,
    fulfilment: { method: 'delivery', deliveryStatus: 'out_for_delivery' }, flags: {}, actions: {},
  };
  getReservation.mockResolvedValueOnce({ reservation }).mockResolvedValue({
    reservation: { ...reservation, status: 'active', actions: { returnGood: true } },
  });
  const delivery = { method: 'delivery', deliveryStatus: 'out_for_delivery', canUpdate: true };
  getDeliveryStatus.mockResolvedValue(delivery);
  setDeliveryStatus.mockResolvedValue({ ...delivery, deliveryStatus: 'delivered', canUpdate: false });
  render(
    <MemoryRouter initialEntries={['/reservations/loan-5']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <FeedbackProvider><Routes><Route path="/reservations/:id" element={<ReservationDetailsPage />} /></Routes></FeedbackProvider>
    </MemoryRouter>,
  );
  const delivered = await screen.findByRole('button', { name: 'Mark delivered' });
  expect(screen.queryByRole('button', { name: /picked up|handed over/i })).toBeNull();
  fireEvent.click(delivered);
  expect(await screen.findByRole('button', { name: /returned in good condition/i })).toBeTruthy();
  expect(setDeliveryStatus).toHaveBeenCalledWith('loan-5', 'delivered');
});

it('fills the borrow form with the dates the item page passes and follows changes', async () => {
  getMyBorrowList.mockResolvedValue({ borrowList: { count: 0, max: 10, entries: [] } });
  const view = (startDate, endDate) => (
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <FeedbackProvider><BorrowListButton itemId="item-7" ownerId="lender-1" maxBorrowDays={3} startDate={startDate} endDate={endDate} /></FeedbackProvider>
    </MemoryRouter>
  );
  const { rerender } = render(view('2030-01-01', '2030-01-03'));
  await screen.findByRole('button', { name: 'Add to borrow list' });
  expect(screen.getByLabelText(/Start date/).value).toBe('2030-01-01');
  expect(screen.getByLabelText(/End date/).value).toBe('2030-01-03');
  rerender(view('2030-02-10', '2030-02-11'));
  expect(screen.getByLabelText(/Start date/).value).toBe('2030-02-10');
  expect(screen.getByLabelText(/End date/).value).toBe('2030-02-11');
  rerender(view(undefined, undefined));
  expect(screen.getByLabelText(/Start date/).value).toBe('');
});
