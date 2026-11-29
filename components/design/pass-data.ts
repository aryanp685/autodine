/**
 * Sample service data for the Pass Control design preview.
 *
 * Every figure here is synthetic. The preview route exists so the approved
 * direction can be judged on a real composition before any live screen is
 * restyled; it never reads a database and never writes one.
 */

export type TableState = 'occupied' | 'bill' | 'free' | 'cleaning';
export type Stage = 'new' | 'prep' | 'ready';

export interface PreviewTable {
  id: string;
  seats: number;
  state: TableState;
  /** Minutes the sitting has been open, for occupied/bill tables. */
  openFor: number;
  items: number;
  amount: number;
  guest: string;
}

export interface PreviewTicket {
  id: string;
  table: string;
  stage: Stage;
  placed: number;
  target: number;
  lines: { qty: number; name: string }[];
  note?: string;
}

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrExact = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Display only: preview figures are whole rupees already. */
export function rupees(amount: number): string {
  return inr.format(amount);
}

export function rupeesExact(amount: number): string {
  return inrExact.format(amount);
}

export const service = {
  outlet: 'Kalyani Kitchen',
  area: 'Indiranagar, Bengaluru',
  date: 'Fri 28 Nov',
  sitting: 'Friday dinner',
  stats: [
    { label: 'Sales today', value: rupees(42850), foot: '+12% vs last Friday', tone: 'live' as const },
    { label: 'GST collected', value: rupees(2041), foot: '5% · tax-inclusive bills', tone: 'quiet' as const },
    { label: 'Open tables', value: '6 of 18', foot: '2 waiting for the bill', tone: 'quiet' as const },
    { label: 'Kitchen queue', value: '4 tickets', foot: 'oldest waiting 11 min', tone: 'prep' as const },
  ],
};

export const tables: PreviewTable[] = [
  { id: '04', seats: 2, state: 'occupied', openFor: 18, items: 2, amount: 640, guest: 'Walk-in' },
  { id: '07', seats: 4, state: 'bill', openFor: 46, items: 3, amount: 1240, guest: 'R. Menon' },
  { id: '09', seats: 2, state: 'free', openFor: 0, items: 0, amount: 0, guest: '—' },
  { id: '11', seats: 4, state: 'cleaning', openFor: 0, items: 0, amount: 0, guest: '—' },
  { id: '12', seats: 2, state: 'occupied', openFor: 7, items: 1, amount: 320, guest: 'QR guest' },
  { id: '14', seats: 6, state: 'free', openFor: 0, items: 0, amount: 0, guest: '—' },
  { id: '16', seats: 4, state: 'occupied', openFor: 33, items: 4, amount: 1980, guest: 'S. Iyer' },
  { id: '18', seats: 2, state: 'bill', openFor: 52, items: 2, amount: 760, guest: 'QR guest' },
  { id: '21', seats: 4, state: 'free', openFor: 0, items: 0, amount: 0, guest: '—' },
  { id: '22', seats: 4, state: 'free', openFor: 0, items: 0, amount: 0, guest: '—' },
  { id: '23', seats: 2, state: 'cleaning', openFor: 0, items: 0, amount: 0, guest: '—' },
  { id: '24', seats: 6, state: 'free', openFor: 0, items: 0, amount: 0, guest: '—' },
];

export const liveOrders = [
  {
    table: '07',
    guests: 4,
    items: 'Paneer butter masala · 2 · Garlic naan · 4 · Jeera rice · 1',
    amount: 1240,
    stage: 'ready' as Stage,
    wait: '3 min ready',
    bill: true,
  },
  {
    table: '16',
    guests: 4,
    items: 'Mutton biryani · 2 · Raita · 2 · Filter coffee · 4',
    amount: 1980,
    stage: 'prep' as Stage,
    wait: 'in prep 9 min',
    bill: false,
  },
  {
    table: '04',
    guests: 2,
    items: 'Masala dosa · 2 · Filter coffee · 2',
    amount: 640,
    stage: 'prep' as Stage,
    wait: 'in prep 4 min',
    bill: false,
  },
  {
    table: '12',
    guests: 2,
    items: 'Ghee roast · 1',
    amount: 320,
    stage: 'new' as Stage,
    wait: 'waiting 1 min',
    bill: false,
  },
];

