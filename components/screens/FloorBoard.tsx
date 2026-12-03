'use client';

/**
 * The floor: one card per table, plus the filter that narrows the board.
 *
 * WHY THIS IS A CLIENT COMPONENT
 *
 * Filtering twelve tables needs no server round trip, and a filter that reloads
 * the page loses the owner's place mid-service. The data still comes from the
 * server; this only decides which of the rendered cards is visible. The rule
 * itself lives in lib/floor-filter.ts so it can be tested without a browser.
 *
 * The actions are the same server actions as before, imported directly, so a
 * card posts the same guarded request it always did.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { btn, Card, Segmented, Tag } from '@/components/owner/chrome';
import { SubmitButton } from '@/components/owner/SubmitButton';
import { ConfirmSubmit } from '@/components/owner/ConfirmSubmit';
import { TableQr } from '@/components/TableQr';
import { RemoveAllTables } from './RemoveAllTables';
import type { PillTone } from '@/components/owner/chrome';
import {
  floorCounts,
  floorMatchesQuery,
  floorMatchesState,
  type FloorFilterKey,
} from '@/lib/floor-filter';
import type { TableRow } from '@/lib/db/tables-screen';
import {
  deleteTableAction,
  moveTableAction,
  removeAllTablesAction,
  restoreQrAction,
  revokeQrAction,
  rotateQrAction,
  setTableActiveAction,
} from '@/app/(staff)/dashboard/tables/actions';

/** The QR state as a word and a tone. Colour is never the only signal. */
const STATE: Record<string, { tone: PillTone; word: string }> = {
  active: { tone: 'live', word: 'Live' },
  /* Not "Revoked": a table switched on with no code has nothing to scan, and
     calling it revoked sent an owner looking for who took their code away. */
  'no-code': { tone: 'due', word: 'No code' },
  disabled: { tone: 'neutral', word: 'Disabled' },
};

