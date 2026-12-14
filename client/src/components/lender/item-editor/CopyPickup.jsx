import { useEffect, useId, useState } from 'react';
import { getErrorMessage } from '../../../api/axios';
import { getMyItem, listMyItems } from '../../../api/items.api';
import Alert from '../../common/Alert';
import FormField from '../../common/FormField';
import Spinner from '../../common/Spinner';
import './copy-pickup.css';

const PAGE_SIZE = 50;

export const pickupFrom = (item) => ({
  location: item?.pickup?.location || '',
  instructions: item?.pickup?.instructions || '',
});

export default function CopyPickup({ itemId, disabled, onApply }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(null);
  const [sourceId, setSourceId] = useState('');
  const [source, setSource] = useState(null);

  useEffect(() => {
    if (!open) return;
    let ignore = false;

    async function loadListings() {
      const listings = new Map();
      try {
        let lastPage = 1;
        for (let page = 1; page <= lastPage; page += 1) {
          const result = await listMyItems({ page, limit: PAGE_SIZE });
          if (ignore) return;
          for (const item of result.items) {
            if (item._id !== itemId) listings.set(item._id, item.title);
          }
          lastPage = result.pages;
        }
        setList({ listings });
      } catch (error) {
        if (!ignore) setList({ error: getErrorMessage(error) });
      }
    }

    loadListings();
    return () => { ignore = true; };
  }, [open, itemId]);

  useEffect(() => {
    if (!sourceId) return;
    let ignore = false;

    getMyItem(sourceId)
      .then(({ item }) => {
        if (!ignore) setSource({ id: sourceId, pickup: pickupFrom(item) });
      })
      .catch((error) => {
        if (!ignore) setSource({ id: sourceId, error: getErrorMessage(error) });
      });

    return () => { ignore = true; };
  }, [sourceId]);

  const toggle = () => {
    if (open) {
      setList(null);
      setSourceId('');
      setSource(null);
    }
    setOpen(!open);
  };

  const chooseSource = (event) => {
    setSource(null);
    setSourceId(event.target.value);
  };

  const activeSource = source?.id === sourceId ? source : null;
  const preview = activeSource?.pickup;
  const canApply = !!preview?.location.trim();

  return (
    <div className="copy-pickup">
      <button type="button" className="btn btn-secondary" disabled={disabled}
        aria-expanded={open} aria-controls={panelId} onClick={toggle}>
        Copy from another item
      </button>
      <div id={panelId} className="copy-pickup-panel" hidden={!open}>
        {open && (
          <>
            {!list && <Spinner label="Loading your items..." />}
            <Alert variant="error">{list?.error}</Alert>
            {list?.listings?.size === 0 && <Alert>You have no other items to copy from.</Alert>}
            {!!list?.listings?.size && (
              <FormField label="Source item">
                <select value={sourceId} onChange={chooseSource} disabled={disabled}>
                  <option value="">Choose one of your items</option>
                  {Array.from(list.listings, ([id, title]) => <option key={id} value={id}>{title}</option>)}
                </select>
              </FormField>
            )}
            {!!sourceId && !activeSource && <Spinner label="Loading pickup details..." />}
            <Alert variant="error">{activeSource?.error}</Alert>
            {preview && (
              <>
                {canApply ? (
                  <div className="copy-pickup-preview" role="status">
                    <strong>{preview.location}</strong>
                    <p>{preview.instructions || 'No pickup instructions provided.'}</p>
                  </div>
                ) : <Alert>This item has no pickup location to copy.</Alert>}
                <button type="button" className="btn" disabled={disabled || !canApply}
                  onClick={() => onApply(preview)}>
                  Apply to draft
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
