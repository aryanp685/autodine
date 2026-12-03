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
  btn,
} from '@/components/owner/chrome';
import { FloorBoard } from './FloorBoard';
import { AddTablesPanel } from './AddTablesPanel';
import { RemoveAllTables } from './RemoveAllTables';
import { FloorStats } from './FloorStats';
import type { TablesScreenData, TableRow } from '@/lib/db/tables-screen';
import {
  addTableAction,
  removeAllTablesAction,
  rotateVerificationCodeAction,
} from '@/app/(staff)/dashboard/tables/actions';

/**
 * Tables & QR — the floor board.
 *
 * Two questions, in this order: which code do I read out, and which table needs
 * something. The on-site code is the page's focal point because it is the only
 * thing here a guest ever sees; the floor follows as a board of table tents.
 * Filters and search live on the board (FloorBoard), so twelve tables stay one
 * screen instead of twelve rows of controls.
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

/** "3 Dec 2026" — written out rather than locale-formatted so every printer,
 *  in every CI container, stamps the same words on the same day. */
function printStamp(now: Date = new Date()): string {
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;
}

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

  const codeMinutes = Math.max(
    1,
    Math.round((data?.verification?.windowSeconds ?? 600) / 60)
  );
  const minutes = plural(codeMinutes, 'minute', 'minutes');

  const liveCount = tables.filter((t) => t.qr === 'active').length;
  const offCount = tables.filter((t) => t.qr === 'disabled').length;
  const codeless = live ? tables.filter((t) => t.qr === 'no-code') : [];
  const ordersToday = tables.reduce((sum, t) => sum + t.orders, 0);
  const needsAttention = tables.length - liveCount;

  /* Stamped once per render, so every page of one print run carries the same
     date even if the press happens after midnight. */
  const printDate = printStamp();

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
              <p className="overview-intro">
                {live
                  ? `${plural(tables.length, 'table', 'tables')} on the floor, each with its own card. Read the code from the panel below; regenerating a code stops the printed card at once.`
                  : 'Sample floor plan — fictional tables showing the states a real floor can be in. No code is drawn here, and nothing can be managed until a database is connected.'}
              </p>
              <div className="overview-actions">
                <PrintButton className={btn('ghost', 'md')}>Print QR sheet</PrintButton>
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
              <strong className="tables-clock-value tnum">{ordersToday}</strong>
              <span className="tables-clock-note">
                {live ? (
                  <>
                    <Dot tone={needsAttention > 0 ? 'alert' : 'live'} />{' '}
                    {needsAttention > 0
                      ? `${plural(needsAttention, 'table needs', 'tables need')} a look`
                      : 'Every table is live'}
                  </>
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
              {codeless.map((t) => t.code).join(', ')} — nobody can scan in at these, so nobody can
              order from them until a code is created.
            </Notice>
          ) : null}

          {!live && !data?.blocked ? (
            <Notice tone="plain" label="Sample floor plan.">
              These {tables.length} tables are fictional and cannot be managed. Connect Supabase to
              print and control the real floor.
            </Notice>
          ) : null}

          {/* ------------------------------------------------- the on-site code
              The one thing on this screen that is shown to guests, so it is the
              one thing set in display type. Everything around it is
              instructions, and it sits on its own plate so the digits can be
              read from across a counter. */}
          {data?.verification ? (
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
                  <p className="mt-2 max-w-[54ch] text-[12.5px] leading-[1.55] text-gink-64">
                    This is what a guest types after scanning a table&apos;s QR — and it is only
                    asked for at checkout, so they can read the menu first. It changes every{' '}
                    {minutes} by itself; there is nothing to remember and nothing to reset.
                  </p>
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
                    Guests cannot verify? Check that the table they scanned says <em>Live</em>{' '}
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
                    <CodeExpiry expiresAt={data.verification.expiresAt} />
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
                  ? `${plural(liveCount, 'table live', 'tables live')} · ${plural(offCount, 'switched off', 'switched off')}`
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

          {/* ---------------------------------------------------------- notes
              How a scan works, and what it cannot do — the second is the one a
              restaurant only discovers the hard way, so it stays on the page,
              folded into the same disclosure instead of two competing cards. */}
          <section aria-labelledby="card-anatomy" className="mt-7" data-table-notes>
            <SectionHead title={<span id="card-anatomy">What a card carries</span>} />
            <Card className="px-5 py-4">
              <p className="m-0 max-w-[70ch] text-[12.5px] leading-[1.55] text-gink-64">
                {live
                  ? 'These are real QR codes. Each encodes a URL containing 256 bits of randomness, bound to one table. There is no restaurant name in it to guess at and no expiry on the card itself.'
                  : 'On a connected floor each card carries a real QR code: a URL with 256 bits of randomness, bound to one table, with no restaurant name to guess at and no expiry on the card itself. Nothing is drawn on this sample floor.'}
              </p>
              <ul className="mt-3 grid list-none gap-x-6 gap-y-2 p-0 text-[12.5px] leading-[1.5] text-gink-64 lg:grid-cols-2">
                {[
                  'Every table is given a code when it is created — a table cannot exist without one.',
                  `A card alone is not enough: the guest also types the six-digit code showing inside the restaurant, which changes every ${minutes}.`,
                  'A verified scan creates a session that expires in under an hour; the card keeps working.',
                  'Regenerating a table code invalidates the previous one immediately, and ends any session created from it.',
                  'Ordering can be disabled per table without touching the menu.',
                  '“Print QR sheet” prints every table on the floor, six cards to an A4 page — nothing is silently left out.',
                ].map((line) => (
                  <li key={line} className="flex gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-[7px] size-1 shrink-0 rounded-full bg-[var(--p-accent)]"
                    />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>

              <details className="tables-disclosure" open>
                <summary>How a scan works, and what it cannot do</summary>
                <div className="tables-disclosure-body">
                  <p>
                    The card on the table carries an unguessable token, not a link to the
                    restaurant. Scanning it opens a short form that asks for the six-digit code
                    above, and only then is a session created — bound to that one table, and
                    expiring in under an hour. Each restaurant gets its own cards and its own code:
                    one restaurant&apos;s card will not scan into another.
                  </p>
                  <p>
                    <strong>Honest limitation.</strong> Somebody in the room can read the code out
                    to somebody outside on the phone. A shared code is a deterrent, not proof of
                    presence — no design that a seated guest has to be able to use can be proof.
                    What it does buy is that the leak has to be live and human, that it dies within{' '}
                    {minutes}, and that the session it produced can be ended by revoking the
                    table&apos;s card here. Twenty wrong codes inside one window also replace the
                    code automatically, so guessing is not a way through.
                  </p>
                </div>
              </details>
            </Card>
          </section>
        </div>

        {/* -------------------------------------------------------- print sheet
            On screen it is a preview of the A4 pages; on paper they are the
            pages. It sits OUTSIDE the `print:hidden` wrapper above for exactly
            that reason -- and the wrapper's closing tag must stay above it. */}
        <section aria-labelledby="print-sheet" className="mt-7 print:mt-0" data-print-sheet>
          <div className="print:hidden">
            <SectionHead
              title={<span id="print-sheet">Print sheet</span>}
              meta={`${plural(pages.length, 'A4 page', 'A4 pages')} · six cards each`}
            />
            <Notice tone="due" label="Print a fresh sheet after regenerating." className="mb-3">
              The old cards look identical and will simply stop working, which is the intended
              behaviour but is not obvious to a guest holding one.
            </Notice>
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
                            <li>Scan with your phone camera</li>
                            <li>Type the code shown on the counter screen</li>
                          </ol>
                        ) : null}
                        <p className="print-card-copy">
                          {t.qr === 'disabled'
                            ? 'This table is switched off. Enable it on Tables & QR before putting this card out.'
                            : scannable
                              ? 'No app needed. Scan, then type the code shown at the counter.'
                              : t.token
                                ? 'Regenerate this code on Tables & QR before printing.'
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
      </OpsSurface>
    </OwnerPage>
  );
}

export type { TablesScreenData, TableRow };
