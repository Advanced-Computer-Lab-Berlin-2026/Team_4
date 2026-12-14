import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setPickup } from '../../src/api/itemPolicies.api';
import { getMyItem, listMyItems } from '../../src/api/items.api';
import FeedbackProvider from '../../src/components/feedback/FeedbackProvider';
import ItemPickupRulesTab from '../../src/components/lender/item-editor/ItemPickupRulesTab';

vi.mock('../../src/api/items.api', () => ({ getMyItem: vi.fn(), listMyItems: vi.fn() }));
vi.mock('../../src/api/itemPolicies.api', () => ({ setPickup: vi.fn(), setRules: vi.fn() }));

const item = { _id: 'target', pickup: { location: 'Old workshop', instructions: 'Front door' } };
const source = { _id: 'source', title: 'Source drill', pickup: { location: 'Shared workshop', instructions: 'Ring twice' } };

const dialogPrototype = HTMLDialogElement.prototype;
const originalShowModal = Object.getOwnPropertyDescriptor(dialogPrototype, 'showModal');
const originalClose = Object.getOwnPropertyDescriptor(dialogPrototype, 'close');

beforeAll(() => {
  Object.defineProperties(dialogPrototype, {
    showModal: { configurable: true, value() { this.setAttribute('open', ''); } },
    close: { configurable: true, value() { this.removeAttribute('open'); } },
  });
});

afterAll(() => {
  for (const [name, descriptor] of [['showModal', originalShowModal], ['close', originalClose]]) {
    if (descriptor) Object.defineProperty(dialogPrototype, name, descriptor);
    else delete dialogPrototype[name];
  }
});

beforeEach(() => {
  listMyItems.mockResolvedValue({ items: [source], pages: 1 });
  getMyItem.mockResolvedValue({ item: source });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

function renderTab() {
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <FeedbackProvider><ItemPickupRulesTab item={item} /></FeedbackProvider>
    </MemoryRouter>,
  );
}

const instructions = () => screen.getByRole('textbox', { name: 'Pickup instructions' });
const location = () => screen.getByRole('textbox', { name: 'Pickup location' });
const undo = () => screen.getByRole('button', { name: 'Undo' });

async function applyPreview() {
  fireEvent.click(screen.getByRole('button', { name: 'Copy from another item' }));
  fireEvent.change(await screen.findByRole('combobox', { name: 'Source item' }), { target: { value: source._id } });
  fireEvent.click(await screen.findByRole('button', { name: 'Apply to draft' }));
}

it('restores the original draft and focuses the location after Undo', async () => {
  renderTab();
  await applyPreview();
  expect(instructions().value).toBe('Ring twice');
  undo().focus();
  fireEvent.click(undo());
  expect(instructions().value).toBe('Front door');
  expect(document.activeElement).toBe(location());
  expect(setPickup).not.toHaveBeenCalled();
});

it('confirms before discarding newer edits and restores the pre-copy typed draft', async () => {
  renderTab();
  fireEvent.change(instructions(), { target: { value: 'Original typed instructions' } });
  await applyPreview();
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Replace draft' }));
  await waitFor(() => expect(instructions().value).toBe('Ring twice'));

  fireEvent.change(instructions(), { target: { value: 'Newer edits' } });
  fireEvent.click(undo());
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  expect(instructions().value).toBe('Newer edits');
  expect(location().value).toBe('Shared workshop');

  fireEvent.click(undo());
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Undo copy' }));
  await waitFor(() => expect(instructions().value).toBe('Original typed instructions'));
  expect(location().value).toBe('Old workshop');
  expect(document.activeElement).toBe(location());
  expect(setPickup).not.toHaveBeenCalled();
});

it('saves the edited copy only on the target and clears Undo', async () => {
  renderTab();
  await applyPreview();
  expect(setPickup).not.toHaveBeenCalled();
  fireEvent.change(instructions(), { target: { value: 'Ring three times' } });
  const pickup = { location: 'Shared workshop', instructions: 'Ring three times' };
  setPickup.mockResolvedValue({ item: { ...item, pickup } });
  fireEvent.click(screen.getByRole('button', { name: 'Save pickup' }));
  await screen.findByText('Pickup details saved.');
  expect(setPickup).toHaveBeenCalledExactlyOnceWith(item._id, pickup);
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
});
