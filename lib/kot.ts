import type { PrinterSummary } from '@/lib/db/printers';

export const KOT_STATIONS = [
  { key: 'kitchen', label: 'Kitchen' },
  { key: 'tandoor', label: 'Tandoor' },
  { key: 'bar', label: 'Bar' },
  { key: 'beverages', label: 'Beverages' },
  { key: 'desserts', label: 'Desserts' },
  { key: 'counter', label: 'Counter' },
] as const;

export type KotStationKey = (typeof KOT_STATIONS)[number]['key'];

export type KotTicketType = 'new' | 'addon' | 'modified' | 'void';

export type KotAutoPrintStatus = 'pending' | 'claimed' | 'printed' | 'failed' | 'skipped';

export type KotPrintChannel = 'bridge_auto' | 'bridge_manual' | 'browser';

/** Per-poll payload batch size; eligible tickets beyond it remain queued for the next poll. */
export const KOT_PENDING_AUTO_PRINT_BATCH_LIMIT = 25;
/** Bounded Recent-board window; older tickets remain reachable from their order. */
export const KOT_RECENT_TICKET_LIMIT = 120;

const STATION_SET = new Set<string>(KOT_STATIONS.map((s) => s.key));

const STATION_LABELS: Record<KotStationKey, string> = {
  kitchen: 'Kitchen',
  tandoor: 'Tandoor',
  bar: 'Bar',
  beverages: 'Beverages',
  desserts: 'Desserts',
  counter: 'Counter',
};

export function isKotStationKey(value: unknown): value is KotStationKey {
  return typeof value === 'string' && STATION_SET.has(value);
}

export function normalizeKotStation(value: unknown): KotStationKey {
  if (typeof value === 'string') {
    const cleaned = value.trim().toLowerCase();
    if (STATION_SET.has(cleaned)) return cleaned as KotStationKey;
  }
  return 'kitchen';
}

export function kotStationLabel(station: string | null | undefined): string {
  return STATION_LABELS[normalizeKotStation(station)];
}

/** The thermal slip widths the counter keeps loaded. */
export const KOT_SLIP_WIDTHS = [58, 80] as const;
export type KotSlipWidth = (typeof KOT_SLIP_WIDTHS)[number];

export function isKotSlipWidth(value: unknown): value is KotSlipWidth {
  const width = Number(value);
  return (KOT_SLIP_WIDTHS as readonly number[]).includes(width);
}

/** Anything that is not one of the loaded widths prints at the default 80mm. */
export function normalizeKotSlipWidth(value: unknown): KotSlipWidth {
  return isKotSlipWidth(value) ? (Number(value) as KotSlipWidth) : 80;
}

export function defaultStationForCategoryName(name: string): KotStationKey {
  const n = name.trim().toLowerCase();
  if (/\b(bar|cocktail|cocktails|mocktail|mocktails|liquor|beer|wine|spirits|whisky|whiskey|vodka|rum|gin)\b/.test(n)) {
    return 'bar';
  }
  if (/\b(drink|drinks|beverage|beverages|tea|chai|coffee|juice|juices|shake|shakes|lassi|cooler|coolers|soda)\b/.test(n)) {
    return 'beverages';
  }
  if (/\b(bread|breads|roti|naan|paratha|kulcha|tandoor|tandoori|kebab|kebabs|kabab|tikka)\b/.test(n)) {
    return 'tandoor';
  }
  if (/\b(dessert|desserts|sweet|sweets|mithai|ice cream|cake|cakes|pastry|pastries|bakery)\b/.test(n)) {
    return 'desserts';
  }
  return 'kitchen';
}

export function kotTypeLabel(type: KotTicketType): string {
  switch (type) {
    case 'addon':
      return 'ADD-ON';
    case 'modified':
      return 'MODIFIED';
    case 'void':
      return 'CANCEL';
    default:
      return 'NEW';
  }
}

export function kotTypeBanner(type: KotTicketType): string {
  switch (type) {
    case 'addon':
      return 'ADD-ON KOT';
    case 'modified':
      return 'MODIFIED KOT';
    case 'void':
      return 'CANCEL KOT';
    default:
      return 'NEW KOT';
  }
}

export function kotChannelLabel(channel: string | null | undefined): string {
  switch (channel) {
    case 'takeaway':
      return 'Takeaway';
    case 'delivery':
      return 'Delivery';
    default:
      return 'Dine-in';
  }
}

export type KotItemLine = {
  id: string;
  name: string;
  variant: string | null;
  addons: string[];
  isVeg: boolean | null;
  qtyDelta: number;
};

export type KotTicketSummary = {
  id: string;
  orderId: string;
  kotNumber: number;
  splitSuffix: string;
  kotCode: string;
  stationKey: KotStationKey;
  ticketType: KotTicketType;
  orderCode: string;
  tableLabel: string;
  orderChannel: string;
  customerNote: string | null;
  printCount: number;
  lastPrintedAt: string | null;
  lastPrinterName: string | null;
  autoPrintStatus: KotAutoPrintStatus;
  autoPrintError: string | null;
  createdAt: string;
  createdAtLabel: string;
  restaurantName: string;
  items: KotItemLine[];
};

