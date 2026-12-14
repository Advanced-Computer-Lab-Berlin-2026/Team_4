import { useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../../../api/axios';
import { getAvailability } from '../../../api/catalog.api';
import Alert from '../../common/Alert';
import { checkDates, showRange } from './borrowDates';
import s from '../../../styles/sprint2/member5.module.css';

const overlaps = (block, startDate, endDate) => block.start < endDate && block.end > startDate;

export default function TripDateCheck({ entries, onSave, busy = false }) {
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState({ startDate: '', endDate: '' });
  const [dateErrors, setDateErrors] = useState({});
  const [results, setResults] = useState(null);
  const [checking, setChecking] = useState(false);
  const [saved, setSaved] = useState({});
  const [saveErrors, setSaveErrors] = useState({});
  const requestId = useRef(0);

  useEffect(() => () => { requestId.current += 1; }, []);

  const updateDates = (next) => {
    setDates(next);
    setDateErrors({});
    setResults(null);
    setSaved({});
    setSaveErrors({});
    requestId.current += 1;
    setChecking(false);
  };

  const preview = async (event) => {
    event.preventDefault();
    const errors = checkDates(dates);
    setDateErrors(errors);
    setResults(null);
    setSaved({});
    setSaveErrors({});
    if (Object.keys(errors).length) return;

    const id = ++requestId.current;
    const validEntries = entries.filter((entry) => entry.item && !Object.keys(checkDates(dates, entry.item.maxBorrowDays)).length);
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
    setSaveErrors((current) => ({ ...current, [entry._id]: '' }));
    try {
      await onSave(entry, dates);
      setSaved((current) => ({ ...current, [entry._id]: true }));
    } catch (error) {
      setSaveErrors((current) => ({ ...current, [entry._id]: getErrorMessage(error) }));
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
            <p className={`muted ${s.tripCheckNote}`}>The return date is exclusive for availability; the item is available again on that day.</p>
            <button type="submit" className="btn" disabled={checking}>{checking ? 'Checking dates...' : 'Preview availability'}</button>
          </form>

          {results && (
            <div className={s.tripResults} aria-live="polite">
              <h3 className={s.tripResultsTitle}>Results for {showRange(dates.startDate, dates.endDate)}</h3>
              <ul className={s.tripResultList}>
                {entries.filter((entry) => entry.item).map((entry) => {
                  const errors = checkDates(dates, entry.item.maxBorrowDays);
                  const outcome = results[String(entry.item._id)];
                  let label = 'Available';
                  let tone = 'green';
                  let detail = '';
                  if (Object.keys(errors).length) {
                    label = 'Date limit';
                    tone = 'amber';
                    detail = errors.endDate || errors.startDate;
                  } else if (outcome?.error || !outcome) {
                    label = 'Availability unknown';
                    tone = 'amber';
                    detail = outcome?.error || 'Could not check availability. Try the preview again.';
                  } else {
                    const conflicts = outcome.booked.filter((block) => overlaps(block, dates.startDate, dates.endDate));
                    if (conflicts.length) {
                      const held = conflicts.some((block) => block.type === 'held');
                      label = held ? 'On hold' : 'Booked';
                      tone = 'red';
                      detail = 'Choose a different date range for this item.';
                    }
                  }
                  const canSave = label === 'Available' && !saved[entry._id];
                  return (
                    <li key={entry._id} className={s.tripResult}>
                      <div className={s.tripResultText}>
                        <strong>{entry.item.title}</strong>
                        <span className={`badge badge-${tone} ${s.badge}`}>{saved[entry._id] ? 'Dates saved' : label}</span>
                        {detail && <span className="muted">{detail}</span>}
                        {saveErrors[entry._id] && <Alert variant="error">{saveErrors[entry._id]}</Alert>}
                      </div>
                      {canSave && (
                        <button type="button" className="btn btn-secondary" disabled={busy || checking} onClick={() => saveDates(entry)}>
                          Use dates
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className={`muted ${s.tripCheckNote}`}>Previewing does not change your borrow list. Save available items one at a time; blocked items remain editable.</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
