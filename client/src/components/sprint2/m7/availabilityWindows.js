import { getAvailability } from '../../../api/catalog.api';
import { addDays, daysBetween } from './dateUtils';

// Match MAX_WINDOW_DAYS in the server's catalog availability bridge.
export const MAX_AVAILABILITY_WINDOW_DAYS = 400;

// Fetch adjacent half-open windows so the full range is checked.
export async function getBlockedIntervals(itemId, from, to) {
  const requests = [];
  let windowStart = from;
  while (windowStart < to) {
    const windowEnd = daysBetween(windowStart, to) > MAX_AVAILABILITY_WINDOW_DAYS
      ? addDays(windowStart, MAX_AVAILABILITY_WINDOW_DAYS)
      : to;
    requests.push(getAvailability(itemId, { from: windowStart, to: windowEnd }));
    windowStart = windowEnd;
  }
  const results = await Promise.all(requests);
  return results.flatMap(({ booked }) => booked || []);
}
