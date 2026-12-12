import type { Metadata } from 'next';
import Link from 'next/link';
import { SignInPrompt } from '@/components/SignInPrompt';
import { KotSlipPrintView } from '@/components/screens/KotSlipPrintView';
import { btn } from '@/components/owner/chrome';
import { getKotPrintPageData } from '@/lib/db/kot';
import { normalizeKotSlipWidth, pickKotPrinter, type KotSlipWidth } from '@/lib/kot';

export const metadata: Metadata = {
  title: 'KOT · AutoDine',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function KotPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ scope?: string; width?: string; auto?: string; ticket?: string | string[] }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const scope = query.scope === 'order' ? 'order' : 'ticket';
  const width = normalizeKotSlipWidth(query.width);
  const autoPrint = query.auto === '1';
  const ticketIds =
    query.ticket === undefined
      ? undefined
      : Array.isArray(query.ticket)
        ? query.ticket
        : [query.ticket];

  const data = await getKotPrintPageData(id, scope, { ticketIds });
  const ticketWidths = Object.fromEntries(
    data.tickets.map((ticket) => [
      ticket.id,
      pickKotPrinter(data.printers, ticket.stationKey)?.paperWidth === '58mm' ? 58 : 80,
    ]),
  ) as Record<string, KotSlipWidth>;

  if (data.blocked === 'signed-out' || data.blocked === 'no-membership') {
    return (
      <div data-surface="owner" className="min-h-dvh bg-paper-deep p-6">
        <div className="mx-auto max-w-md">
          <SignInPrompt
            reason={data.blocked}
            screen="KOT"
          />
        </div>
      </div>
    );
  }

  if (data.blocked === 'forbidden') {
    return (
      <div data-surface="owner" className="min-h-dvh bg-paper-deep p-6 text-gink">
        <div className="mx-auto max-w-md rounded-[var(--p-r-card)] border border-hair bg-paper p-5 text-center">
          <p className="m-0 text-[13.5px] font-medium">Access denied</p>
          <div className="mt-4">
            <Link href="/kitchen" className={btn('ghost', 'sm')}>
              Kitchen
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <KotSlipPrintView
      tickets={data.tickets}
      initialWidth={width}
      autoPrint={autoPrint && !data.printerUnavailable}
      live={data.live}
      failed={data.failed}
      ticketWidths={data.live && !data.printerUnavailable ? ticketWidths : {}}
      usePrinterWidths={data.live && query.width === undefined && !data.printerUnavailable}
      printerSettingsUnavailable={Boolean(data.printerUnavailable)}
    />
  );
}
