import { isDay, showDay, todayUtc } from '../m5/borrowDates';
import { downloadReturnIcs } from '../../../utils/returnCalendar';

const EXPORT_STATUSES = ['confirmed', 'active'];

export default function AddReturnToCalendar({ reservation }) {
  if (reservation?.role !== 'borrower' || !EXPORT_STATUSES.includes(reservation.status)) return null;
  const { endDate } = reservation;
  if (!isDay(endDate) || endDate < todayUtc() || reservation.flags?.pickupMissed) return null;

  const itemTitle = reservation.item?.title || 'Unavailable item';
  return (
    <div>
      <h4>Add return to calendar</h4>
      <p>Due {showDay(endDate)}</p>
      <button
        type="button"
        className="btn"
        onClick={() => downloadReturnIcs({
          reservationId: reservation._id,
          itemTitle,
          endDate,
        })}
      >
        Download .ics
      </button>
      <p className="muted">This is a snapshot. If the return date changes, download it again and replace the old event.</p>
    </div>
  );
}