export function FloorBoard({
  tables,
  live,
  restaurantName,
}: {
  tables: TableRow[];
  /** False on the sample floor plan: no card may offer a control there. */
  live: boolean;
  restaurantName: string;
}) {
  const [filter, setFilter] = useState<FloorFilterKey>('all');
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  /* The field owns its own text.
   *
   * A controlled input would be reset to "" by hydration, so anything typed
   * in the half second before the bundle arrived was silently thrown away --
   * which is exactly when a slow connection finishes painting the board. On
   * mount, adopt whatever the field already holds and filter to it. */
  useEffect(() => {
    const typed = searchRef.current?.value;
    if (typed) setQuery(typed);
  }, []);

  /* The summary tile above the code plate is a shortcut into this board. It
     cannot hold this state itself -- the plate sits between them -- so the two
     shake hands on one event rather than one owning the other. */
  useEffect(() => {
    function narrow(event: Event) {
      const detail = (event as CustomEvent<FloorFilterKey>).detail;
      setFilter(detail ?? 'attention');
    }
    document.addEventListener('floor:filter', narrow);
    return () => document.removeEventListener('floor:filter', narrow);
  }, []);

  const counts = useMemo(() => floorCounts(tables.map((t) => t.qr)), [tables]);
  const shown = useMemo(
    () =>
      tables.filter(
        (t) => floorMatchesState(t.qr, filter) && floorMatchesQuery(t.code, t.label, query)
      ),
    [tables, filter, query]
  );

  const filtering = filter !== 'all' || query.trim() !== '';

  return (
    <>
      <div className="floor-toolbar">
        <Segmented<FloorFilterKey>
          label="Filter the floor"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: <>All <span className="floor-chip-count">{counts.all}</span></> },
            {
              value: 'live',
              label: <>Live <span className="floor-chip-count">{counts.live}</span></>,
            },
            {
              value: 'attention',
              label: <>Needs attention <span className="floor-chip-count">{counts.attention}</span></>,
            },
            {
              value: 'off',
              label: <>Off <span className="floor-chip-count">{counts.off}</span></>,
            },
          ]}
        />

        <div className="floor-search">
          <label htmlFor="floor-search" className="sr-only">
            Find a table by number or seats
          </label>
          <input
            id="floor-search"
            ref={searchRef}
            type="search"
            defaultValue=""
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find T4 or “2 seater”"
            className="floor-search-input"
            autoComplete="off"
          />
        </div>
      </div>

      <p className="floor-count" role="status">
        {filtering
          ? `Showing ${shown.length} of ${counts.all} tables`
          : `${counts.all} ${counts.all === 1 ? 'table' : 'tables'} on the floor`}
      </p>

      {shown.length === 0 ? (
        <Card className="floor-none">
          <p className="floor-none-title">No table matches that.</p>
          <p className="floor-none-copy">
            {counts.all === 0
              ? 'Add a table from the top of the page and its QR card is created with it.'
              : 'Try another number, or clear the filter to see the whole floor.'}
          </p>
          {filtering && counts.all > 0 ? (
            <button
              type="button"
              className={btn('quiet', 'sm')}
              onClick={() => {
                setFilter('all');
                setQuery('');
                /* The field is uncontrolled, so clearing the state alone would
                   leave the old text sitting in the box. */
                if (searchRef.current) searchRef.current.value = '';
              }}
            >
              Clear the filter
            </button>
          ) : null}
        </Card>
      ) : (
        <ul className="floor-grid" aria-label="Tables">
          {shown.map((t) => {
            const state = STATE[t.qr] ?? { tone: 'neutral' as PillTone, word: t.qr };
            const manage = live && Boolean(t.id);
            return (
              <li key={t.code} data-state={t.qr} className="floor-cell">
                <article className="floor-card">
                  <div className="floor-card-top">
                    <div className="floor-card-id">
                      <span className="floor-card-code">{t.code}</span>
                      <Tag tone={state.tone}>{state.word}</Tag>
                    </div>

                    {/* The running order. Two nudge buttons rather than drag
                        and drop: twelve cards fit one screen, and a ↑/↓ pair
                        works with a thumb, a keyboard and a screen reader
                        without a drop target anyone has to learn. Hidden while
                        a filter is on, because then the card above is not the
                        table above and a nudge would move the wrong thing. */}
                    {manage && !filtering ? (
                      <div className="floor-order">
                        {/* One form per direction: React drops a button's
                            `name` when it also carries `formAction`, so the
                            direction has to travel as a hidden field. */}
                        <form action={moveTableAction} aria-label={`Move ${t.code} earlier`}>
                          <input type="hidden" name="tableId" value={t.id} />
                          <input type="hidden" name="direction" value="up" />
                          <SubmitButton
                            tone="quiet"
                            size="sm"
                            aria-label={`Move ${t.code} earlier`}
                            pendingLabel="…"
                            disabled={tables[0]?.code === t.code}
                          >
                            ↑
                          </SubmitButton>
                        </form>
                        <form action={moveTableAction} aria-label={`Move ${t.code} later`}>
                          <input type="hidden" name="tableId" value={t.id} />
                          <input type="hidden" name="direction" value="down" />
                          <SubmitButton
                            tone="quiet"
                            size="sm"
                            aria-label={`Move ${t.code} later`}
                            pendingLabel="…"
                            disabled={tables[tables.length - 1]?.code === t.code}
                          >
                            ↓
                          </SubmitButton>
                        </form>
                      </div>
                    ) : null}

                    {/* A real code, or no code in words. There used to be a
                        QR-shaped fallback here, which is how a table with
                        nothing to scan came to look perfectly fine. */}
                    {t.qrSvg ? (
                      <div className={`floor-card-qr${t.qr === 'disabled' ? ' is-off' : ''}`}>
                        <TableQr
                          svg={t.qrSvg}
                          fallbackValue={`${restaurantName}-${t.code}`}
                          size={64}
                        />
                        {t.qr === 'disabled' ? (
                          <span className="floor-card-qr-off">Off</span>
                        ) : null}
                      </div>
                    ) : (
                      <div className="floor-card-qr is-empty">
                        {!live ? 'Sample' : t.token ? 'Code not drawn' : 'No code yet'}
                      </div>
                    )}
                  </div>

                  <p className="floor-card-label">{t.label}</p>

                  <dl className="floor-card-facts">
                    <div>
                      <dt>Last order</dt>
                      <dd>{t.lastScan}</dd>
                    </div>
                    <div>
                      <dt>Today</dt>
                      <dd className="tnum">{t.orders}</dd>
                    </div>
                  </dl>

                  {manage ? (
                    /* One form per card: every button shares the hidden table
                       id and overrides only the action. A healthy card has no
                       filled button; the fill is reserved for the one card
                       that wants a decision. Rare, destructive steps sit
                       behind More so a row of twelve cards is not a control
                       panel. */
                    <form className="floor-card-actions">
                      <input type="hidden" name="tableId" value={t.id} />
                      {(t.qr === 'active' || t.qr === 'disabled') && (
                        <input
                          type="hidden"
                          name="active"
                          value={t.qr === 'disabled' ? 'true' : 'false'}
                        />
                      )}

                      {t.qr === 'no-code' ? (
                        <>
                          <SubmitButton
                            formAction={rotateQrAction}
                            data-table-action="create"
                            size="sm"
                            pendingLabel="Creating…"
                          >
                            Create code
                          </SubmitButton>
                          <SubmitButton
                            formAction={restoreQrAction}
                            data-table-action="restore"
                            tone="quiet"
                            size="sm"
                            pendingLabel="Restoring…"
                          >
                            Restore previous
                          </SubmitButton>
                        </>
                      ) : null}

                      {t.qr === 'disabled' ? (
                        <SubmitButton
                          formAction={setTableActiveAction}
                          data-table-action="toggle"
                          size="sm"
                          pendingLabel="Enabling…"
                        >
                          Enable
                        </SubmitButton>
                      ) : null}

                      {t.qr !== 'no-code' ? (
                        <a
                          href={t.scanUrl ?? '/menu'}
                          target="_blank"
                          rel="noreferrer"
                          data-table-action="preview"
                          className={btn('quiet', 'sm')}
                        >
                          Preview
                        </a>
                      ) : null}

                      {t.qr === 'active' ? (
                        <SubmitButton
                          formAction={rotateQrAction}
                          data-table-action="rotate"
                          tone="quiet"
                          size="sm"
                          pendingLabel="Replacing…"
                        >
                          New code
                        </SubmitButton>
                      ) : null}

                      {t.qr === 'disabled' && t.token ? (
                        <SubmitButton
                          formAction={rotateQrAction}
                          data-table-action="rotate"
                          tone="quiet"
                          size="sm"
                          pendingLabel="Replacing…"
                        >
                          New code
                        </SubmitButton>
                      ) : null}

                      <details className="floor-more">
                        <summary className={btn('quiet', 'sm')}>More</summary>
                        <div className="floor-more-panel">
                          {t.qr === 'active' ? (
                            <SubmitButton
                              formAction={setTableActiveAction}
                              data-table-action="toggle"
                              tone="quiet"
                              size="sm"
                              pendingLabel="Disabling…"
                            >
                              Disable
                            </SubmitButton>
                          ) : null}
                          {t.qr === 'active' ? (
                            <ConfirmSubmit
                              formAction={revokeQrAction}
                              data-table-action="revoke"
                              size="sm"
                              tone="danger"
                              question={`Revoke ${t.code}? Its printed card stops working.`}
                              confirmLabel="Revoke it"
                            >
                              Revoke
                            </ConfirmSubmit>
                          ) : null}
                          <ConfirmSubmit
                            formAction={deleteTableAction}
                            data-table-action="delete"
                            size="sm"
                            tone="danger"
                            question={`Delete ${t.code}? This removes the table${t.orders > 0 ? ' (archived if it has orders)' : ''}.`}
                            confirmLabel={t.orders > 0 ? 'Archive it' : 'Delete it'}
                          >
                            Delete
                          </ConfirmSubmit>
                        </div>
                      </details>
                    </form>
                  ) : (
                    /* No database, no controls: dead buttons under every card
                       taught that the codes were manageable. */
                    <p className="floor-card-locked">
                      Sample card — connect the database to manage codes.
                    </p>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      )}

      {/* The end of the floor, where the destructive step belongs. */}
      {live && counts.all > 0 ? (
        <RemoveAllTables action={removeAllTablesAction} total={counts.all} />
      ) : null}
    </>
  );
}
