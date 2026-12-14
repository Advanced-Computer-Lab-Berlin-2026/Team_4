// ItemPickupRulesTab - Owner: Member 6 - Requirements: 30, 31
// Props: { item, onSaved } - pickup location/instructions + borrowing rules
import { useEffect, useRef, useState } from 'react';
import { getErrorMessage, getFieldErrors } from '../../../api/axios';
import { setPickup, setRules } from '../../../api/itemPolicies.api';
import Alert from '../../common/Alert';
import FormField from '../../common/FormField';
import useFeedback from '../../feedback/useFeedback';
import ItemDeliverySettings from '../../sprint2/m6/ItemDeliverySettings';
import CopyPickup, { pickupFrom } from './CopyPickup';

const fieldErrorMap = (err) =>
    Object.fromEntries(getFieldErrors(err).map((fieldError) => [fieldError.field, fieldError.message]));

const samePickup = (first, second) =>
  first.location === second.location && first.instructions === second.instructions;

const rulesFrom = (item) => ({
  maxBorrowDays: item?.rules?.maxBorrowDays ?? '',
  minTrustScore: item?.rules?.minTrustScore ?? 0,
});

export default function ItemPickupRulesTab({ item, onSaved }) {
  if (!item?._id) {
    return <Alert variant="info">Save the item details before setting pickup and borrowing rules.</Alert>;
  }

  // Reset drafts when changing items, not when saving one part of this item.
  return <ItemPickupRulesForm key={item._id} item={item} onSaved={onSaved} />;
}

