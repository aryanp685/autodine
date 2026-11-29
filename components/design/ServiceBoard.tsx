import Link from 'next/link';
import { liveOrders, rupees, service, kitchenQueue } from './pass-data';
import { ButtonLink, Chip, Eyebrow, Meter, Panel, PanelHead, Stat } from './ui';

const stageChip = {
  new: { tone: 'new', label: 'New' },
  prep: { tone: 'prep', label: 'In prep' },
  ready: { tone: 'ready', label: 'Ready' },
} as const;

export function ServiceBoard() {
  return (
    <div className="pc-enter space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-end">
        <div>
          <Eyebrow>Live service · {service.sitting}</Eyebrow>
          <h1 className="mt-2 max-w-2xl text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-[color:var(--p-heading)] sm:text-4xl">
            Every table, ticket and bill on one calm screen
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-gink-64">
            Orders move from QR scan to kitchen to GST invoice without leaving the view. Status colour
            appears only where a table needs you.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <ButtonLink variant="primary" href="/design?view=tables">
              Open today&rsquo;s service
            </ButtonLink>
            <Link
              href="#states"
              className="inline-flex h-10 items-center rounded-g px-3 text-sm font-semibold text-gink-64 hover:bg-gink-07 hover:text-gink"
            >
              See every state
            </Link>
          </div>
        </div>
        <div className="rounded-g-lg border border-hair bg-card p-4 shadow-g1">
          <div className="flex items-center justify-between">
            <Eyebrow>Now</Eyebrow>
            <Chip tone="ready" dot>
              Live
            </Chip>
          </div>
          <p className="mt-2 text-sm font-medium text-gink">
            {service.outlet} <span className="text-gink-46">· {service.area}</span>
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-gink-46">Covers seated</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums text-[color:var(--p-heading)]">26</dd>
            </div>
            <div>
              <dt className="text-gink-46">Avg. ticket</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums text-[color:var(--p-heading)]">₹742</dd>
            </div>
            <div>
              <dt className="text-gink-46">KOT slip mode</dt>
              <dd className="mt-0.5 font-medium text-gink">Screen + voice</dd>
            </div>
            <div>
              <dt className="text-gink-46">GST mode</dt>
              <dd className="mt-0.5 font-medium text-gink">Regular 5%</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {service.stats.map((stat) => (
          <Stat key={stat.label} {...stat} />
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHead
            title="Live orders by table"
            meta="4 open tickets · updated 12 seconds ago"
            action={<Chip tone="quiet">Dine-in</Chip>}
          />
          <ul className="divide-y divide-hair">
            {liveOrders.map((order) => {
              const stage = stageChip[order.stage];
              return (
                <li key={order.table}>
                  <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[4rem_minmax(0,1fr)_auto] sm:px-5">
                    <div className="flex flex-col">
                      <span className="text-base font-semibold tabular-nums text-[color:var(--p-heading)]">
                        T{order.table}
                      </span>
                      <span className="text-xs text-gink-46">{order.guests} guests</span>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm text-gink">{order.items}</p>
                      <p className="mt-0.5 text-xs text-gink-46">{order.wait}</p>
                    </div>
                    <div className="col-start-2 flex flex-wrap items-center justify-end gap-2 sm:col-start-auto">
                      <Chip tone={stage.tone}>{stage.label}</Chip>
                      {order.bill ? <Chip tone="due">Bill asked</Chip> : null}
                      <p className="whitespace-nowrap text-sm font-semibold tabular-nums text-[color:var(--p-heading)] sm:w-20 sm:text-right">
                        {rupees(order.amount)}
                      </p>
                      <ButtonLink href={`/design?view=tables`} size="sm">
                        Open
                      </ButtonLink>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel>
          <PanelHead
            title="Kitchen queue"
            meta="Target 12 min · oldest 11 min"
            action={<Chip tone="prep" dot>2 in prep</Chip>}
          />
          <ul className="divide-y divide-hair">
            {kitchenQueue.slice(0, 3).map((ticket) => {
              const late = ticket.placed > ticket.target;
              return (
                <li key={ticket.id} className="px-4 py-3 sm:px-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-semibold text-gink">
                      {ticket.id} <span className="font-normal text-gink-46">· T{ticket.table}</span>
                    </p>
                    <span
                      className={`text-xs font-semibold tabular-nums ${
                        late ? 'text-[color:var(--p-due)]' : 'text-gink-46'
                      }`}
                    >
                      {ticket.placed} min
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-gink-64">
                    {ticket.lines.map((line) => `${line.qty}× ${line.name}`).join(' · ')}
                  </p>
                  <div className="mt-2">
                    <Meter
                      value={(ticket.placed / ticket.target) * 100}
                      tone={late ? 'due' : ticket.stage === 'ready' ? 'live' : 'prep'}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          {kitchenQueue.some((ticket) => ticket.placed > ticket.target) ? (
            <p className="rounded-b-g-lg border-t border-hair bg-[color:var(--p-due-soft)] px-4 py-2.5 text-xs font-medium text-[color:var(--p-due)] sm:px-5">
              T07 is 2 min past target — check with the pass.
            </p>
          ) : null}
        </Panel>
      </div>
    </div>
  );
}
