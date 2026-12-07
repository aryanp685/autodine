'use client';

/**
 * One bit of page state: "this screen may not save".
 *
 * A page that mounts `<OwnerPage locked>` says its writes are off — the menu
 * editor does that when the caller is not an owner/manager or the account's
 * plan gate has closed. Every `SubmitButton` and `ConfirmSubmit` underneath
 * reads it and disables itself, so the person cannot start a save the database
 * will refuse (which used to surface as a raw row-level-security message).
 *
 * It is a display hint, never the gate: the roles and the account gate are
 * checked again by RLS on the write itself. The default is `false`, so every
 * other screen is unchanged by this file existing.
 */

import { createContext, useContext, type ReactNode } from 'react';

export const WriteLockContext = createContext(false);

/**
 * The provider has to live in this client module: a context object is
 * `undefined` when a server component tries to render `.Provider` from a
 * `'use client'` file (which took the menu page down once).
 */
export function WriteLockProvider({ locked, children }: { locked: boolean; children: ReactNode }) {
  return <WriteLockContext.Provider value={locked}>{children}</WriteLockContext.Provider>;
}

export function useWriteLocked(): boolean {
  return useContext(WriteLockContext);
}
