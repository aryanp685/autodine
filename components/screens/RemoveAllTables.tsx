'use client';

/**
 * Remove every table, behind a typed phrase.
 *
 * Two reasons this is not a plain <details>: a closed <details> keeps its
 * children in the DOM (hidden but measurable, and reachable by a stray Tab),
 * and the phrase check is the only thing standing between an owner and every
 * code on the wall. Mounting the form only while open keeps the board clean,
 * and the server action re-checks the phrase regardless, because a form can be
 * posted without ever being opened.
 */
import { useState } from 'react';
import { SubmitButton } from '@/components/owner/SubmitButton';
import { btn } from '@/components/owner/kit';

export function RemoveAllTables({
  action,
  total,
}: {
  action: (formData: FormData) => Promise<void>;
  total: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className={open ? 'floor-danger floor-danger-open' : 'floor-danger'}>
      <button
        type="button"
        className={btn('danger', 'md')}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        Remove all tables
      </button>
      {open ? (
        <form action={action} className="floor-danger-panel">
          <p className="floor-danger-copy">
            Removes all {total} tables from the active floor. Tables with order or waiter-call
            history, or an active guest session, are archived and disabled; otherwise they are
            deleted. Archived tables' QR codes are revoked, so those printed cards stop accepting
            scans; create a new code before re-enabling a table. This cannot be undone from here.
          </p>
          <label className="floor-danger-field">
            <span>
              Type <strong>{total}</strong> — how many tables there are — to confirm
            </span>
            <input
              type="text"
              name="confirm"
              inputMode="numeric"
              placeholder={String(total)}
              autoComplete="off"
              spellCheck={false}
              required
            />
          </label>
          <SubmitButton tone="danger" size="sm" pendingLabel="Removing…">
            Remove all {total} tables
          </SubmitButton>
        </form>
      ) : null}
    </div>
  );
}
