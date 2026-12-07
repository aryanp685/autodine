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

import { createContext, useContext } from 'react';

export const WriteLockContext = createContext(false);

export function useWriteLocked(): boolean {
  return useContext(WriteLockContext);
}