export const kitchenQueue: PreviewTicket[] = [
  {
    id: '#0412',
    table: '07',
    stage: 'ready',
    placed: 11,
    target: 9,
    lines: [
      { qty: 2, name: 'Paneer butter masala' },
      { qty: 4, name: 'Garlic naan' },
      { qty: 1, name: 'Jeera rice' },
    ],
  },
  {
    id: '#0413',
    table: '16',
    stage: 'prep',
    placed: 9,
    target: 12,
    lines: [
      { qty: 2, name: 'Mutton biryani' },
      { qty: 2, name: 'Raita' },
      { qty: 4, name: 'Filter coffee' },
    ],
    note: 'One biryani less spicy',
  },
  {
    id: '#0414',
    table: '04',
    stage: 'prep',
    placed: 4,
    target: 10,
    lines: [
      { qty: 2, name: 'Masala dosa' },
      { qty: 2, name: 'Filter coffee' },
    ],
  },
  {
    id: '#0415',
    table: '12',
    stage: 'new',
    placed: 1,
    target: 8,
    lines: [{ qty: 1, name: 'Ghee roast' }],
  },
];

export const bill = {
  number: 'AD/2026/0412',
  table: '07',
  guests: 4,
  cashier: 'Anita K.',
  issued: '28 Nov 2026 · 8:42 pm',
  lines: [
    { qty: 2, name: 'Paneer butter masala', amount: 520 },
    { qty: 4, name: 'Garlic naan', amount: 320 },
    { qty: 1, name: 'Jeera rice', amount: 220 },
    { qty: 2, name: 'Masala chai', amount: 180 },
  ],
  /** Menu prices are tax-inclusive; tax is extracted once at document level. */
  taxable: 1180.95,
  cgst: 29.52,
  sgst: 29.53,
  total: 1240,
  roundOff: 0,
  payments: [
    { mode: 'UPI', amount: 700 },
    { mode: 'Cash', amount: 540 },
  ],
};

export const menu = [
  { name: 'Ghee roast dosa', price: 220, veg: true },
  { name: 'Paneer butter masala', price: 260, veg: true },
  { name: 'Mutton biryani', price: 420, veg: false },
  { name: 'Filter coffee', price: 90, veg: true },
];

/* --------------------------------------------------------------- url state
 *
 * The preview keeps its demo state in the query string, so every control is a
 * real link that is rendered on the server. Nothing goes dead while React is
 * still hydrating, and a screenshot of any URL shows the same thing twice.
 */

export function listOf(raw?: string): string[] {
  return raw ? raw.split(',').filter(Boolean) : [];
}

export function kitchenState(readyRaw?: string, doneRaw?: string): PreviewTicket[] {
  const ready = new Set(listOf(readyRaw));
  const done = new Set(listOf(doneRaw));
  return kitchenQueue
    .filter((ticket) => !done.has(ticket.id))
    .map((ticket) => (ready.has(ticket.id) ? { ...ticket, stage: 'ready' as Stage } : ticket));
}

export function kitchenHref(ticket: PreviewTicket, readyRaw?: string, doneRaw?: string): string {
  const ready = listOf(readyRaw).filter((id) => id !== ticket.id);
  const done = listOf(doneRaw).filter((id) => id !== ticket.id);
  if (ticket.stage === 'ready') done.push(ticket.id);
  else ready.push(ticket.id);
  const params = new URLSearchParams({ view: 'kitchen' });
  if (ready.length) params.set('ready', ready.join(','));
  if (done.length) params.set('done', done.join(','));
  return `/design?${params.toString()}`;
}

export const DEFAULT_CART: Record<number, number> = { 0: 1 };

export function parseCart(raw?: string): Record<number, number> {
  if (raw === undefined) return { ...DEFAULT_CART };
  const cart: Record<number, number> = {};
  for (const part of listOf(raw)) {
    const [indexRaw, qtyRaw] = part.split(':');
    const index = Number(indexRaw);
    const qty = Number(qtyRaw);
    if (!menu[index] || !Number.isInteger(qty) || qty < 1 || qty > 20) continue;
    cart[index] = qty;
  }
  return cart;
}

export function cartHref(cart: Record<number, number>): string {
  const entries = Object.entries(cart).filter(([, qty]) => qty > 0);
  if (entries.length === 0) return '/design?view=guest&cart=';
  return `/design?view=guest&cart=${entries.map(([index, qty]) => `${index}:${qty}`).join(',')}`;
}

export function cartTotal(cart: Record<number, number>): number {
  return menu.reduce((sum, item, index) => sum + item.price * (cart[index] ?? 0), 0);
}
