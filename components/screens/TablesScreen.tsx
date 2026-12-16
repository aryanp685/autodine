import type { OutletBar } from '@/lib/outlets';
import { tables as demoTables, restaurant as demoRestaurant } from '@/lib/demo-data';
import { TableQr } from '@/components/TableQr';
import { SignInPrompt } from '@/components/SignInPrompt';
import { PrintButton } from '@/components/PrintButton';
import { SubmitButton } from '@/components/owner/SubmitButton';
import { CodeExpiry } from '@/components/owner/CodeExpiry';
import { OpsSurface } from '@/components/owner/OpsSurface';
import {
  BtnLink,
  Card,
  Dot,
  Empty,
  Notice,
  OwnerPage,
  SectionHead,
  Tag,
} from '@/components/owner/chrome';
import { FloorBoard } from './FloorBoard';
import { AddTablesPanel } from './AddTablesPanel';
import { RemoveAllTables } from './RemoveAllTables';
import { FloorStats } from './FloorStats';
import type { TablesScreenData, TableRow } from '@/lib/db/tables-screen';
import type { GuestVerificationMode } from '@/lib/db/guest-verification-mode';
import { normalizeTimeZone, RESTAURANT_TIME_ZONE } from '@/lib/db/time';
import {
  addTableAction,
  removeAllTablesAction,
  rotateVerificationCodeAction,
} from '@/app/(staff)/dashboard/tables/actions';

/**
 * Tables & QR — the floor board.
 *
 * Two questions, in this order: which guest-verification flow is active, and
 * which table needs something. In code mode, the live on-site code is the
 * page's focal point because it is what guests need at checkout; the floor
 * follows as a board of table tents. Filters and search live on the board
 * (FloorBoard), so twelve tables stay one screen instead of twelve rows of controls.
 *
 * `data` is the live floor plan when the database is configured. When it is
 * absent the screen falls back to its demo rows: twelve fictional tables with
 * no QR drawn and no controls, because a dead button under every card is how
 * "the codes are manageable" became a thing people believed.
 */
const PER_PAGE = 6;

const displayName =
  (demoRestaurant as { name?: string; display_name?: string }).name ??
  (demoRestaurant as { display_name?: string }).display_name ??
  'Your restaurant';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "3 Dec 2026" — stable English wording, using the restaurant's calendar day. */
