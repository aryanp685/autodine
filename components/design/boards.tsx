import Link from 'next/link';
import {
  bill,
  cartHref,
  cartTotal,
  kitchenHref,
  kitchenState,
  menu,
  rupees,
  rupeesExact,
  tables,
  type PreviewTable,
  type PreviewTicket,
} from './pass-data';
import { ButtonLink, Chip, Eyebrow, Meter, Panel, PanelHead } from './ui';
import { FOCUS } from './style';

/* ------------------------------------------------------------------ tables */

const tableState = {
  occupied: { label: 'Occupied', tone: 'quiet' as const },
  bill: { label: 'Bill asked', tone: 'due' as const },
  free: { label: 'Free', tone: 'ready' as const },
  cleaning: { label: 'Cleaning', tone: 'prep' as const },
};

export function TablesBoard({ selected }: { selected: string }) {
  const table = tables.find((row) => row.id === selected) ?? tables[1];

  return (
    <div className="pc-enter grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <Panel>
        <PanelHead
          title="Floor plan"
          meta="12 of 18 tables shown · one open sitting per table"
          action={
            <div className="flex items-center gap-2">
              <Chip tone="due" dot>
                2 bills asked
              </Chip>
              <Chip tone="quiet">6 seated</Chip>
            </div>
          }
        />
        <ul className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 sm:p-5 lg:grid-cols-4">
          {tables.map((row) => {
            const meta = tableState[row.state];
            const active = row.id === table.id;
            return (
              <li key={row.id}>
                <Link
                  href={`/design?view=tables&table=${row.id}`}
                  role="button"
                  aria-label={`Table ${row.id}`}
                  aria-pressed={active}
                  prefetch={false}
                  className={`block w-full rounded-g border p-3 text-left transition-colors ${FOCUS} ${
                    active
                      ? 'border-[color:var(--p-accent)] bg-[color:var(--p-accent-wash)]'
                      : 'border-hair bg-card hover:bg-paper'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-semibold tabular-nums text-[color:var(--p-heading)]">
                      {row.id}
                    </span>
                    <span className="text-xs text-gink-46">{row.seats} seats</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <Chip tone={meta.tone}>{meta.label}</Chip>
                    {row.state === 'free' || row.state === 'cleaning' ? null : (
                      <span className="text-xs font-semibold tabular-nums text-gink">{rupees(row.amount)}</span>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </Panel>

      <DetailPanel table={table} />
    </div>
  );
}

function DetailPanel({ table }: { table: PreviewTable }) {
  const meta = tableState[table.state];
  const open = table.state === 'occupied' || table.state === 'bill';
  return (
    <Panel className="h-fit">
      <PanelHead
        title={`Table ${table.id}`}
        meta={`${table.seats} seats · ${table.guest}`}
        action={<Chip tone={meta.tone}>{meta.label}</Chip>}
      />
      <div className="space-y-4 p-4 sm:p-5">
        {open ? (
          <>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-gink-46">Sitting open</dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums text-[color:var(--p-heading)]">
                  {table.openFor} min
                </dd>
              </div>
              <div>
                <dt className="text-gink-46">Running bill</dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums text-[color:var(--p-heading)]">
                  {rupees(table.amount)}
                </dd>
              </div>
            </dl>
            <p className="rounded-g bg-paper px-3 py-2 text-xs text-gink-64">
              {table.items} items on the ticket. A new QR submission joins this sitting as its own ticket —
              nothing is merged.
            </p>
            <div className="flex flex-wrap gap-2">
              <ButtonLink href="/design?view=billing" variant="primary" size="sm">
                Open ticket
              </ButtonLink>
              <ButtonLink href="/design?view=billing" size="sm">
                {table.state === 'bill' ? 'Take payment' : 'Print bill'}
              </ButtonLink>
            </div>
            <ButtonLink href="/design?view=tables" size="sm" variant="ghost" className="w-full">
              Close sitting
            </ButtonLink>
          </>
        ) : table.state === 'free' ? (
          <>
            <p className="text-sm text-gink-64">
              Nothing open on this table. Seat a walk-in to start a sitting, or wait for a guest to scan the QR.
            </p>
            <ButtonLink href="/design?view=tables" variant="primary" size="sm" className="w-full">
              Seat a walk-in
            </ButtonLink>
            <ButtonLink href="/design?view=tables" size="sm" className="w-full">
              Refresh QR code
            </ButtonLink>
          </>
        ) : (
          <>
            <p className="text-sm text-gink-64">
              Cleaning in progress. The table stays closed until you mark it clean, so a scan cannot open a second
              sitting.
            </p>
            <ButtonLink href="/design?view=tables" variant="primary" size="sm" className="w-full">
              Mark clean
            </ButtonLink>
          </>
        )}
      </div>
    </Panel>
  );
}

/* ----------------------------------------------------------------- kitchen */

const columns: { stage: PreviewTicket['stage']; title: string; hint: string }[] = [
  { stage: 'new', title: 'New', hint: 'Not started' },
  { stage: 'prep', title: 'In prep', hint: 'Target 12 min' },
  { stage: 'ready', title: 'Ready', hint: 'Awaiting pickup' },
];

export function KitchenBoard({ ready, done }: { ready?: string; done?: string }) {
  const tickets = kitchenState(ready, done);
  const cleared = tickets.length === 0;

  return (
    <div className="pc-enter space-y-4">
      {cleared ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-g-lg border border-[color:var(--p-live)]/25 bg-[color:var(--p-live-soft)] px-4 py-3"
        >
          <p className="text-sm font-medium text-[color:var(--p-live)]">
            All tickets cleared — the pass is empty and the board is up to date.
          </p>
          <ButtonLink href="/design?view=kitchen" size="sm">
            Replay the queue
          </ButtonLink>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {columns.map((column) => {
          const rows = tickets.filter((ticket) => ticket.stage === column.stage);
          return (
            <Panel key={column.stage} className="flex min-h-64 flex-col">
              <PanelHead
                title={`${column.title} · ${rows.length}`}
                meta={column.hint}
                action={column.stage === 'ready' && rows.length > 0 ? <Chip tone="ready" dot>Pickup</Chip> : null}
              />
              {rows.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
                  <span
                    className="mb-3 grid size-10 place-items-center rounded-full border border-hair text-gink-46"
                    aria-hidden="true"
                  >
                    ✓
                  </span>
                  <p className="text-sm font-medium text-gink">
                    {column.stage === 'ready' ? 'Nothing waiting' : 'Nothing here yet'}
                  </p>
                  <p className="mt-1 max-w-[22ch] text-xs text-gink-46">
                    {column.stage === 'new'
                      ? 'A guest submission lands here in under a second.'
                      : column.stage === 'prep'
                        ? 'Tap “Start prep” on a new ticket to move it here.'
                        : 'Finished tickets appear here for pickup.'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-hair">
                  {rows.map((ticket) => {
                    const late = ticket.placed > ticket.target;
                    return (
                      <li key={ticket.id} className="px-4 py-3 sm:px-5">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-sm font-semibold text-gink">
                            {ticket.id} <span className="font-normal text-gink-46">· T{ticket.table}</span>
                          </p>
                          <span
                            className={`text-xs font-semibold tabular-nums ${
                              late ? 'text-[color:var(--p-due)]' : 'text-gink-46'
                            }`}
                          >
                            {ticket.placed} / {ticket.target} min
                          </span>
                        </div>
                        <ul className="mt-2 space-y-1">
                          {ticket.lines.map((line) => (
                            <li key={line.name} className="flex justify-between gap-3 text-sm text-gink">
                              <span className="truncate">
                                <span className="tabular-nums text-gink-46">{line.qty}×</span> {line.name}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {ticket.note ? (
                          <p className="mt-2 rounded-g bg-[color:var(--p-warn-soft)] px-2.5 py-1.5 text-xs text-[color:var(--p-warn)]">
                            Note: {ticket.note}
                          </p>
                        ) : null}
                        <div className="mt-2">
                          <Meter
                            value={(ticket.placed / ticket.target) * 100}
                            tone={late ? 'due' : ticket.stage === 'ready' ? 'live' : 'prep'}
                          />
                        </div>
                        <ButtonLink href={kitchenHref(ticket, ready, done)} size="sm" className="mt-3 w-full">
                          {ticket.stage === 'ready'
                            ? 'Picked up'
                            : ticket.stage === 'new'
                              ? 'Start prep'
                              : 'Mark ready'}
                        </ButtonLink>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          );
        })}
      </div>
      <p className="text-xs text-gink-46">
        Kitchen is screen-first with voice announcements. No paper KOT and no print button — that is a locked
        product decision, not a missing feature.
      </p>
    </div>
  );
}

/* ----------------------------------------------------------------- billing */

export function BillingBoard({ paid = false, error = false }: { paid?: boolean; error?: boolean }) {
  return (
    <div className="pc-enter grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <Panel>
        <PanelHead
          title={`Bill ${bill.number}`}
          meta={`Table ${bill.table} · ${bill.guests} guests · ${bill.issued}`}
          action={
            <Chip tone={paid ? 'ready' : 'quiet'} dot={paid}>
              {paid ? 'Paid' : 'Open'}
            </Chip>
          }
        />
        <div className="p-4 sm:p-5">
          <ul className="divide-y divide-hair text-sm">
            {bill.lines.map((line) => (
              <li key={line.name} className="flex items-baseline justify-between gap-4 py-2">
                <span className="text-gink">
                  <span className="tabular-nums text-gink-46">{line.qty}×</span> {line.name}
                </span>
                <span className="tabular-nums text-gink">{rupees(line.amount)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1.5 border-t border-hair pt-4 text-sm">
            <Row label="Taxable value" value={rupeesExact(bill.taxable)} />
            <Row label="CGST 2.5%" value={rupeesExact(bill.cgst)} />
            <Row label="SGST 2.5%" value={rupeesExact(bill.sgst)} />
            <div className="flex items-baseline justify-between border-t border-hair pt-3">
              <dt className="text-base font-semibold text-[color:var(--p-heading)]">Total</dt>
              <dd className="text-base font-semibold tabular-nums text-[color:var(--p-heading)]">
                {rupeesExact(bill.total)}
              </dd>
            </div>
          </dl>
          <p className="mt-3 rounded-g bg-paper px-3 py-2 text-xs text-gink-64">
            Menu prices are tax-inclusive. Tax is extracted once at document level, never per line, and never
            recalculated after issue.
          </p>

          {error ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-g border border-[color:var(--p-due)]/25 bg-[color:var(--p-due-soft)] px-3 py-2.5"
            >
              <p className="text-xs font-medium text-[color:var(--p-due)]">
                Payment was not recorded — the cash drawer is offline. Nothing was charged.
              </p>
              <ButtonLink href="/design?view=billing" size="sm">
                Try again
              </ButtonLink>
            </div>
          ) : null}

          {paid ? (
            <div
              role="status"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-g border border-[color:var(--p-live)]/25 bg-[color:var(--p-live-soft)] px-3 py-2.5"
            >
              <p className="text-xs font-medium text-[color:var(--p-live)]">
                {rupeesExact(bill.total)} settled · UPI ₹700 + Cash ₹540. Bill is final.
              </p>
              <ButtonLink href="/design?view=billing&paid=1" size="sm">
                Reprint duplicate
              </ButtonLink>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink href="/design?view=billing&paid=1" variant="primary">
                Take payment
              </ButtonLink>
              <ButtonLink href="/design?view=billing&error=1">Split payment</ButtonLink>
              <ButtonLink href="/design?view=billing" variant="ghost">
                Download PDF
              </ButtonLink>
            </div>
          )}
        </div>
      </Panel>

      <div className="space-y-4">
        <Panel>
          <PanelHead title="Payment ledger" meta="Split and partial counter payments" />
          <ul className="divide-y divide-hair text-sm">
            {bill.payments.map((payment) => (
              <li key={payment.mode} className="flex items-center justify-between px-4 py-2.5 sm:px-5">
                <span className="text-gink">{payment.mode}</span>
                <span className="tabular-nums text-gink">{rupees(payment.amount)}</span>
              </li>
            ))}
            <li className="flex items-center justify-between px-4 py-2.5 text-xs text-gink-46 sm:px-5">
              <span>Balance due</span>
              <span className="tabular-nums">{paid ? rupees(0) : rupees(0)}</span>
            </li>
          </ul>
        </Panel>
        <Panel>
          <PanelHead title="Tax treatment" meta="Regular GST · 5% · no ITC" />
          <div className="space-y-2 p-4 text-xs leading-relaxed text-gink-64 sm:p-5">
            <p>
              Place of supply is the outlet&rsquo;s state, so the bill splits CGST and SGST. IGST never applies to
              restaurant service.
            </p>
            <p>B2B buyer details appear only on a Regular GST tax invoice — this bill is B2C, so none are captured.</p>
            <p>Issued bills are immutable. Only the audited void transition can change one.</p>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between">
      <dt className="text-gink-64">{label}</dt>
      <dd className="tabular-nums text-gink">{value}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------- guest */

export function GuestBoard({ cart }: { cart: Record<number, number> }) {
  const total = cartTotal(cart);

  return (
    <div className="pc-enter grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="max-w-lg">
        <Eyebrow>Guest ordering · Table 12</Eyebrow>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.01em] text-[color:var(--p-heading)]">
          The guest sees the same calm room
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-gink-64">
          A QR scan opens the menu for this table only. The order is sent to the kitchen, a new ticket joins the
          open sitting, and the guest pays at the counter — there is no online payment step anywhere.
        </p>
        <ul className="mt-4 space-y-2 text-sm text-gink-64">
          <li>· Scan throttling covers QR verification and session minting, never order submission.</li>
          <li>· A submitted order is idempotent: a double tap cannot create a second ticket.</li>
          <li>· Prices are tax-inclusive, so the guest sees the final number they will pay.</li>
        </ul>
      </div>

      <div className="mx-auto w-full max-w-[22rem] overflow-hidden rounded-[28px] border border-hair bg-card shadow-g2">
        <div className="border-b border-hair px-5 pb-3 pt-5">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-gink-46">Table 12</p>
          <p className="mt-1 text-lg font-semibold tracking-tight text-[color:var(--p-heading)]">Kalyani Kitchen</p>
          <p className="text-xs text-gink-46">Indiranagar · Open till 11 pm</p>
        </div>
        <ul className="divide-y divide-hair">
          {menu.map((item, index) => {
            const qty = cart[index] ?? 0;
            return (
              <li key={item.name} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-gink">
                    <span
                      aria-hidden="true"
                      className={`inline-block size-2 rounded-full border ${
                        item.veg
                          ? 'border-[color:var(--p-live)] bg-[color:var(--p-live)]'
                          : 'border-[color:var(--p-due)] bg-[color:var(--p-due)]'
                      }`}
                    />
                    {item.name}
                  </p>
                  <p className="mt-0.5 text-xs tabular-nums text-gink-46">{rupees(item.price)}</p>
                </div>
                <div className="flex items-center gap-2">
                  {qty > 0 ? (
                    <Link
                      href={cartHref({ ...cart, [index]: qty - 1 })}
                      role="button"
                      aria-label={`Remove one ${item.name}`}
                      prefetch={false}
                      className={`grid size-8 place-items-center rounded-g border border-hair text-gink hover:bg-paper ${FOCUS}`}
                    >
                      −
                    </Link>
                  ) : null}
                  <span className="w-5 text-center text-sm font-semibold tabular-nums text-gink">{qty}</span>
                  <Link
                    href={cartHref({ ...cart, [index]: qty + 1 })}
                    role="button"
                    aria-label={`Add one ${item.name}`}
                    prefetch={false}
                    className={`grid size-8 place-items-center rounded-g bg-accent text-sm font-semibold text-[color:var(--p-on-accent)] hover:brightness-95 ${FOCUS}`}
                  >
                    +
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="border-t border-hair px-5 py-4">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-gink-64">Your total</span>
            <span className="text-lg font-semibold tabular-nums text-[color:var(--p-heading)]">{rupees(total)}</span>
          </div>
          <p className="mt-1 text-xs text-gink-46">Pay at the counter after your meal.</p>
          <ButtonLink
            href={cartHref(cart)}
            variant="primary"
            className="mt-3 w-full"
            label={total === 0 ? 'Add a dish to start' : 'Review order'}
          >
            {total === 0 ? 'Add a dish to start' : 'Review order'}
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
