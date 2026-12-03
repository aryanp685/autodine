'use client';

/**
 * "Add tables": a button that opens the batch form.
 *
 * A <details>/<summary> would toggle for free, but a summary is not a button
 * to assistive tech or to a browser check — it has its own disclosure role.
 * This is a plain button with aria-expanded, so "Add tables" is a button by
 * every measure and the form is mounted only while it is open.
 */
import { useState } from 'react';
import { btn } from '@/components/owner/chrome';
import { SubmitButton } from '@/components/owner/SubmitButton';

export function AddTablesPanel({
  action,
}: {
  action: (formData: FormData) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className={open ? 'add-tables add-tables-open' : 'add-tables'}>
      <button
        type="button"
        className={btn('accent', 'md')}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        Add tables
      </button>
      {open ? (
        <form action={action} className="add-tables-form">
          <label className="add-tables-field">
            <span>Name (optional)</span>
            <input
              type="text"
              name="name"
              maxLength={32}
              placeholder="Blank — next T number"
              autoComplete="off"
            />
          </label>
          <label className="add-tables-field add-tables-narrow">
            <span>Seats each</span>
            <input type="number" name="seats" min={1} max={50} defaultValue={4} />
          </label>
          <label className="add-tables-field add-tables-narrow">
            <span>How many</span>
            <input type="number" name="count" min={1} max={50} defaultValue={1} />
          </label>
          {/* A form that creates rows: pressing twice on a slow network would
              otherwise create two batches. */}
          <SubmitButton pendingLabel="Adding…" size="md">
            Add
          </SubmitButton>
          <p className="add-tables-hint">
            A name numbers the batch — “Patio” gives Patio 1, Patio 2. Leave it blank to
            continue T1, T2, T3. Every new table gets its own QR code, ready to print.
          </p>
        </form>
      ) : null}
    </div>
  );
}
