import { useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../../../api/axios';
import { getAvailability } from '../../../api/catalog.api';
import Alert from '../../common/Alert';
import { checkDates, showRange } from './borrowDates';
import s from '../../../styles/sprint2/member5.module.css';

// Changing dates cannot resolve these borrow-list problems.
const needsDifferentItem = ({ problem }) => problem === 'unavailable' || problem === 'trust_too_low';
const overlaps = (block, startDate, endDate) => block.start < endDate && block.end > startDate;

export default function TripDateCheck({ entries, onSave, busy = false }) {
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState({ startDate: '', endDate: '' });
  const [dateErrors, setDateErrors] = useState({});
  const [results, setResults] = useState(null);
  const [checking, setChecking] = useState(false);
  const [saveErrors, setSaveErrors] = useState({});
  const requestId = useRef(0);

  useEffect(() => () => { requestId.current += 1; }, []);

  const updateDates = (next) => {
    setDates(next);
    setDateErrors({});
    setResults(null);
    setSaveErrors({});
    requestId.current += 1;
    setChecking(false);
  };

  const preview = async (event) => {
    event.preventDefault();
    const errors = checkDates(dates);
    setDateErrors(errors);
    setResults(null);
    setSaveErrors({});
    if (Object.keys(errors).length) return;

    const id = ++requestId.current;
    const validEntries = entries.filter((entry) => entry.item && !needsDifferentItem(entry)
      && !Object.keys(checkDates(dates, entry.item.maxBorrowDays)).length);
    const itemIds = [...new Set(validEntries.map((entry) => String(entry.item._id)))];
    setChecking(true);
    try {
      const availability = await Promise.all(itemIds.map(async (itemId) => {
        try {
          const response = await getAvailability(itemId, { from: dates.startDate, to: dates.endDate });
          return [itemId, { booked: response.booked || [] }];
        } catch (error) {
          return [itemId, { error: getErrorMessage(error) }];
        }
      }));
      if (requestId.current !== id) return;
      setResults(Object.fromEntries(availability));
    } finally {
      if (requestId.current === id) setChecking(false);
    }
  };

  const saveDates = async (entry) => {
    const id = requestId.current;
    setSaveErrors((current) => ({ ...current, [entry._id]: null }));
    try {
      await onSave(entry, dates, { requireAvailable: true });
    } catch (error) {
      if (requestId.current !== id) return;
      const failure = { message: getErrorMessage(error), conflict: error?.response?.status === 409 };
      setSaveErrors((current) => ({ ...current, [entry._id]: failure }));
    }
  };

  if (entries.length < 2) return null;

  return (
    <section className={`card ${s.tripCheck}`} aria-labelledby="trip-date-check-title">
      <div className={s.tripCheckHeader}>
        <div>
          <h2 id="trip-date-check-title" className={s.groupTitle}>Trip date check</h2>
          <p className={`muted ${s.groupNote}`}>See which items fit one pickup and return window before changing any dates.</p>
        </div>
        <button type="button" className="btn btn-secondary" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? 'Hide date check' : 'Check trip dates'}
        </button>
      </div>

      {open && (
        <div className={s.tripCheckBody}>
          <form onSubmit={preview} noValidate>
            <div className={s.tripDateFields}>
              <label>
                Pickup date
                <input type="date" value={dates.startDate} aria-invalid={!!dateErrors.startDate}
                  aria-describedby={dateErrors.startDate ? 'trip-start-error' : undefined}
                  onChange={(event) => updateDates({ ...dates, startDate: event.target.value })} />
                {dateErrors.startDate && <span id="trip-start-error" className="field-error">{dateErrors.startDate}</span>}
              </label>
              <label>
                Return date
                <input type="date" value={dates.endDate} aria-invalid={!!dateErrors.endDate}
                  aria-describedby={dateErrors.endDate ? 'trip-end-error' : undefined}
                  onChange={(event) => updateDates({ ...dates, endDate: event.target.value })} />
                {dateErrors.endDate && <span id="trip-end-error" className="field-error">{dateErrors.endDate}</span>}
              </label>
            </div>
            <p className={`muted ${s.tripCheckNote}`}>The return day is excluded from the availability check.</p>
            <button type="submit" className="btn" disabled={checking}>{checking ? 'Checking dates...' : 'Preview availability'}</button>
          </form>

          {results && (
            <div className={s.tripResults} aria-live="polite">
              <h3 className={s.tripResultsTitle}>Results for {showRange(dates.startDate, dates.endDate)}</h3>
              <ul className={s.tripResultList}>
                {entries.filter((entry) => entry.item).map((entry) => {
                  const errors = checkDates(dates, entry.item.maxBorrowDays);
                  const outcome = results[String(entry.item._id)];
                  const failure = saveErrors[entry._id];
                  const matchesSavedDates = entry.startDate === dates.startDate && entry.endDate === dates.endDate;
                  let label = 'Available';
                  let tone = 'green';
                  let detail = '';
                  if (needsDifferentItem(entry)) {
                    label = 'Cannot borrow';
                    tone = 'red';
                    detail = entry.problemMessage;
                  } else if (Object.keys(errors).length) {
                    label = 'Date limit';
                    tone = 'amber';
                    detail = errors.endDate || errors.startDate;
                  } else if (failure?.conflict || (matchesSavedDates && entry.problem === 'booked')) {
                    label = 'Availability changed';
                    tone = 'red';
                    detail = failure?.conflict ? '' : entry.problemMessage;
                  } else if (outcome?.error || !outcome) {
                    label = 'Availability unknown';
                    tone = 'amber';
                    detail = outcome?.error || 'Could not check availability. Try the preview again.';
                  } else {
                    const conflicts = outcome.booked.filter((block) => overlaps(block, dates.startDate, dates.endDate));
                    if (conflicts.length) {
                      const booked = conflicts.some((block) => block.type === 'booked');
                      label = booked ? 'Booked' : 'On hold';
                      tone = 'red';
                      detail = 'Choose a different date range for this item.';
                    }
                  }
                  const datesSaved = label === 'Available' && matchesSavedDates;
                  const canSave = label === 'Available' && !datesSaved;
                  return (
                    <li key={entry._id} className={s.tripResult} tabIndex={-1}>
                      <div className={s.tripResultText}>
                        <strong>{entry.item.title}</strong>
                        <span className={`badge badge-${tone} ${s.badge}`}>{datesSaved ? 'Dates saved' : label}</span>
                        {detail && <span className="muted">{detail}</span>}
                        {failure && <Alert variant="error">{failure.message}</Alert>}
                      </div>
                      {canSave && (
                        <button type="button" className="btn btn-secondary" disabled={busy || checking} onClick={(event) => {
                          event.currentTarget.closest('li')?.focus();
                          saveDates(entry);
                        }}>
                          Use dates
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className={`muted ${s.tripCheckNote}`}>Apply the previewed dates one item at a time.</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
