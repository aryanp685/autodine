'use client';

import { useState, type ReactNode } from 'react';
import { FOCUS } from './style';

const notes = [
  { title: 'T07 ticket ready', body: 'Paneer butter masala and naan are on the pass.', ago: 'just now' },
  { title: 'T18 asked for the bill', body: 'QR guest, 52 minutes into the sitting.', ago: '4 min' },
];

/**
 * Notes for the floor manager.
 *
 * The bell is an anchor and the panel is shown by `:target`, so the first tap
 * opens it before React has attached anything. The unread count is React
 * state, which is what makes this page a live app rather than a static
 * document.
 */
export function BellMenu({ children }: { children: ReactNode }) {
  const [unread, setUnread] = useState(true);
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
        {children}
        <div className="relative hidden sm:block">
          <a
            href="#pass-notes"
            role="button"
            aria-label={unread ? 'Notifications, 2 unread' : 'Notifications, no unread'}
            aria-expanded={open}
            onClick={(event) => {
              event.preventDefault();
              setOpen((value) => !value);
            }}
            className={`relative grid size-9 place-items-center rounded-g border border-hair bg-card text-gink-64 hover:bg-paper-deep ${FOCUS}`}
          >
            <span aria-hidden="true">◔</span>
            {unread ? (
              <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-[color:var(--p-accent)]" />
            ) : null}
          </a>
        </div>
      </div>

      <div
        id="pass-notes"
        className="pc-notes mx-4 mb-3 rounded-g-lg border border-hair bg-card p-1 sm:mx-6 sm:mb-4"
        style={open ? { display: 'block' } : undefined}
        tabIndex={-1}
      >
        <div className="flex items-center justify-between px-3 py-2">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-gink-46">
            {unread ? 'Today · 2 unread' : 'Today'}
          </p>
          {unread ? (
            <button
              type="button"
              onClick={() => setUnread(false)}
              className={`rounded-g px-1.5 py-0.5 text-[0.6875rem] font-semibold text-[color:var(--p-accent-ink)] hover:bg-paper ${FOCUS}`}
            >
              Mark read
            </button>
          ) : null}
        </div>
        <ul>
          {notes.map((note) => (
            <li key={note.title} className="rounded-g px-3 py-2 hover:bg-paper">
              <p className="text-xs font-semibold text-gink">{note.title}</p>
              <p className="mt-0.5 text-xs text-gink-64">{note.body}</p>
              <p className="mt-1 text-[0.6875rem] text-gink-46">{note.ago}</p>
            </li>
          ))}
        </ul>
        <a
          href="#pass-main"
          className={`mx-1 mb-1 block rounded-g px-2 py-1.5 text-center text-[0.6875rem] font-semibold text-gink-64 hover:bg-paper ${FOCUS}`}
        >
          Close
        </a>
      </div>
    </>
  );
}
