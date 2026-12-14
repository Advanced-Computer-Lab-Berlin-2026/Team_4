// CompareTools - Owner: Member 7 - Sprint 3 Feature 2 "Compare tools"
// Pieces used by pages/items/CatalogPage.jsx:
//   useCompareSelection()   unique tool ids, at most 3, kept in tab-scoped sessionStorage across catalog pages
//   <CompareCheckbox/>      the "Compare" checkbox shown below each card link
//   <CompareBar/>           sticky bar (from 2 selections) that opens the comparison dialog
// The list endpoint has no borrowing rules, so the dialog calls getItem for every selected id when it opens and reads
// depositAmount, rules.maxBorrowDays and pickup.location from those detail responses.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { getItem } from '../../api/catalog.api';
import { getErrorMessage } from '../../api/axios';
import { formatMoney } from '../../utils/format';
import Icon from '../common/Icon';
import styles from './compareTools.module.css';

export const MAX_COMPARE = 3;
export const MIN_COMPARE = 2;
export const STORAGE_KEY = 'shareshed.compare.ids';
export const LIMIT_MESSAGE = `You can compare up to ${MAX_COMPARE} tools at a time. Remove one to add another.`;
const OBJECT_ID = /^[a-f\d]{24}$/i;

/** Saved ids: unique, well-formed, at most MAX_COMPARE. Never throws (storage can be blocked or hold junk). */
export function readSelection() {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(saved)) return [];
    return [...new Set(saved.filter((id) => typeof id === 'string' && OBJECT_ID.test(id)))].slice(0, MAX_COMPARE);
  } catch {
    return [];
  }
}

export function writeSelection(ids) {
  try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ids)); } catch { /* storage blocked: the selection lives in memory only */ }
}

export function useCompareSelection() {
  const [ids, setIds] = useState(readSelection);
  const [notice, setNotice] = useState('');
  useEffect(() => { writeSelection(ids); }, [ids]);

  const toggle = useCallback((id) => {
    if (ids.includes(id)) {
      setNotice('');
      setIds(ids.filter((x) => x !== id));
    } else if (ids.length >= MAX_COMPARE) {
      setNotice(LIMIT_MESSAGE); // a fourth tool is refused, with the reason
    } else {
      setNotice('');
      setIds([...ids, id]);
    }
  }, [ids]);
  const remove = useCallback((id) => { setNotice(''); setIds((cur) => cur.filter((x) => x !== id)); }, []);
  const clear = useCallback(() => { setNotice(''); setIds([]); }, []);
  const has = useCallback((id) => ids.includes(id), [ids]);

  return { ids, notice, toggle, remove, clear, has };
}

export function CompareCheckbox({ item, compare }) {
  return (
    <label className={styles.check}>
      <input type="checkbox" data-compare-checkbox checked={compare.has(item._id)} onChange={() => compare.toggle(item._id)} />
      <span>Compare<span className={styles.srOnly}> {item.title}</span></span>
    </label>
  );
}

const maxLoan = (item) => {
  const days = item.rules?.maxBorrowDays;
  return Number.isFinite(days) && days > 0 ? `${days} ${days === 1 ? 'day' : 'days'}` : 'No limit';
};

