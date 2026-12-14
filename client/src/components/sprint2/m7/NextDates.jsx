// NextDates - Sprint 3 Feature 1 (Next available dates) - author: Member 3, in Member 7's calendar folder
// When the chosen range clashes, offers up to three later pickup dates for the same item and trip length.
// Props: { itemId, start, end, maxBorrowDays?, onChoose({ start, end }) }
// The original selection stays untouched until the borrower picks a suggestion.
import { useEffect, useState } from 'react';
import { getBlockedIntervals } from './availabilityWindows';
import { HORIZON_DAYS } from '../m5/borrowDates';
import styles from '../../../styles/sprint2/member7.module.css';
import { addDays, daysBetween, formatDay, todayDay } from './dateUtils';

export const MAX_SUGGESTIONS = 3;
export const SEARCH_DAYS_AFTER_RETURN = 14;

/**
 * Pure: later ranges of the same length that clash with nothing in `blocks`.
 * Ranges are half-open [start, end) UTC days, like the server: a block that ends on a day leaves that day free
 * for a new pickup. Holds count as conflicts. Shifts both dates forward one day at a time up to `windowEnd`.
 */
export function findNextOpenings(blocks, start, end, { windowEnd, count = MAX_SUGGESTIONS, today = todayDay() } = {}) {
  const length = daysBetween(start, end);
  if (!(length > 0)) return [];
  const limit = windowEnd || addDays(end, SEARCH_DAYS_AFTER_RETURN);
  const latestPickup = addDays(today, HORIZON_DAYS);
  const found = [];
  for (let s = addDays(start, 1); s <= latestPickup && found.length < count; s = addDays(s, 1)) {
    const e = addDays(s, length);
    if (e > limit) break;
    if (s < today) continue;
    if (!blocks.some((b) => b.start < e && b.end > s)) found.push({ start: s, end: e });
  }
  return found;
}

const rangeLabel = (r) => `${formatDay(r.start)} to ${formatDay(r.end)}`;

export default function NextDates({ itemId, start, end, maxBorrowDays, onChoose }) {
  // Keyed by the request, so a different tool or range never shows old suggestions.
  const [result, setResult] = useState(null); // { key, status: 'ready' | 'error', openings }
  const length = start && end ? daysBetween(start, end) : 0;
  const tooLong = Number.isInteger(maxBorrowDays) && maxBorrowDays > 0 && length > maxBorrowDays;
  const today = todayDay();
  const noLaterPickup = start >= addDays(today, HORIZON_DAYS);
  const canSearch = Boolean(itemId && length > 0 && !tooLong && !noLaterPickup);
  const key = `${itemId}|${start}|${end}|${today}`;

  useEffect(() => {
    if (!canSearch) return undefined;
    let ignore = false; // drop stale responses
    const windowEnd = addDays(end, SEARCH_DAYS_AFTER_RETURN);
    getBlockedIntervals(itemId, start, windowEnd)
      .then((blocks) => {
        if (!ignore) {
          setResult({ key, status: 'ready', openings: findNextOpenings(blocks, start, end, { windowEnd, today }) });
        }
      })
      .catch(() => { if (!ignore) setResult({ key, status: 'error', openings: [] }); });
    return () => { ignore = true; };
  }, [itemId, start, end, canSearch, key, today]);

  if (!(length > 0)) return null;
  const current = canSearch && result?.key === key ? result : null;
  const days = `${length} day${length === 1 ? '' : 's'}`;

  return (
    <section className={styles.nextDates} aria-labelledby="next-dates-heading">
      <h3 id="next-dates-heading">{tooLong ? 'Next openings' : `Next openings for the same ${days}`}</h3>
      {tooLong && (
        <p className="muted">
          This item can be borrowed for at most {maxBorrowDays} day{maxBorrowDays === 1 ? '' : 's'}, so there are no
          later dates to suggest for this trip. Choose a shorter range on the calendar.
        </p>
      )}
      {!tooLong && noLaterPickup && (
        <p className="muted" role="status">There are no later pickup dates within the next year.</p>
      )}
      {canSearch && !current && <p className="muted" role="status">Looking for later dates...</p>}
      {current?.status === 'error' && (
        <p className="muted" role="status">Later dates could not be checked right now. Try the calendar, the waitlist or similar tools.</p>
      )}
      {current?.status === 'ready' && current.openings.length === 0 && (
        <p className="muted" role="status">
          No free {days} in the {SEARCH_DAYS_AFTER_RETURN} days after your return date. You can join the waitlist or look at similar tools.
        </p>
      )}
      {current?.status === 'ready' && current.openings.length > 0 && (
        <ul className={styles.nextDatesList}>
          {current.openings.map((r) => (
            <li key={r.start}>
              <button
                type="button"
                className="btn btn-secondary"
                aria-label={`Use ${rangeLabel(r)} (${days})`}
                onClick={() => onChoose?.(r)}
              >
                {rangeLabel(r)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