export function printStamp(
  now: Date = new Date(),
  timezone: string = RESTAURANT_TIME_ZONE,
): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: normalizeTimeZone(timezone),
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(now);
  const values = new Map(parts.map(({ type, value }) => [type, value]));
  const day = Number(values.get('day'));
  const month = Number(values.get('month'));
  const year = values.get('year');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${day} ${months[month - 1] ?? 'Jan'} ${year ?? ''}`.trim();
}

const GUEST_CARD_GUIDANCE: Record<GuestVerificationMode, { steps: [string, string]; note: string }> = {
  code: {
    steps: ['Scan with your phone camera', 'If asked, enter the six digits shown on the counter screen'],
    note: 'No app needed. The code is shown inside the restaurant.',
  },
  scan_confirm: {
    steps: ['Scan with your phone camera', 'Place your order; staff confirms the first order for this sitting'],
    note: 'Your first order for each sitting waits for one staff confirmation.',
  },
  scan: {
    steps: ['Scan with your phone camera', 'Open the menu and place your order'],
    note: 'No code or staff confirmation is required.',
  },
  unknown: {
    steps: ['Scan with your phone camera', 'Follow the steps shown on your phone or ask staff for help'],
    note: 'Confirm the guest-verification setting in Tables & QR before distributing these cards.',
  },
};

export function TablesScreen({
  data,
  outlet,
  error,
  notice,
}: {
  data?: TablesScreenData | null;
  outlet?: OutletBar | null;
  /** A failed write, already turned into a sentence by the action. */
  error?: string;
  /** A successful write, already turned into a sentence by the action. */
  notice?: string;
}) {
  const live = Boolean(data);
  const tables: TableRow[] = live && data ? data.tables : (demoTables as TableRow[]);
  const restaurantName = data?.restaurantName ?? displayName;
  // Missing setting data is never treated as code mode: real output requires
  // a fresh, RLS-scoped read before showing digits or printing instructions.
  const verificationMode = data?.guestVerificationMode ?? 'unknown';
  const guestCardGuidance = GUEST_CARD_GUIDANCE[verificationMode];

  const codeMinutes = Math.max(
    1,
    Math.round((data?.verification?.windowSeconds ?? 600) / 60)
  );
  const minutes = plural(codeMinutes, 'minute', 'minutes');

  const liveCount = tables.filter((t) => t.qr === 'active').length;
  const offCount = tables.filter((t) => t.qr === 'disabled').length;
  const codeless = live ? tables.filter((t) => t.qr === 'no-code') : [];
  const orderCountsAvailable =
    !data?.activityWarning && tables.every((table) => table.ordersToday !== null);
  const ordersToday = orderCountsAvailable
    ? tables.reduce((sum, table) => sum + (table.ordersToday ?? 0), 0)
    : null;
  const needsAttention = tables.length - liveCount;

  /* Stamped once per render, so every page of one print run carries the same
     date even if the press happens after midnight. */
  const printDate = printStamp(new Date(), data?.timezone);

  /* Pages of six, so the printed sheet and the screen agree about what prints. */
  const pages: TableRow[][] = [];
  for (let i = 0; i < tables.length; i += PER_PAGE) pages.push(tables.slice(i, i + PER_PAGE));

  return (
    <OwnerPage active="tables" outlet={outlet}>
      <OpsSurface>
        {/* Everything except the sheet is screen-only. The sheet is print-only.
            Tailwind's `print:` variant is the whole of that rule, so it holds
            without a stylesheet knowing any of these class names. */}
        <div className="print:hidden">
          <header className="overview-welcome counter-hero tables-hero">
            <div className="overview-welcome-copy">
              <p className="overview-eyebrow">
                <span className="overview-eyebrow-dot" aria-hidden="true" />
                Tables &amp; QR
              </p>
              <h1>{restaurantName}</h1>
              <div className="overview-actions">
                {!live || tables.length > 0 ? (
                  <PrintButton className="staff-action-forest cursor-pointer">
                    Print QR sheet
                  </PrintButton>
                ) : null}
                {/* Without a database this submit could only fail, so the
                    whole form is absent rather than present-and-disabled: a
                    greyed control with no way to fix it is a dead end with a
                    border. */}
                {live ? (
                  /* One disclosure, not three controls in the hero. The owner
                     adds tables in batches — a new terrace is eight at once —
                     and names them ("Patio", "AC room"), so the form carries a
                     name, a seat count and how many, and the action inserts the
                     whole batch in one write. */
                  <AddTablesPanel action={addTableAction} />
                ) : null}
                {live && tables.length > 0 ? (
                  /* Beside Add tables, where a floor grows and shrinks, rather
                     than at the bottom of the board: a destructive control you
                     have to scroll to find is one you press by accident. */
                  <RemoveAllTables action={removeAllTablesAction} total={tables.length} />
                ) : null}
              </div>
            </div>

            <div className="overview-clock tables-clock">
              <span className="tables-clock-label">Orders today</span>
              <strong className="tables-clock-value tnum">{ordersToday ?? '—'}</strong>
              <span className="tables-clock-note">
                {live ? (
                  tables.length === 0 ? (
                    'Add a table to get started'
                  ) : (
                    <>
                      <Dot tone={needsAttention > 0 ? 'alert' : 'live'} />{' '}
                      {needsAttention > 0
                        ? `${plural(needsAttention, 'table needs', 'tables need')} a look`
                        : 'Every table QR is ready'}
                    </>
                  )
                ) : (
                  'Fictional — nothing is saved'
                )}
              </span>
            </div>
          </header>

          {data?.blocked && <SignInPrompt reason={data.blocked} screen="tables and QR screen" />}

          {error ? (
            <Notice tone="due" label="Could not update tables." role="alert">
              {error}
            </Notice>
          ) : null}
          {notice ? (
            <Notice tone="accent" label="Saved." role="status">
              {notice}
            </Notice>
          ) : null}
          {live && data?.activityWarning ? (
            <Notice tone="due" label="Today’s order totals are unavailable." role="status">
              {data.activityWarning}
            </Notice>
          ) : null}

          {live && verificationMode === 'scan_confirm' ? (
            <Notice tone="accent" label="Scan + one tap is active.">
              A scan opens a table session but does not prove the guest is in the room. The first
              order for each sitting waits on the kitchen board for one staff confirmation.
            </Notice>
          ) : null}
          {live && verificationMode === 'scan' ? (
            <Notice tone="due" label="Scan only is active.">
              Orders go straight through without staff confirmation. Anyone with a photo of a table
              QR can place an order during the session window.
            </Notice>
          ) : null}
          {live && verificationMode === 'unknown' ? (
            <Notice tone="due" label="Guest-verification setting unavailable.">
              The floor and QR status are still shown, but the guest instructions could not be
              confirmed. Check Settings before printing cards or directing guests.
            </Notice>
          ) : null}

          {/* The one thing on this screen that needs a decision today, said
              once instead of twelve times. */}
          {codeless.length > 0 ? (
            <Notice
              tone="due"
              label={`${plural(codeless.length, 'table has', 'tables have')} no code`}
              action={
                <span className="text-[11.5px] text-gink-46">Create one on the card below</span>
              }
            >
              {codeless.map((t) => t.code).join(', ')} — these enabled tables have no live QR code,
              so guests cannot open a table session from them. Create or restore a code before
              placing the card; restaurant opening and menu publishing are managed separately.
            </Notice>
          ) : null}

          {!live && !data?.blocked ? (
            <Notice tone="plain" label="Sample floor plan.">
              No code is drawn here — tables cannot be managed without a database.
            </Notice>
          ) : null}

          {/* ------------------------------------------------- the on-site code
              The one thing on this screen that is shown to guests, so it is the
              one thing set in display type. Everything around it is
              instructions, and it sits on its own plate so the digits can be
              read from across a counter. */}
          {verificationMode === 'code' && data?.verification ? (
            <Card className="mb-4 overflow-hidden">
              <div className="grid lg:grid-cols-[minmax(0,1fr)_272px]">
                <div className="px-5 py-5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                    <Dot tone="live" />
                    <h2 className="text-[13.5px] font-semibold tracking-[-0.014em] text-gink">
                      On-site code
                    </h2>
                    <Tag tone="neutral">Changes every {minutes}</Tag>
                  </div>
                  {/* The one thing that makes the code reachable without staff
                      reading it out: a full-size board for a tablet or TV. */}
                  <div className="mt-3.5 flex flex-wrap items-center gap-2">
                    <BtnLink href="/dashboard/display" tone="solid" size="sm">
                      Open guest display
                    </BtnLink>
                    <form>
                      <SubmitButton
                        tone="ghost"
                        size="sm"
                        formAction={rotateVerificationCodeAction}
                        pendingLabel="Changing…"
                      >
                        New code now
                      </SubmitButton>
                    </form>
                  </div>
                  <p className="mt-3 max-w-[54ch] text-[11.5px] leading-[1.55] text-gink-46">
                    Guests cannot verify? Check that the table they scanned says <em>QR ready</em>{' '}
                    below, then read the current code from the display. &ldquo;New code now&rdquo;
                    retires the digits on every screen immediately — use it if a code has been
                    shared outside the restaurant.
                  </p>
                </div>

                {/* The plate. A fixed column rather than a flex item so the
                    digits do not move when the sentence beside them reflows. */}
                <div className="flex flex-col justify-center border-t border-hair bg-paper-deep px-5 py-6 text-center lg:border-t-0 lg:border-l">
                  <div
                    aria-live="polite"
                    className="text-[30px] leading-none font-semibold tracking-[0.16em] text-gink tabular-nums"
                  >
                    {data.verification.code}
                  </div>
                  <div className="mt-2.5 flex justify-center">
                    <CodeExpiry
                      expiresAt={data.verification.expiresAt}
                      serverNow={data.verification.serverNow}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] leading-[1.4] text-gink-46">
                    Type it at checkout, not at the table.
                  </p>
                </div>
              </div>
            </Card>
          ) : null}

          {data?.verificationError ? (
            <Notice tone="due" label="The on-site code is not available." role="alert">
              {data.verificationError}
            </Notice>
          ) : null}

          {/* ------------------------------------------------------ floor stats */}
          <FloorStats
            total={tables.length}
            live={liveCount}
            needsAttention={needsAttention}
            off={offCount}
          />

          {/* --------------------------------------------------------- floor plan */}
          <section aria-labelledby="floor-plan">
            <SectionHead
              title={<span id="floor-plan">The floor</span>}
              meta={
                live
                  ? `${plural(liveCount, 'table QR-ready', 'tables QR-ready')} · ${plural(offCount, 'switched off', 'switched off')}`
                  : `${plural(tables.length, 'table', 'tables')} · sample`
              }
            />

            {live && tables.length === 0 && !data?.blocked ? (
              <Empty>
                No tables yet. Add one with the seat count above and its QR card is created with it
                — then print the sheet and put it on the table.
              </Empty>
            ) : (
              <FloorBoard tables={tables} live={live} restaurantName={restaurantName} />
            )}
          </section>

        </div>

        {/* -------------------------------------------------------- print sheet
            On screen it is a preview of the A4 pages; on paper they are the
            pages. It sits OUTSIDE the `print:hidden` wrapper above for exactly
            that reason -- and the wrapper's closing tag must stay above it. */}
        {pages.length > 0 ? (
          <section aria-labelledby="print-sheet" className="mt-7 print:mt-0" data-print-sheet>
            <div className="print:hidden">
              <SectionHead
                title={<span id="print-sheet">Print sheet</span>}
                meta={plural(pages.length, 'A4 page', 'A4 pages')}
              />
            </div>
            <Card className="print-sheet px-4 py-4 print:rounded-none print:border-0 print:p-0">
              {pages.map((page, index) => (
                <div key={index} className="print-page" data-print-page>
                  {/* On paper every loose sheet must say where it belongs and
                      how old it is: two restaurants' cards sit side by side on a
                      counter, and a stale sheet looks exactly like a fresh one. */}
                  <div className="print-page-head" aria-hidden="true">
                    <span className="print-page-name">{restaurantName}</span>
                    <span className="print-page-meta">
                      Table cards · Page {index + 1} of {pages.length} · {printDate}
                    </span>
                  </div>
                  <div
                    data-print-grid
                    className={`print-grid grid grid-cols-2 gap-3 print:grid-cols-3 sm:grid-cols-3${
                      index < pages.length - 1 ? ' print:break-after-page' : ''
                    }`}
                  >
                    {page.map((t) => {
                      const scannable = t.qr === 'active' && Boolean(t.qrSvg);
                      return (
                        <div key={t.code} className="print-card">
                          <div className="print-card-head">
                            <p className="print-card-restaurant">{restaurantName}</p>
                            <p className="print-card-seats">{t.label}</p>
                          </div>
                          <p className="print-card-code">{t.code}</p>
                          <div className="print-card-qr">
                            {scannable ? (
                              <TableQr
                                svg={t.qrSvg as string}
                                fallbackValue={`${restaurantName}-${t.code}`}
                                size={150}
                              />
                            ) : (
                              <span className="print-card-qr-empty">
                                {t.qr === 'disabled'
                                  ? 'Switched off'
                                  : t.token
                                    ? 'Code not drawn'
                                    : 'No code'}
                              </span>
                            )}
                          </div>
                          {scannable ? (
                            <ol className="print-card-steps">
                              {guestCardGuidance.steps.map((step) => <li key={step}>{step}</li>)}
                            </ol>
                          ) : null}
                          <p className="print-card-copy">
                            {t.qr === 'disabled'
                              ? 'This table is switched off. Enable it on Tables & QR before putting this card out.'
                              : scannable
                                ? guestCardGuidance.note
                                : t.token
                                  ? 'The QR could not be drawn. Refresh Tables & QR before printing; do not put a blank card out.'
                                  : 'Create a code first on Tables & QR.'}
                          </p>
                          {/* A tent: fold here and stand it up, face out. */}
                          <span className="print-card-fold" aria-hidden="true">
                            fold here to stand the card up
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </Card>
          </section>
        ) : null}
      </OpsSurface>
    </OwnerPage>
  );
}

export type { TablesScreenData, TableRow };