function CompareDialog({ ids, from, to, onRemove, onClose }) {
  const dialog = useRef(null);
  const closeButton = useRef(null);
  const mounted = useRef(false);
  const requested = useRef(new Set());
  const titleId = useId();
  const [results, setResults] = useState({});

  useLayoutEffect(() => {
    const element = dialog.current;
    if (typeof element.showModal === 'function') element.showModal(); else element.setAttribute('open', '');
    return () => {
      if (typeof element.close === 'function') { if (element.open) element.close(); } else element.removeAttribute('open');
    };
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // On opening, fetch each tool once. Removing a column never refetches (or loses) the others.
  useEffect(() => {
    ids.forEach((id) => {
      if (requested.current.has(id)) return;
      requested.current.add(id);
      getItem(id)
        .then((d) => { if (mounted.current) setResults((r) => ({ ...r, [id]: { status: 'ok', item: d.item } })); })
        .catch((e) => {
          if (!mounted.current) return;
          const message = e?.response?.status === 404 ? 'This tool is no longer listed.' : getErrorMessage(e);
          setResults((r) => ({ ...r, [id]: { status: 'error', message } }));
        });
    });
  }, [ids]);

  useEffect(() => { if (ids.length === 0) onClose(); }, [ids.length, onClose]);

  const remove = (id) => { onRemove(id); closeButton.current?.focus(); };
  const columns = ids.map((id) => ({ id, ...(results[id] || { status: 'loading' }) }));
  const viewPath = (id) => (from && to ? `/catalog/${id}?start=${from}&end=${to}` : `/catalog/${id}`);
  const cell = (col, render) => {
    if (col.status === 'ok') return render(col.item);
    return col.status === 'loading' ? <span className="muted">Loading…</span> : <span className={styles.value} aria-hidden="true">—</span>;
  };

  return createPortal(
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === dialog.current) onClose(); }}
    >
      <div className={styles.header}>
        <div>
          <h2 id={titleId}>Compare {columns.length === 1 ? 'tool' : `${columns.length} tools`}</h2>
          <p>Deposits are base amounts. Checkout may adjust them.</p>
        </div>
        <button ref={closeButton} type="button" className="btn btn-secondary btn-small" aria-label="Close comparison" onClick={onClose}>
          <Icon name="close" size={16} /> Close
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.tableWrap} role="region" aria-label="Tool comparison, scrolls sideways on small screens" tabIndex={0}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>Comparison of the selected tools</caption>
            <thead>
              <tr>
                <th scope="col" className={styles.corner}><span className={styles.srOnly}>Detail</span></th>
                {columns.map((col) => {
                  const name = col.item?.title || 'this tool';
                  return (
                    <th scope="col" key={col.id}>
                      {col.status === 'ok' && <span className={styles.toolName}>{col.item.title}</span>}
                      {col.status === 'loading' && <span className={styles.toolName}>Loading…</span>}
                      {col.status === 'error' && (
                        <>
                          <span className={styles.toolName}>Tool unavailable</span>
                          <span className={styles.unavailable}>{col.message}</span>
                        </>
                      )}
                      <button type="button" className="btn btn-secondary btn-small" aria-label={`Remove ${name} from comparison`} onClick={() => remove(col.id)}>
                        Remove
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" className={styles.rowLabel}>Base deposit<span className={styles.rowHint}>Before checkout adjustments</span></th>
                {columns.map((col) => <td key={col.id}>{cell(col, (item) => <strong className={styles.value}>{formatMoney(item.depositAmount)}</strong>)}</td>)}
              </tr>
              <tr>
                <th scope="row" className={styles.rowLabel}>Maximum loan</th>
                {columns.map((col) => <td key={col.id}>{cell(col, (item) => <span className={styles.value}>{maxLoan(item)}</span>)}</td>)}
              </tr>
              <tr>
                <th scope="row" className={styles.rowLabel}>Pickup</th>
                {columns.map((col) => <td key={col.id}>{cell(col, (item) => <span className={styles.value}>{item.pickup?.location || 'Not provided'}</span>)}</td>)}
              </tr>
              <tr>
                <th scope="row" className={styles.rowLabel}><span className={styles.srOnly}>Open</span></th>
                {columns.map((col) => (
                  <td key={col.id}>
                    {col.status === 'ok'
                      ? <Link className="btn btn-small" to={viewPath(col.id)} aria-label={`View ${col.item.title}`}>View tool</Link>
                      : <span aria-hidden="true">—</span>}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        {columns.length === 1 && <p className={styles.hint}>Pick at least one more tool in the catalog to compare.</p>}
      </div>
    </dialog>,
    document.body,
  );
}

export function CompareBar({ compare, from = '', to = '', fallbackFocusRef }) {
  const { ids, notice, remove, clear } = compare;
  const [open, setOpen] = useState(false);
  const openButton = useRef(null);
  const restoreFocus = useRef(false);

  const close = useCallback(() => { restoreFocus.current = true; setOpen(false); }, []);

  const handleClear = () => { restoreFocus.current = true; clear(); };

  useEffect(() => {
    if (open || !restoreFocus.current) return;
    restoreFocus.current = false;
    const target = openButton.current
      ?? document.querySelector('input[data-compare-checkbox]:checked')
      ?? fallbackFocusRef?.current;
    target?.focus();
  }, [open, ids.length, fallbackFocusRef]);

  return (
    <>
      {ids.length >= MIN_COMPARE && (
        <section className={styles.bar} aria-label="Compare tools">
          <p className={styles.barText}>
            <strong>{ids.length} tools selected</strong> <span>(up to {MAX_COMPARE})</span>
          </p>
          <div className={styles.barActions}>
            <button ref={openButton} type="button" className="btn" onClick={() => setOpen(true)}>Compare {ids.length} tools</button>
            <button type="button" className="btn btn-secondary" onClick={handleClear}>Clear</button>
          </div>
          <p role="status" aria-live="polite" className={notice ? styles.notice : styles.srOnly}>{notice}</p>
        </section>
      )}
      {open && <CompareDialog ids={ids} from={from} to={to} onRemove={remove} onClose={close} />}
    </>
  );
}