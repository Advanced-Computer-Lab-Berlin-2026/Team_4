import { showDay, todayUtc } from '../m5/borrowDates';
import { downloadReturnIcs } from '../../../utils/returnCalendar';

const HIDDEN_STATUSES = ['cancelled', 'completed'];

export default function AddReturnToCalendar({ reservation }) {
  if (!reservation || HIDDEN_STATUSES.includes(reservation.status)) return null;
  if (typeof reservation.endDate !== 'string' || reservation.flags?.pickupMissed || reservation.endDate.slice(0, 10) < todayUtc()) return null;

  const itemTitle = reservation.item?.title || 'Unavailable item';
  return (
    <div>
      <h4>Add return to calendar</h4>
      <p>Due {showDay(reservation.endDate)}</p>
      <button
        type="button"
        className="btn"
        onClick={() => downloadReturnIcs({
          reservationId: reservation._id,
          itemTitle,
          endDate: reservation.endDate,
        })}
      >
        Download .ics
      </button>
      <p className="muted">This is a snapshot. If the return date changes, download it again and replace the old event.</p>
    </div>
  );
}
