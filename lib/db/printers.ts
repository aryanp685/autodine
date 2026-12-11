import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/db/database';
import type { RestaurantPrinter } from '@/lib/db/types';

export type PrinterSummary = {
  id: string;
  name: string;
  role: 'counter' | 'office' | 'bar' | 'kitchen' | 'other';
  printerType: 'thermal' | 'a4';
  connectionType: 'windows_bridge' | 'network_tcp' | 'browser_os';
  paperWidth: '58mm' | '80mm' | 'a4';
  bridgePrinterName: string | null;
  networkHost: string | null;
  networkPort: number | null;
  isDefault: boolean;
  autoPrintOnClose: boolean;
  stationKey: 'kitchen' | 'tandoor' | 'bar' | 'beverages' | 'desserts' | 'counter' | null;
  autoPrintKot: boolean;
  status: 'connected' | 'offline' | 'untested';
  lastSeenAt: string | null;
  lastError: string | null;
};

export function toPrinterSummary(row: RestaurantPrinter): PrinterSummary {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    printerType: row.printer_type,
    connectionType: row.connection_type,
    paperWidth: row.paper_width,
    bridgePrinterName: row.bridge_printer_name,
    networkHost: row.network_host,
    networkPort: row.network_port,
    isDefault: row.is_default,
    autoPrintOnClose: row.auto_print_on_close,
    stationKey: row.station_key ?? null,
    autoPrintKot: Boolean(row.auto_print_kot),
    status: row.status,
    lastSeenAt: row.last_seen_at,
    lastError: row.last_error,
  };
}

export type PrinterLoadState = {
  printers: PrinterSummary[];
  /** Present when the settings screen cannot safely claim the list is empty. */
  unavailable?: string;
};

const BASE_PRINTER_COLUMNS =
  'id, restaurant_id, name, role, printer_type, connection_type, paper_width, bridge_printer_name, network_host, network_port, is_default, auto_print_on_close, status, last_seen_at, last_error, created_at, updated_at';

function printerReadMessage(code?: string): string {
  return code === '42P01' || code === '42703' || code === 'PGRST204' || code === 'PGRST205'
    ? 'Printer settings need a database update that has not been applied here yet. No saved printers are shown.'
    : 'Saved printers could not be loaded. Refresh Settings before adding or changing a printer.';
}

/**
 * Settings needs to distinguish a confirmed empty list from a failed read: if
 * the latter looked empty, a manager could add a duplicate or replace a saved
 * printer without seeing the current configuration.
 */
export async function loadRestaurantPrinterState(
  supabase: SupabaseClient<Database>,
  restaurantId: string,
): Promise<PrinterLoadState> {
  try {
    const { data, error } = await supabase
      .from('restaurant_printers')
      .select(`${BASE_PRINTER_COLUMNS}, station_key, auto_print_kot`)
      .eq('restaurant_id', restaurantId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: true });

    if (!error && data) return { printers: (data as RestaurantPrinter[]).map(toPrinterSummary) };

    // Older databases may have the base device registry but not the newer KOT
    // station columns. Retry only that schema mismatch, not arbitrary outages.
    if (error?.code === '42703' || error?.code === 'PGRST204') {
      const fallback = await supabase
        .from('restaurant_printers')
        .select(BASE_PRINTER_COLUMNS)
        .eq('restaurant_id', restaurantId)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true });
      if (!fallback.error && fallback.data) {
        return { printers: (fallback.data as RestaurantPrinter[]).map(toPrinterSummary) };
      }
      console.error('[settings] printer fallback read failed', fallback.error?.code ?? 'unknown');
      return { printers: [], unavailable: printerReadMessage(fallback.error?.code ?? error.code) };
    }

    console.error('[settings] printer read failed', error?.code ?? 'unknown');
    return { printers: [], unavailable: printerReadMessage(error?.code) };
  } catch {
    console.error('[settings] printer read failed unexpectedly');
    return {
      printers: [],
      unavailable: 'Saved printers could not be loaded. Refresh Settings before adding or changing a printer.',
    };
  }
}

/**
 * Non-Settings screens treat printers as optional so an older deployment can
 * still display bills and tickets. Settings uses `loadRestaurantPrinterState`
 * above because it must not present an unreadable list as an empty one.
 */
export async function loadRestaurantPrinters(
  supabase: SupabaseClient<Database>,
  restaurantId: string,
): Promise<PrinterSummary[]> {
  return (await loadRestaurantPrinterState(supabase, restaurantId)).printers;
}
