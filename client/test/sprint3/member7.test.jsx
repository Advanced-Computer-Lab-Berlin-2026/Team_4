// Sprint 3 Feature 2 - Compare tools (Member 7). Run from client/:
//   npx vitest run --environment jsdom test/sprint3/member7.test.jsx
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CatalogPage from '../../src/pages/items/CatalogPage';
import { LIMIT_MESSAGE, MAX_COMPARE, STORAGE_KEY, readSelection } from '../../src/components/catalog/CompareTools';
import { formatMoney } from '../../src/utils/format';
import { getItem, listItems } from '../../src/api/catalog.api';

vi.mock('../../src/api/catalog.api', () => ({ listItems: vi.fn(), getItem: vi.fn(), getAvailability: vi.fn() }));
vi.mock('../../src/api/categories.api', () => ({ listCategories: vi.fn().mockResolvedValue({ categories: [] }) }));
vi.mock('../../src/components/favorites/FavoriteButton', () => ({ default: () => null }));

const ID = { a: 'a'.repeat(24), b: 'b'.repeat(24), c: 'c'.repeat(24), d: 'd'.repeat(24) };
const TOOLS = {
  [ID.a]: { _id: ID.a, title: 'Compact drill', depositAmount: 350, rules: { maxBorrowDays: 2 }, pickup: { location: 'Dokki' } },
  [ID.b]: { _id: ID.b, title: 'Brushless drill', depositAmount: 500, rules: { maxBorrowDays: 7 }, pickup: { location: 'Maadi' } },
  [ID.c]: { _id: ID.c, title: 'Folding ladder', depositAmount: 250, rules: {}, pickup: {} },
  [ID.d]: { _id: ID.d, title: 'Orbital sander', depositAmount: 120, rules: { maxBorrowDays: 1 }, pickup: { location: 'Zamalek' } },
};
const listing = Object.values(TOOLS).map(({ _id, title, depositAmount }) => ({ _id, title, depositAmount, photos: [], category: { name: 'Tools', slug: 'tools' } }));

// jsdom has no <dialog>.showModal / close
beforeAll(() => {
  const proto = window.HTMLDialogElement.prototype;
  proto.showModal = function showModal() { this.setAttribute('open', ''); };
  proto.close = function close() { this.removeAttribute('open'); };
});

beforeEach(() => {
  window.sessionStorage.clear();
  listItems.mockResolvedValue({ items: listing, total: listing.length, page: 1, pages: 1, limit: 12 });
  getItem.mockImplementation((id) => Promise.resolve({ item: TOOLS[id] }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const renderCatalog = (url = '/catalog') => render(<MemoryRouter initialEntries={[url]}><CatalogPage /></MemoryRouter>);
const box = (title) => screen.findByRole('checkbox', { name: `Compare ${title}` });
const pick = async (...titles) => { for (const t of titles) fireEvent.click(await box(t)); };
// formatMoney uses a non-breaking space; Testing Library normalises the page text, so normalise the expectation too
const money = (n) => formatMoney(n).replace(/\s+/g, ' ');
const savedIds = () => JSON.parse(window.sessionStorage.getItem(STORAGE_KEY));

describe('selection storage', () => {
  it('keeps only unique, well-formed ids and at most three', () => {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify([ID.a, ID.a, 'nope', 7, ID.b, ID.c, ID.d]));
    expect(readSelection()).toEqual([ID.a, ID.b, ID.c]);
    window.sessionStorage.setItem(STORAGE_KEY, '{not json');
    expect(readSelection()).toEqual([]);
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ a: 1 }));
    expect(readSelection()).toEqual([]);
  });
});

