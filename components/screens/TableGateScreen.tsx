import Link from 'next/link';
import { GuestNote, GuestNoteActions, GuestNoteCta, GuestNoteGhost, GuestNoteText } from '@/components/GuestNote';

/**
 * Shown instead of a menu when the guest has not proved they are at a table.
 *
 * WHY A SCREEN AND NOT A 404
 *
 * This used to be no screen at all: /menu rendered the real menu for anyone
 * who opened the link, and only the table badge depended on the session. A
 * forwarded link worked, so the menu was a public web page with an ordering
 * form attached and nothing saying otherwise.
 *
 * The menu now needs a verified table, which means the ordinary case -- a
 * guest pasting a link, or opening one from a message -- has to be told
 * something true and useful. "Not found" would be a lie: the restaurant is
 * right there. It is the table that is missing.
 *
 * Three states, three sentences:
 *
 *   none         never scanned. The fix is the QR code on the table.
 *   stale        had a session, it has ended or was never for this table.
 *                Offer the code form again when we still know which card.
 *   unavailable  the database could not be asked. Not the guest's fault, and
 *                re-scanning would fail the same way, so say "try again".
 */
export type TableGateReason = 'none' | 'stale' | 'unavailable';

const COPY: Record<TableGateReason, { title: string; detail: string }> = {
  none: {
    title: 'Open this menu from your table',
    detail: 'Scan the QR code on your table to see the menu and order.',
  },
  stale: {
    title: 'Your table session has ended',
    detail: 'Scan the QR code on your table again to keep ordering.',
  },
  unavailable: {
    title: 'We could not check your table',
    detail: 'Please try again in a moment, or order with staff.',
  },
};

export function TableGateScreen({
  reason,
  verifyHref,
}: {
  reason: TableGateReason;
  /** Back to /t/<card token>, when the session still remembers which card it was. */
  verifyHref?: string | null;
}) {
  const copy = COPY[reason];

  // Where this screen sits in the flow. A guest who never scanned is on the
  // first step; a stale session re-enters through the card so its current mode
  // decides whether digits or a scan are needed.
  return (
    <GuestNote
      eyebrow="Table access"
      title={copy.title}
      steps={reason === 'none' || reason === 'stale' ? 'scan' : 'code'}
      foot={
        <>
          Behind the counter? Your own menu lives in the{' '}
          <Link href="/dashboard/menus">dashboard</Link>.
        </>
      }
    >
      <GuestNoteText>{copy.detail}</GuestNoteText>

      <GuestNoteActions>
        {/* Re-open the card through its current database policy. The route
            decides whether this is code mode, scan mode, or a dead card. */}
        {verifyHref ? <GuestNoteCta href={verifyHref}>Try this table again</GuestNoteCta> : null}
        {/* Not able to scan? There is still something to look at, and it is
            labelled as a sample rather than as this restaurant's menu. */}
        <GuestNoteGhost href="/demo/menu">See what a menu looks like</GuestNoteGhost>
      </GuestNoteActions>
    </GuestNote>
  );
}
