import { describe, expect, it } from 'vitest';
import {
  defaultStationForCategoryName,
  demoKotTickets,
  formatKotItemQty,
  kotStationLabel,
  kotTypeBanner,
  normalizeKotStation,
  normalizeKotSlipWidth,
  pickKotPrinter,
} from '@/lib/kot';
import { buildThermalKotJob } from '@/lib/print-bridge';
import type { PrinterSummary } from '@/lib/db/printers';

function makePrinter(overrides: Partial<PrinterSummary>): PrinterSummary {
  return {
    id: 'p-1',
    name: 'Printer',
    role: 'kitchen',
    printerType: 'thermal',
    connectionType: 'windows_bridge',
    paperWidth: '80mm',
    bridgePrinterName: 'Epson TM-T82',
    networkHost: null,
    networkPort: null,
    isDefault: false,
    autoPrintOnClose: false,
    stationKey: null,
    autoPrintKot: false,
    status: 'connected',
    lastError: null,
    lastSeenAt: null,
    ...overrides,
  };
}

describe('lib/kot', () => {
  it('normalizes station keys safely to kitchen fallback', () => {
    expect(normalizeKotStation('TANDOOR')).toBe('tandoor');
    expect(normalizeKotStation('bar')).toBe('bar');
    expect(normalizeKotStation('unknown')).toBe('kitchen');
    expect(normalizeKotStation(null)).toBe('kitchen');
    expect(kotStationLabel('tandoor')).toBe('Tandoor');
  });

  it('guesses sensible default stations from category names', () => {
    expect(defaultStationForCategoryName('Tandoor & Kebabs')).toBe('tandoor');
    expect(defaultStationForCategoryName('Indian Breads')).toBe('tandoor');
    expect(defaultStationForCategoryName('Cocktails & Bar')).toBe('bar');
    expect(defaultStationForCategoryName('Cold Drinks & Shakes')).toBe('beverages');
    expect(defaultStationForCategoryName('Desserts')).toBe('desserts');
    expect(defaultStationForCategoryName('Main Course')).toBe('kitchen');
  });

  it('formats quantities for new, addon, modified, and void tickets', () => {
    expect(formatKotItemQty(2, 'new')).toBe('2x');
    expect(formatKotItemQty(1, 'addon')).toBe('1x');
    expect(formatKotItemQty(2, 'modified')).toBe('+2x');
    expect(formatKotItemQty(-1, 'modified')).toBe('-1x');
    expect(formatKotItemQty(-3, 'void')).toContain('3x');
    expect(kotTypeBanner('void')).toBe('CANCEL KOT');
  });

  it('routes KOTs to exact station thermal printer before catch-all and ignores A4', () => {
    const a4 = makePrinter({ id: 'a4', printerType: 'a4', paperWidth: 'a4', stationKey: 'bar' });
    const catchAll = makePrinter({ id: 'all', role: 'counter', isDefault: true, stationKey: null, autoPrintKot: true });
    const kitchenCatchAll = makePrinter({ id: 'k-all', role: 'kitchen', stationKey: null, autoPrintKot: true });
    const barManual = makePrinter({ id: 'bar-m', role: 'bar', stationKey: 'bar', autoPrintKot: false });
    const barAuto = makePrinter({ id: 'bar-a', role: 'bar', stationKey: 'bar', autoPrintKot: true });

    expect(pickKotPrinter([a4], 'bar')).toBeNull();
    expect(pickKotPrinter([a4, catchAll, kitchenCatchAll, barManual], 'bar')?.id).toBe('bar-m');
    expect(pickKotPrinter([a4, catchAll, kitchenCatchAll, barManual], 'tandoor')?.id).toBe('k-all');
    expect(pickKotPrinter([a4, catchAll, barManual], 'bar', { autoOnly: true })?.id).toBe('all');
    expect(pickKotPrinter([a4, catchAll, barManual, barAuto], 'bar', { autoOnly: true })?.id).toBe('bar-a');
  });

  it('accepts only a loaded slip width and falls back to the 80mm default', () => {
    expect(normalizeKotSlipWidth('58')).toBe(58);
    expect(normalizeKotSlipWidth('80')).toBe(80);
    expect(normalizeKotSlipWidth(80)).toBe(80);
    expect(normalizeKotSlipWidth('76')).toBe(80);
    expect(normalizeKotSlipWidth('')).toBe(80);
    expect(normalizeKotSlipWidth(undefined)).toBe(80);
  });

  it('builds a zero-price thermal KOT job with idempotency key and reprint flag', () => {
    const sample = demoKotTickets()[0];
    const first = buildThermalKotJob({ ...sample, printCount: 0 }, { widthMm: 58 });
    expect(first.widthMm).toBe(58);
    expect(first.copyNumber).toBe(1);
    expect(first.isReprint).toBe(false);
    expect(first.idempotencyKey).toBe(`kot:${sample.id}:copy-1`);

    const reprint = buildThermalKotJob({ ...sample, printCount: 2 });
    expect(reprint.widthMm).toBe(80);
    expect(reprint.copyNumber).toBe(3);
    expect(reprint.isReprint).toBe(true);
    expect(JSON.stringify(reprint)).not.toMatch(/price|paise|tax|gst|total/i);
  });
});