export type KotCompactRef = {
  id: string;
  kotCode: string;
  stationKey: KotStationKey;
  ticketType: KotTicketType;
  printCount: number;
  autoPrintStatus: KotAutoPrintStatus;
};

/**
 * Resolve the best configured thermal printer for a station KOT.
 * Returns `null` when only Browser/OS printing is available or no printer fits.
 */
export function pickKotPrinter(
  printers: readonly PrinterSummary[],
  stationKey: KotStationKey,
  opts?: { autoOnly?: boolean },
): PrinterSummary | null {
  const candidates = printers.filter((p) => {
    if (p.printerType !== 'thermal') return false;
    if (opts?.autoOnly) {
      if (!p.autoPrintKot) return false;
      if (p.connectionType === 'browser_os') return false;
    }
    return true;
  });
  if (candidates.length === 0) return null;

  // 1. Exact station assignment
  const exact = candidates.find((p) => p.stationKey === stationKey);
  if (exact) return exact;

  // 2. Matching bar role when no explicit stationKey is bound
  if (stationKey === 'bar') {
    const barRole = candidates.find((p) => p.role === 'bar' && !p.stationKey);
    if (barRole) return barRole;
  }

  // 3. Catch-all kitchen printer (no explicit stationKey)
  const kitchenAny = candidates.find((p) => p.role === 'kitchen' && !p.stationKey);
  if (kitchenAny) return kitchenAny;

  // 4. Catch-all printer with autoPrintKot enabled (no station restriction)
  const catchAllAuto = candidates.find((p) => !p.stationKey && p.autoPrintKot);
  if (catchAllAuto) return catchAllAuto;

  // For auto-print, do NOT silently dump a Bar ticket onto a printer dedicated to Tandoor.
  if (opts?.autoOnly) return null;

  // 5. Manual print fallback: default thermal printer without another station lock, or any default thermal
  return (
    candidates.find((p) => !p.stationKey && p.isDefault) ??
    candidates.find((p) => !p.stationKey) ??
    candidates.find((p) => p.isDefault) ??
    candidates[0] ??
    null
  );
}

/** Format a single item line delta for thermal slips and plain text views. */
export function formatKotItemQty(qtyDelta: number, ticketType: KotTicketType): string {
  if (ticketType === 'void') return `${Math.abs(qtyDelta)}x`;
  if (ticketType === 'modified') {
    return qtyDelta > 0 ? `+${qtyDelta}x` : `${qtyDelta}x`;
  }
  return `${Math.abs(qtyDelta)}x`;
}

/** Deterministic demo KOT slips when Supabase is not configured (local/CI preview). */
export function demoKotTickets(): KotTicketSummary[] {
  const now = new Date();
  const iso = now.toISOString();
  return [
    {
      id: 'demo-kot-1',
      orderId: 'demo-ord-1',
      kotNumber: 1,
      splitSuffix: 'A',
      kotCode: 'KOT-001A',
      stationKey: 'kitchen',
      ticketType: 'new',
      orderCode: 'A-1047',
      tableLabel: 'Table 05',
      orderChannel: 'dine_in',
      customerNote: 'Less spicy',
      printCount: 1,
      lastPrintedAt: iso,
      lastPrinterName: 'Kitchen 80mm',
      autoPrintStatus: 'printed',
      autoPrintError: null,
      createdAt: iso,
      createdAtLabel: '13:42',
      restaurantName: 'The Urban Table',
      items: [
        { id: 'd1', name: 'Butter Chicken', variant: 'Full', addons: ['Extra butter'], isVeg: false, qtyDelta: 2 },
        { id: 'd2', name: 'Paneer Tikka', variant: null, addons: [], isVeg: true, qtyDelta: 1 },
      ],
    },
    {
      id: 'demo-kot-2',
      orderId: 'demo-ord-1',
      kotNumber: 1,
      splitSuffix: 'B',
      kotCode: 'KOT-001B',
      stationKey: 'tandoor',
      ticketType: 'new',
      orderCode: 'A-1047',
      tableLabel: 'Table 05',
      orderChannel: 'dine_in',
      customerNote: 'Less spicy',
      printCount: 0,
      lastPrintedAt: null,
      lastPrinterName: null,
      autoPrintStatus: 'pending',
      autoPrintError: null,
      createdAt: iso,
      createdAtLabel: '13:42',
      restaurantName: 'The Urban Table',
      items: [
        { id: 'd3', name: 'Garlic Naan', variant: null, addons: [], isVeg: true, qtyDelta: 4 },
      ],
    },
    {
      id: 'demo-kot-3',
      orderId: 'demo-ord-2',
      kotNumber: 2,
      splitSuffix: '',
      kotCode: 'KOT-002',
      stationKey: 'beverages',
      ticketType: 'addon',
      orderCode: 'A-1048',
      tableLabel: 'Table 02',
      orderChannel: 'dine_in',
      customerNote: null,
      printCount: 0,
      lastPrintedAt: null,
      lastPrinterName: null,
      autoPrintStatus: 'pending',
      autoPrintError: null,
      createdAt: iso,
      createdAtLabel: '13:49',
      restaurantName: 'The Urban Table',
      items: [
        { id: 'd4', name: 'Masala Chai', variant: null, addons: [], isVeg: true, qtyDelta: 2 },
      ],
    },
  ];
}
