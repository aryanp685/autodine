import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { KotSlipPrintView } from '@/components/screens/KotSlipPrintView';
import { demoKotTickets } from '@/lib/kot';

describe('KotSlipPrintView', () => {
  it('renders station-split slips with page breaks, reprint stamp, and zero prices', () => {
    const tickets = demoKotTickets();
    const html = renderToStaticMarkup(
      <KotSlipPrintView tickets={tickets} initialWidth={80} live={false} />,
    );

    expect(html).toContain('NEW KOT');
    expect(html).toContain('[Kitchen]');
    expect(html).toContain('[Tandoor]');
    expect(html).toContain('[Beverages]');
    expect(html).toContain('ADD-ON KOT');
    expect(html).toContain('*** REPRINT #2 ***');
    expect(html).toContain('break-after-page');
    // Strictly zero prices, GST, or payment references on a KOT
    expect(html).not.toContain('₹');
    expect(html).not.toMatch(/CGST|SGST|GSTIN|Grand Total/i);
  });

  it('supports 58mm narrow thermal layout and modified REMOVE lines', () => {
    const base = demoKotTickets()[0];
    const html = renderToStaticMarkup(
      <KotSlipPrintView
        initialWidth={58}
        live={false}
        tickets={[
          {
            ...base,
            id: 'mod-1',
            kotCode: 'KOT-009',
            ticketType: 'modified',
            printCount: 0,
            items: [
              { id: '1', name: 'Garlic Naan', variant: null, addons: [], isVeg: true, qtyDelta: 2 },
              { id: '2', name: 'Dal Tadka', variant: 'Half', addons: [], isVeg: true, qtyDelta: -1 },
            ],
          },
        ]}
      />,
    );

    expect(html).toContain('w-[58mm]');
    expect(html).toContain('print:w-[58mm]');
    expect(html).not.toContain('print:w-full');
    expect(html).toContain('MODIFIED KOT');
    expect(html).toContain('+2x');
    expect(html).toContain('-1x');
    expect(html).toContain('(REMOVE)');
    expect(html).not.toContain('REPRINT');
  });

  it('uses each paired printer width when a browser batch contains mixed stations', () => {
    const [first, second] = demoKotTickets();
    const html = renderToStaticMarkup(
      <KotSlipPrintView
        tickets={[first, second]}
        ticketWidths={{ [first.id]: 58, [second.id]: 80 }}
        usePrinterWidths
        live={false}
      />,
    );

    expect(html).toContain('Printer sizes');
    expect(html).toContain('w-[58mm]');
    expect(html).toContain('w-[80mm]');
  });

  it('does not infer paper width from an unavailable printer configuration', () => {
    const html = renderToStaticMarkup(
      <KotSlipPrintView
        tickets={[demoKotTickets()[0]]}
        printerSettingsUnavailable
        live
      />,
    );

    expect(html).toContain('Saved printer settings could not be read');
    expect(html).toContain('Select 58 mm or 80 mm before printing');
    expect(html).toContain('automatic printing is paused');
  });

  it('does not present a failed database read as a missing KOT or allow printing', () => {
    const html = renderToStaticMarkup(
      <KotSlipPrintView tickets={[]} failed live />,
    );

    expect(html).toContain('Could not load this KOT');
    expect(html).toContain('Ticket lines could not be verified, so no slip was printed');
    expect(html).toContain('Try again');
    expect(html).not.toContain('KOT not found');
  });
});