function ItemPickupRulesForm({ item, onSaved }) {
  const { confirm } = useFeedback();
  const [pickup, setPickupForm] = useState(() => pickupFrom(item));
  const [pickupCopy, setPickupCopy] = useState(null);
  const [rules, setRulesForm] = useState(() => rulesFrom(item));
  const [pickupError, setPickupError] = useState('');
  const [rulesError, setRulesError] = useState('');
  const [pickupFields, setPickupFields] = useState({});
  const [rulesFields, setRulesFields] = useState({});
  const [pickupSuccess, setPickupSuccess] = useState('');
  const [rulesSuccess, setRulesSuccess] = useState('');
  const [saving, setSaving] = useState('');

  const savingRef = useRef(false);
  const savedPickup = useRef(pickup);
  const pickupLocationRef = useRef(null);
  const focusAfterUndo = useRef(false);

  useEffect(() => {
    if (pickupCopy || !focusAfterUndo.current) return;
    focusAfterUndo.current = false;
    pickupLocationRef.current?.focus();
  }, [pickupCopy]);

  const replacePickupDraft = (draft) => {
    setPickupForm(draft);
    setPickupError('');
    setPickupFields({});
    setPickupSuccess('');
  };

  const applyPickup = async (preview) => {
    if (savingRef.current || samePickup(pickup, preview)) return;
    if (!samePickup(pickup, savedPickup.current)) {
      const accepted = await confirm({
        title: 'Replace unsaved pickup details?',
        description: 'This will replace the pickup location and instructions in your draft.',
        confirmLabel: 'Replace draft',
      });
      if (!accepted || savingRef.current) return;
    }
    setPickupCopy({ before: pickup, applied: preview });
    replacePickupDraft(preview);
  };

  const undoPickup = async () => {
    if (savingRef.current || !pickupCopy) return;
    if (!samePickup(pickup, pickupCopy.applied)) {
      const accepted = await confirm({
        title: 'Undo copy and discard newer edits?',
        description: 'This will restore the previous pickup draft. Changes made after copying will be lost.',
        confirmLabel: 'Undo copy',
      });
      if (!accepted || savingRef.current) return;
    }
    focusAfterUndo.current = true;
    replacePickupDraft(pickupCopy.before);
    setPickupCopy(null);
  };

  const savePickup = async (event) => {
    event.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving('pickup');
    setPickupError('');
    setPickupFields({});
    setPickupSuccess('');
    try {
      const data = await setPickup(item._id, pickup);
      savedPickup.current = pickupFrom(data.item);
      setPickupForm(savedPickup.current);
      setPickupCopy(null);
      onSaved?.(data.item);
      setPickupSuccess('Pickup details saved.');
    } catch (err) {
      setPickupError(getErrorMessage(err));
      setPickupFields(fieldErrorMap(err));
    } finally {
      savingRef.current = false;
      setSaving('');
    }
  };

  const saveRules = async (event) => {
    event.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving('rules');
    setRulesError('');
    setRulesFields({});
    setRulesSuccess('');
    try {
      const payload = {
        maxBorrowDays: rules.maxBorrowDays === '' ? undefined : Number(rules.maxBorrowDays),
        minTrustScore: Number(rules.minTrustScore || 0),
      };
      const data = await setRules(item._id, payload);
      setRulesForm(rulesFrom(data.item));
      onSaved?.(data.item);
      setRulesSuccess('Borrowing rules saved.');
    } catch (err) {
      setRulesError(getErrorMessage(err));
      setRulesFields(fieldErrorMap(err));
    } finally {
      savingRef.current = false;
      setSaving('');
    }
  };

  return (
      <div className="grid">
        <form className="card" onSubmit={savePickup}>
          <div className="card-body">
            <h2>Pickup details</h2>
            <p className="muted">Tell borrowers where to collect this item and what to know before arriving.</p>
            <Alert variant="error">{pickupError}</Alert>
            <Alert variant="success">{pickupSuccess}</Alert>
            <CopyPickup itemId={item._id} disabled={!!saving} onApply={applyPickup} />
            {pickupCopy && (
              <div className="copy-pickup-undo row">
                <span role="status">Pickup details copied to the draft.</span>
                <button className="btn btn-secondary btn-small" type="button" disabled={!!saving} onClick={undoPickup}>
                  Undo
                </button>
              </div>
            )}
            <FormField label="Pickup location" error={pickupFields.location}>
              <input
                  ref={pickupLocationRef}
                  disabled={!!saving}
                  type="text"
                  value={pickup.location}
                  maxLength={200}
                  onChange={(event) => setPickupForm((current) => ({ ...current, location: event.target.value }))}
              />
            </FormField>
            <FormField label="Pickup instructions" error={pickupFields.instructions} hint="Optional. Include timing, access notes or who to call.">
            <textarea
                disabled={!!saving}
                value={pickup.instructions}
                maxLength={1000}
                onChange={(event) => setPickupForm((current) => ({ ...current, instructions: event.target.value }))}
            />
            </FormField>
            <button className="btn" type="submit" disabled={!!saving}>
              {saving === 'pickup' ? 'Saving...' : 'Save pickup'}
            </button>
          </div>
        </form>

        <form className="card" onSubmit={saveRules}>
          <div className="card-body">
            <h2>Borrowing rules</h2>
            <p className="muted">Set fair limits for how long borrowers can keep the item and who can reserve it.</p>
            <Alert variant="error">{rulesError}</Alert>
            <Alert variant="success">{rulesSuccess}</Alert>
            <FormField label="Max duration in days" error={rulesFields.maxBorrowDays} hint="Leave blank for no fixed limit.">
              <input
                  disabled={!!saving}
                  type="number"
                  min="1"
                  max="365"
                  step="1"
                  value={rules.maxBorrowDays}
                  onChange={(event) => setRulesForm((current) => ({ ...current, maxBorrowDays: event.target.value }))}
              />
            </FormField>
            <FormField label="Minimum trust score" error={rulesFields.minTrustScore} hint="Use 0 to allow any member.">
              <input
                  disabled={!!saving}
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={rules.minTrustScore}
                  onChange={(event) => setRulesForm((current) => ({ ...current, minTrustScore: event.target.value }))}
              />
            </FormField>
            <button className="btn" type="submit" disabled={!!saving}>
              {saving === 'rules' ? 'Saving...' : 'Save rules'}
            </button>
          </div>
        </form>
        <ItemDeliverySettings item={item} onSaved={onSaved} />
      </div>
  );
}
