'use client';

/**
 * The customer's cart.
 *
 * It remembers item ids and quantities, and nothing else -- no names, no
 * prices. localStorage belongs to the customer and can be edited freely, so
 * nothing stored here is trusted: the cart is a list of intentions, and every
 * amount shown or charged is read back from the database at the time it is
 * needed. A price kept in the browser is a price a customer can set.
 *
 * It is keyed by restaurant slug. One cart spanning two kitchens would let a
 * dish ordered in one turn up on another's bill.
 *
 * Quantities survive a reload, which an in-memory cart did not: a diner who
 * refreshes or locks their phone mid-order should not lose the order.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  addLine,
  cartKey,
  parseCart,
  removeLine,
  serialiseCart,
  setQty as setLineQty,
  totalQty,
  type StoredLine,
} from '@/lib/cart-storage';

export type { StoredLine };

type CartApi = {
  /** Item ids, portions and quantities only. Names and prices come from the server. */
  lines: StoredLine[];
  /**
   * Adds one, or `by` when the dish was added from a quantity stepper.
   *
   * `variantId` is the chosen portion. It identifies the line as much as the
   * item does: a half plate and a full plate of the same dish are two lines,
   * because they are two different prices. `addonIds` does the same job for
   * extras: a naan with cheese and a plain naan are two lines.
   */
  add: (itemId: string, by?: number, variantId?: string, addonIds?: string[]) => void;
  remove: (itemId: string, variantId?: string, addonIds?: string[]) => void;
  /**
   * Drops every line of the named dishes at once.
   *
   * Needed because the cart screen has to clear out a list of things that are
   * no longer on the menu, and calling `remove` in a loop would lose all but
   * the last: each call closes over the same `lines` from the render it
   * belongs to, so the second write starts from the pre-removal cart again.
   */
  removeItems: (itemIds: string[]) => void;
  setQty: (itemId: string, qty: number, variantId?: string, addonIds?: string[]) => void;
  clear: () => void;
  /**
   * Replace the cart with a known list, in one write.
   *
   * Added for "order these again": the remembered dishes have to become the
   * cart exactly, not be merged into whatever was in it. Calling `add` per
   * line would do the wrong thing twice over — it merges with an existing
   * line's quantity, and each call would close over the same pre-restore
   * `lines`, so all but the last would be lost.
   */
  restore: (lines: StoredLine[]) => void;
  count: number;
  /**
   * False until the stored cart has been read. The server renders an empty
   * cart, so anything that counts items has to wait rather than flashing zero
   * over a cart that is not empty.
   */
  ready: boolean;
};

const Ctx = createContext<CartApi | null>(null);

export function CartProvider({
  children,
  slug,
}: {
  children: React.ReactNode;
  /** Restaurant the cart belongs to. */
  slug?: string;
}) {
  const [lines, setLines] = useState<StoredLine[]>([]);
  const [ready, setReady] = useState(false);

  const key = cartKey(slug?.trim() || 'demo');

  // Read after mount, not during render: the server has no localStorage, and
  // reading it while rendering would produce markup that cannot match.
  useEffect(() => {
    setReady(false);
    try {
      setLines(parseCart(window.localStorage.getItem(key)));
    } catch {
      // Private browsing and disabled storage both throw here. An empty cart
      // is the right answer -- the order can still be placed, it just will not
      // survive a reload.
      setLines([]);
    }
    setReady(true);
  }, [key]);

  // Write on change, but not before the first read, or the stored cart would
  // be overwritten by the empty one rendered on the server.
  const persist = useCallback(
    (next: StoredLine[]) => {
      setLines(next);
      try {
        if (next.length === 0) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, serialiseCart(next));
      } catch (error) {
        // The comment above stays true: the cart still works for this page
        // view. What is new is the signal -- quota and blocked storage are
        // different failure stories for the monitoring feed, and neither one
        // ever includes the cart contents.
        const name = typeof error === 'object' && error !== null && 'name' in error
          ? (error as { name?: string }).name
          : undefined;
        const reason = name === 'QuotaExceededError' ? 'quota' : 'blocked';
        console.warn(
          `[autodine:alert] ${JSON.stringify({
            event: 'cart_storage_unavailable',
            kind: 'cart_storage_unavailable',
            severity: 'warning',
            reason,
          })}`,
        );
      }
    },
    [key]
  );

  const api = useMemo<CartApi>(
    () => ({
      lines,
      ready,
      add: (itemId, by = 1, variantId, addonIds) =>
        persist(addLine(lines, itemId, by, variantId, addonIds)),
      remove: (itemId, variantId, addonIds) =>
        persist(removeLine(lines, itemId, variantId, addonIds)),
      removeItems: (itemIds) => {
        const gone = new Set(itemIds);
        persist(lines.filter((line) => !gone.has(line.itemId)));
      },
      setQty: (itemId, qty, variantId, addonIds) =>
        persist(setLineQty(lines, itemId, qty, variantId, addonIds)),
      clear: () => persist([]),
      restore: (next) => persist(parseCart(serialiseCart(next))),
      count: totalQty(lines),
    }),
    [lines, ready, persist]
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

/**
 * The cart if there is one, otherwise null.
 *
 * For the few components whose job is an ENHANCEMENT — an offer to add the
 * same dishes again, say — and which must render nothing rather than throw if
 * they are mounted outside a provider (a screen rendered on its own, a test, a
 * page that has not mounted one). A missing cart is a reason to stay quiet, not
 * a reason to take the page down with it.
 */
export function useOptionalCart(): CartApi | null {
  return useContext(Ctx);
}

export function useCart() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