describe('catalog compare selection', () => {
  it('puts a Compare checkbox in every card and shows the sticky bar only from two selections', async () => {
    renderCatalog();
    await pick('Compact drill');
    expect(screen.getAllByRole('checkbox')).toHaveLength(4);
    expect(screen.queryByRole('region', { name: 'Compare tools' })).toBeNull();
    await pick('Brushless drill');
    const bar = screen.getByRole('region', { name: 'Compare tools' });
    expect(within(bar).getByRole('button', { name: 'Compare 2 tools' })).toBeTruthy();
    expect(savedIds()).toEqual([ID.a, ID.b]);
    fireEvent.click(await box('Brushless drill')); // un-tick
    expect(screen.queryByRole('region', { name: 'Compare tools' })).toBeNull();
    expect(savedIds()).toEqual([ID.a]);
  });

  it('restores the selection from sessionStorage (e.g. after paging) ', async () => {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify([ID.c, ID.d]));
    renderCatalog();
    expect((await box('Folding ladder')).checked).toBe(true);
    expect(screen.getByRole('button', { name: 'Compare 2 tools' })).toBeTruthy();
  });

  it('explains the limit on a fourth selection and does not add it', async () => {
    renderCatalog();
    await pick('Compact drill', 'Brushless drill', 'Folding ladder');
    expect(MAX_COMPARE).toBe(3);
    fireEvent.click(await box('Orbital sander'));
    expect(screen.getByRole('status').textContent).toBe(LIMIT_MESSAGE);
    expect((await box('Orbital sander')).checked).toBe(false);
    expect(savedIds()).toEqual([ID.a, ID.b, ID.c]);
    fireEvent.click(await box('Folding ladder')); // making room clears the message
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('Clear empties the selection and returns focus to the catalog', async () => {
    renderCatalog();
    await pick('Compact drill', 'Brushless drill');
    const clear = screen.getByRole('button', { name: 'Clear' });
    clear.focus();
    fireEvent.click(clear);
    expect(savedIds()).toEqual([]);
    expect(screen.queryByRole('region', { name: 'Compare tools' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Catalog' }));
  });
});

describe('comparison dialog', () => {
  const open = async (...titles) => {
    await pick(...titles);
    fireEvent.click(screen.getByRole('button', { name: `Compare ${titles.length} tools` }));
    return screen.findByRole('dialog');
  };

  it('fetches every selected tool on opening and compares base deposit, maximum loan and pickup', async () => {
    renderCatalog();
    const dialog = await open('Compact drill', 'Brushless drill');
    await within(dialog).findByText('Brushless drill');
    expect(getItem.mock.calls.map(([id]) => id).sort()).toEqual([ID.a, ID.b]);
    const table = within(dialog).getByRole('table');
    expect(within(table).getByText(money(350))).toBeTruthy();
    expect(within(table).getByText(money(500))).toBeTruthy();
    expect(within(table).getByText('2 days')).toBeTruthy();
    expect(within(table).getByText('7 days')).toBeTruthy();
    expect(within(table).getByText('Dokki')).toBeTruthy();
    expect(within(table).getByText('Maadi')).toBeTruthy();
    expect(within(table).getByRole('rowheader', { name: /Base deposit/ }).textContent).toMatch(/Before checkout adjustments/);
  });

  it('shows "No limit" and "Not provided" when a tool has no rules or pickup', async () => {
    renderCatalog();
    const dialog = await open('Folding ladder', 'Orbital sander');
    await within(dialog).findByText('Orbital sander');
    expect(within(dialog).getByText('No limit')).toBeTruthy();
    expect(within(dialog).getByText('Not provided')).toBeTruthy();
    expect(within(dialog).getByText('1 day')).toBeTruthy();
  });

  it('an archived tool keeps its column, says why, and can be removed without losing the other columns', async () => {
    getItem.mockImplementation((id) => (id === ID.b
      ? Promise.reject(Object.assign(new Error('Item not found'), { response: { status: 404 } }))
      : Promise.resolve({ item: TOOLS[id] })));
    renderCatalog();
    const dialog = await open('Compact drill', 'Brushless drill');
    await within(dialog).findByText('This tool is no longer listed.');
    expect(await within(dialog).findByText('Compact drill')).toBeTruthy();
    expect(await within(dialog).findByText(money(350))).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove this tool from comparison' }));
    expect(savedIds()).toEqual([ID.a]);
    expect(within(dialog).queryByText('This tool is no longer listed.')).toBeNull();
    expect(within(dialog).getByText('Compact drill')).toBeTruthy();
    expect(within(dialog).getByText(money(350))).toBeTruthy();
    expect(within(dialog).getByText(/at least one more tool/)).toBeTruthy();
    expect(getItem).toHaveBeenCalledTimes(2); // removing never refetches the others
  });

  it('removes a tool in place and unticks it in the catalog', async () => {
    renderCatalog();
    const dialog = await open('Compact drill', 'Brushless drill');
    await within(dialog).findByText('Compact drill');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove Compact drill from comparison' }));
    expect(savedIds()).toEqual([ID.b]);
    expect(within(dialog).getByText('Brushless drill')).toBeTruthy();
    expect((await box('Compact drill')).checked).toBe(false);
  });

  it('View tool carries the catalog dates into start and end', async () => {
    renderCatalog('/catalog?from=2030-12-10&to=2030-12-13');
    const dialog = await open('Compact drill', 'Brushless drill');
    const link = await within(dialog).findByRole('link', { name: 'View Compact drill' });
    expect(link.getAttribute('href')).toBe(`/catalog/${ID.a}?start=2030-12-10&end=2030-12-13`);
  });

  it('View tool links to the plain item page when no dates are chosen', async () => {
    renderCatalog();
    const dialog = await open('Compact drill', 'Brushless drill');
    const link = await within(dialog).findByRole('link', { name: 'View Brushless drill' });
    expect(link.getAttribute('href')).toBe(`/catalog/${ID.b}`);
  });

  it('returns keyboard focus to the bar when the dialog closes', async () => {
    renderCatalog();
    const dialog = await open('Compact drill', 'Brushless drill');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close comparison' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Compare 2 tools' }));
  });

  it('Escape closes the dialog and keeps the selection', async () => {
    renderCatalog();
    const dialog = await open('Compact drill', 'Brushless drill');
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(savedIds()).toEqual([ID.a, ID.b]);
  });
});

it('returns focus to the catalog when the bar is gone and the remaining tool is filtered out', async () => {
  listItems.mockImplementation(async ({ q }) => {
    const matches = q ? listing.filter((item) => item.title.includes(q)) : listing;
    return { items: matches, total: matches.length, page: 1, pages: 1 };
  });
  renderCatalog();
  await pick('Compact drill', 'Brushless drill');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Brushless' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Compare Compact drill' })).toBeNull());
  await box('Brushless drill');

  fireEvent.click(screen.getByRole('button', { name: 'Compare 2 tools' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(await within(dialog).findByRole('button', { name: 'Remove Brushless drill from comparison' }));
  expect(savedIds()).toEqual([ID.a]);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close comparison' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Catalog' }));
});
