'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { counterQueue, restaurant } from '@/lib/demo-data';
import { browserStorage } from '@/lib/guest-orders';
import {
  readPendingCounterOrders,
  removePendingCounterOrder,
  upsertPendingCounterOrder,
  type PendingCounterOrder,
} from '@/lib/order-recovery';
import type { CashierScreenData, CounterOrder } from '@/lib/db/cashier-screen';
import { OrderKotPrintButton } from '@/components/kot/KotPrintButton';
// Value import, so it comes from the database-free module. Importing
// COUNTER_METHODS from lib/db/cashier-screen would pull lib/supabase/server
// into the browser bundle -- type-only imports there are fine, this is not.
import {
  COUNTER_METHODS,
  COUNTER_METHOD_LABEL,
  SPLIT_METHODS,
  SPLIT_METHOD_LABEL,
  type CounterMethod,
  type SplitMethod,
} from '@/lib/payment-methods';
import {
  applyBillingAdjustmentAction,
  applyCouponAction,
  createCounterOrderAction,
  recordPaymentAction,
  recordRefundAction,
  recordSplitPaymentAction,
  splitBillAction,
} from '@/app/(staff)/cashier/actions';
import { CloseSessionButton } from '@/components/owner/CloseSessionButton';
import { KpiIcon, KpiWave } from '@/components/owner/KpiGlyph';
import { formatCounterMoney, paiseToRupees, rupeesToPaise } from '@/lib/money';
import { cancelStaffOrderAction } from '@/app/orders/actions';
import { SignInPrompt } from '@/components/SignInPrompt';
import { useInStaffShell } from '@/components/owner/StaffShell';
import {
  PageHead,
  SectionHead,
  Card,
  Panel,
  btn,
  Dot,
  Tag,
  Empty,
  Notice,
  Segmented,
} from '@/components/owner/chrome';

/** One row in the queue, in the shape the locked markup renders. */
type CounterDraftLine = { itemId: string; variantId?: string; qty: number };

type QueueRow = {
  key: string;
  /** Database UUID. Absent on demo rows, which therefore cannot be paid. */
  orderId?: string;
  sessionId?: string | null;
  sessionOrderCount?: number;
  code: string;
  table: string;
  at: string;
  state: string;
  total: number;
  outstanding: number;
  outstandingPaise: number;
  paid: number;
  items: string;
  lineItems?: CounterOrder['lineItems'];
  pendingOnline: boolean;
  channel?: string;
  subtotalPaise?: number;
  discountPaise?: number;
  discountReason?: string | null;
  couponCode?: string | null;
  isComplimentary?: boolean;
  serviceChargePaise?: number;
  packagingChargePaise?: number;
  deliveryChargePaise?: number;
  roundOffPaise?: number;
  taxPaise?: number;
  totalPaise?: number;
  paidPaise?: number;
  recordedPayments?: CounterOrder['recordedPayments'];
};

function fromDemo(order: (typeof counterQueue)[number]): QueueRow {
  return {
    key: order.id,
    code: order.id,
    table: order.table,
    at: order.at,
    state: order.state,
    total: order.total,
    // Demo rows are never partly paid, so everything is still owed.
    outstanding: order.total,
    outstandingPaise: rupeesToPaise(order.total),
    paid: 0,
    items: order.items,
    pendingOnline: false,
  };
}

function counterLineKey(itemId: string, variantId?: string): string {
  return `${itemId}::${variantId ?? ''}`;
}

function fromLive(order: CounterOrder): QueueRow {
  return {
    key: order.id ?? order.code,
    orderId: order.id,
    sessionId: order.sessionId,
    sessionOrderCount: order.sessionOrderCount,
    code: order.code,
    table: order.table,
    at: order.at,
    state: order.state,
    total: order.total,
    outstanding: order.outstanding,
    outstandingPaise: order.outstandingPaise ?? rupeesToPaise(order.outstanding),
    paid: order.paid,
    items: order.items,
    lineItems: order.lineItems,
    pendingOnline: order.pendingOnline === true,
    channel: order.channel,
    subtotalPaise: order.subtotalPaise,
    discountPaise: order.discountPaise,
    discountReason: order.discountReason,
    couponCode: order.couponCode,
    isComplimentary: order.isComplimentary,
    serviceChargePaise: order.serviceChargePaise,
    packagingChargePaise: order.packagingChargePaise,
    deliveryChargePaise: order.deliveryChargePaise,
    roundOffPaise: order.roundOffPaise,
    taxPaise: order.taxPaise,
    totalPaise: order.totalPaise,
    paidPaise: order.paidPaise,
    recordedPayments: order.recordedPayments,
  };
}

/**
 * Random UUID, with a fallback for browsers that gate crypto.randomUUID to
 * secure contexts. The key only needs to be unique per attempt, not
 * cryptographic -- its job is to let the database recognise a retry, not to
 * be unguessable. Any collision would have to happen between two attempts on
 * the same order within seconds.
 */
function newIdempotencyKey(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random()
    .toString(16)
    .slice(2)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
}

/* ============================================================================
   Counter / cashier

   Cash, card and UPI. All three go through one database function,
   record_counter_payment (migration 0004). None of them process anything:
   the guest pays on a terminal or by scanning a code, and this screen records
   that it happened. No provider is contacted.

   The amount is never typed in. The function accepts exactly the outstanding
   balance and nothing else, so there is no "amount received" and no change to
   compute -- the server works the figure out from the order and any payments
   already recorded against it.

   THREE THINGS THIS SCREEN COULD NOT DO, NOW FIXED

   1. It could not be left. The counter rendered no navigation at all -- no
      bar, no sign-out, no way back to the dashboard -- so a cashier's only
      exit was the browser's back button. The bar is now rendered by the
      server page and passed in as `nav`: this component is a Client
      Component, and the sign-out form inside the bar is a server action, so
      it cannot be imported from here without dragging server-only modules
      into the browser bundle.

   2. The cashier could not choose a ticket. `order` was `visible[0]`, full
      stop, so the queue could only ever be settled oldest-first. With a guest
      at the counter holding order #4 of six, there was nothing to press.

   3. In demo mode the settle button was disabled and said nothing about why:
      demo rows have no database id, so a preview queue could never be
      cleared. The preview now settles locally, says that it recorded
      nothing, and the reset button brings the queue back -- the same honesty
      the kitchen board uses for its sample tickets.

   And a fourth, quieter one: `data.blocked` was returned by the loader and
   never rendered, so a signed-out visitor saw an empty counter and no
   explanation. That is what "the restaurant has no orders" looks like.
   ========================================================================== */
function emptySplits(): Array<{ method: SplitMethod; amountRupees: string; splitLabel: string }> {
  return [
    { method: 'cash', amountRupees: '', splitLabel: '' },
    { method: 'upi', amountRupees: '', splitLabel: '' },
  ];
}

export function Cashier({
  data,
  nav,
  focus,
}: {
  data?: CashierScreenData | null;
  /** The shared app bar, rendered by the server page. */
  nav?: ReactNode;
  /**
   * The bill the ledger asked for, from `?order=`.
   *
   * The order ledger and the counter are the same queue seen twice: a row with
   * money due says "Collect", and that has to land on THAT ticket rather than
   * on whichever one happens to be oldest.
   */
  focus?: string;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<CounterMethod>('cash');
  const [upiRefDraft, setUpiRefDraft] = useState<{ orderKey: string; value: string } | null>(null);
  // A UPI reference is scoped to one ticket. Switching methods or tickets
  // clears it so a previous guest's TRN can never be attached to this payment.
  const [message, setMessage] = useState('');
  const [paymentReceiptUrl, setPaymentReceiptUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [settling, setSettling] = useState<string[]>([]);
  /**
   * Tickets this screen has already taken money for.
   *
   * The queue it filters is the one the server drew. Until `router.refresh()`
   * answers with a queue that no longer holds them, a settled ticket would
   * reappear with its old balance and a live "Record cash" button -- inviting
   * a second tap on money already collected. The database refuses that second
   * write, but the counter must not ask twice. Cleared when fresh data lands.
   */
  const [settledNow, setSettledNow] = useState<string[]>([]);
  /** Orders settled or cancelled locally, in demo mode only. */
  const [demoDone, setDemoDone] = useState<string[]>([]);
  /** Which ticket the cashier is looking at. Null means "the oldest one". */
  const [selectedKey, setSelectedKey] = useState<string | null>(focus?.trim() || null);
  const [queueSearch, setQueueSearch] = useState('');
  /** Has the cashier explicitly moved on from the requested ticket? */
  const [focusDismissed, setFocusDismissed] = useState(false);
  /** The order the cashier has asked to cancel, before they confirm. */
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isQueueRefreshPending, startQueueRefreshTransition] = useTransition();

  // Billing Spec v2.0 counter POS panels
  const [showNewOrder, setShowNewOrder] = useState(false);
  const [newChannel, setNewChannel] = useState<'dine_in' | 'takeaway' | 'delivery'>('dine_in');
  const [newTableId, setNewTableId] = useState(data?.tables?.[0]?.id ?? '');
  const [newLines, setNewLines] = useState<CounterDraftLine[]>([]);
  const [menuSearch, setMenuSearch] = useState('');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newNote, setNewNote] = useState('');
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [pendingCounterOrders, setPendingCounterOrders] = useState<PendingCounterOrder[]>([]);
  const [retryingPendingKey, setRetryingPendingKey] = useState<string | null>(null);
  const counterDraftKeyRef = useRef<string | null>(null);
  const counterSubmitGuardRef = useRef(false);

  const [showAdjust, setShowAdjust] = useState(false);
  const [adjDiscount, setAdjDiscount] = useState('');
  const [adjDiscountReason, setAdjDiscountReason] = useState('');
  const [adjService, setAdjService] = useState('');
  const [adjPackaging, setAdjPackaging] = useState('');
  const [adjDelivery, setAdjDelivery] = useState('');
  const [adjRoundOff, setAdjRoundOff] = useState(false);
  const [adjComplimentary, setAdjComplimentary] = useState(false);
  const [adjCompReason, setAdjCompReason] = useState('');
  const [savingAdjust, setSavingAdjust] = useState(false);

  const [splitMode, setSplitMode] = useState(false);
  const [splits, setSplits] = useState(emptySplits);

  const [refundPaymentId, setRefundPaymentId] = useState(data?.refundablePayments?.[0]?.paymentId ?? '');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);
  const refundInFlight = useRef(false);
  const refundAttempt = useRef<{ draft: string; key: string } | null>(null);
  const [refundError, setRefundError] = useState('');
  const validRefundPayment = data?.refundablePayments?.some((p) => p.paymentId === refundPaymentId);

  const [couponInput, setCouponInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);

  const [showSplitBill, setShowSplitBill] = useState(false);
  const [splitQtyByItem, setSplitQtyByItem] = useState<Record<string, number>>({});
  const [splitBillBusy, setSplitBillBusy] = useState(false);

  /**
   * One key per order in flight, reused if the same attempt is retried. Kept
   * in a ref rather than state: it is an implementation detail of talking to
   * the database, and changing it must never re-render the queue.
   */
  const keys = useRef<Record<string, string>>({});

  useEffect(() => {
    setUpiRefDraft(null);
  }, [method]);

  /**
   * Tickets with a payment write in flight.
   *
   * `isPending` is a render flag: two taps inside the same frame both read
   * `false` and both start a transition. The idempotency key makes the second
   * one harmless at the database, but "harmless" still means a second round
   * trip and a second voice in the room saying it worked. A ref is read at the
   * moment of the tap, which is the only place a double tap can be stopped.
   */
  const paying = useRef<Set<string>>(new Set());

  const live = Boolean(data);
  const blocked = data?.blocked;
  const isWaiter = data?.role === 'waiter';
  const outletId = data?.restaurantId ?? '';

  useEffect(() => {
    if (!live || !outletId) return;
    setPendingCounterOrders(readPendingCounterOrders(browserStorage(), outletId));
  }, [live, outletId]);
  const queue: QueueRow[] = live
    ? (data?.queue ?? []).map(fromLive)
    : counterQueue
        .map(fromDemo)
        .filter((row) => !demoDone.includes(row.key));

  // A row being paid disappears at once: the cashier has the money in hand
  // and must not be able to take it twice. If the write fails the id comes
  // back off this list and the row returns with the error shown.
  const visible = queue.filter(
    (row) => !settling.includes(row.key) && !settledNow.includes(row.key),
  );
  const normalizedQueueSearch = queueSearch.trim().toLowerCase();
  const terms = normalizedQueueSearch.split(/\s+/);
  const filteredVisible = normalizedQueueSearch
    ? visible.filter((row) => {
        const ticket = `#${row.code} ${row.table} ${row.items} ${row.state} ${row.channel ?? ''}`.toLowerCase();
        return terms.every(term => ticket.includes(term));
      })
    : visible;
  // The refreshed queue is the authority again: once it arrives, a ticket it
  // still lists (a part payment) belongs back on screen with its new balance.
  const lastQueueData = useRef(data);
  useEffect(() => {
    if (lastQueueData.current === data) return;
    lastQueueData.current = data;
    setSettledNow([]);
  }, [data]);
  /** A stale ledger link must never silently fall back to another order. */
  const wanted = focus?.trim() || null;
  const selectedOrder = selectedKey
    ? filteredVisible.find((row) => row.key === selectedKey || row.code === selectedKey)
    : undefined;
  // With no deep link or prior selection, the default cashier view opens the
  // oldest visible ticket. An explicit selection never falls through to a
  // different ticket if it disappears or is filtered out.
  const order = selectedOrder ?? (!wanted && selectedKey === null ? filteredVisible[0] : undefined);
  // A search, refresh or direct tap can change the active ticket. Reset
  // before rendering its controls. Preserve edits on same-ticket refreshes.
  const [draftTicket, setDraftTicket] = useState(order?.key);
  if (order && draftTicket !== order.key) {
    setDraftTicket(order.key);
    setShowAdjust(false);
    setCouponInput('');
    setShowSplitBill(false);
    setSplitQtyByItem({});
    setSplitMode(false);
    setSplits(emptySplits());
    setConfirmCancel(null);
  }
  const currentUpiRef =
    order && upiRefDraft?.orderKey === order.key ? upiRefDraft.value : '';
  const focusMissing = Boolean(
    wanted &&
      !focusDismissed &&
      !visible.some((row) => row.key === wanted || row.code === wanted),
  );
  const selectedMissing = Boolean(
    selectedKey &&
      !focusMissing &&
      !visible.some((row) => row.key === selectedKey || row.code === selectedKey),
  );
  const outstandingPaise = useMemo(
    () => visible.reduce((sum, item) => sum + item.outstandingPaise, 0),
    [visible],
  );
  const matchingMenuItems = (data?.menuItems ?? []).filter((item) => {
    const query = menuSearch.trim().toLowerCase();
    return !query || item.name.toLowerCase().includes(query) || item.variants.some((variant) => variant.name.toLowerCase().includes(query));
  });
  const newOrderSubtotalPaise = useMemo(
    () =>
      newLines.reduce((sum, line) => {
        const item = data?.menuItems?.find((option) => option.id === line.itemId);
        const variant = item?.variants.find((option) => option.id === line.variantId);
        return sum + (variant?.pricePaise ?? item?.pricePaise ?? 0) * line.qty;
      }, 0),
    [data?.menuItems, newLines],
  );

  /** After an intentional settle/cancel, explicitly advance instead of leaving
   * a stale selection (or making a stale deep link fall through implicitly). */
  const advanceAfterOrderLeavesQueue = (orderKey: string) => {
    setSelectedKey(filteredVisible.find((row) => row.key !== orderKey)?.key ?? null);
    setFocusDismissed(true);
    setConfirmCancel(null);
    setUpiRefDraft(null);
  };

  const recordPayment = () => {
    if (!order) return;
    if (paying.current.has(order.key)) return;
    paying.current.add(order.key);
    // Released in every exit path below; the sample path is synchronous, the
    // live one releases when the write answers.
    const release = () => paying.current.delete(order.key);
    setError('');
    setMessage('');
    setPaymentReceiptUrl(null);

    // No database row means nothing can be written. In a preview that is
    // expected, so the row is settled in this browser only and the screen
    // says exactly that -- a disabled button with no explanation is how a
    // demo reads as broken.
    if (!order.orderId) {
      release();
      if (!live) {
        setDemoDone((current) => [...current, order.key]);
        advanceAfterOrderLeavesQueue(order.key);
        setMessage(
          `${order.code} marked paid in this preview. Nothing was recorded and no money changed hands.`,
        );
        return;
      }
      setError('This ticket has no database id, so a payment cannot be recorded against it.');
      return;
    }

    const paidId = order.orderId;

    // Reuse the key if this exact attempt failed before, so a retry is
    // recognised as a retry instead of starting a second payment.
    if (!keys.current[paidId]) keys.current[paidId] = newIdempotencyKey();

    setSettling((current) => [...current, paidId]);

    startTransition(async () => {
      try {
        const result = await recordPaymentAction({
          orderId: paidId,
          method,
          idempotencyKey: keys.current[paidId],
          upiRef: method === 'upi' ? currentUpiRef.trim() || undefined : undefined,
        });

        release();

        if (!result.ok) {
          setSettling((current) => current.filter((id) => id !== paidId));
          setError(result.error);
          return;
        }

        // Success: the key has done its job, so the next order gets a fresh one.
        delete keys.current[paidId];
        // Off the in-flight list, onto the settled one, and the server is asked
        // for the queue again. The ticket stays hidden until that answer lands --
        // showing it for one render would offer the same bill a second time.
        setSettling((current) => current.filter((id) => id !== paidId));
        setSettledNow((current) => (current.includes(paidId) ? current : [...current, paidId]));
        advanceAfterOrderLeavesQueue(order.key);
        setMessage(result.message);
        setPaymentReceiptUrl(result.paymentReceiptUrl ?? null);
        router.refresh();
      } catch {
        release();
        setSettling((current) => current.filter((id) => id !== paidId));
        setError(
          'The connection was interrupted before the payment could be confirmed. Refresh the queue or retry safely; the same attempt key prevents a duplicate.',
        );
      }
    });
  };

  /**
   * Cancel the selected order.
   *
   * Two taps, and the confirmation names what is being cancelled: at a busy
   * counter "Cancel" next to "Record cash" is one slip away from throwing
   * away a guest's order.
   *
   * The row leaves the queue immediately and the server is re-read, because a
   * cancelled order must not be settleable -- taking money for food that will
   * never arrive is the worst outcome this screen can produce.
   */
  // Network failures reject the action promise instead of returning its
  // normal error result. Release the controls and reconcile before retrying.
  const unconfirmedChange = () => {
    router.refresh();
    return { ok: false as const, error: 'Change not confirmed. Check the current ticket before trying again.' };
  };

  const cancelOrder = async () => {
    if (!order) return;

    /* Two taps for EVERY ticket, sample rows included.
     *
     * The confirmation below is the slip guard ("Cancel" next to "Record
     * cash" is one mistake away from throwing away a guest's order), and it
     * used to be skipped entirely for demo rows: they have no database id,
     * and the id-keyed guard came after the demo branch — so one stray tap
     * cancelled a sample ticket with nothing named and nothing asked. The
     * kitchen board has always confirmed before cancelling its sample
     * tickets; the counter now matches, keyed on the id where there is one
     * and the row's own key where there is not. */
    const cancelTarget = order.orderId ?? order.key;
    if (confirmCancel !== cancelTarget) {
      setConfirmCancel(cancelTarget);
      return;
    }

    if (!order.orderId) {
      if (!live) {
        setDemoDone((current) => [...current, order.key]);
        advanceAfterOrderLeavesQueue(order.key);
        setMessage(`${order.code} cancelled in this preview. Nothing was recorded.`);
        return;
      }
      setConfirmCancel(null);
      setError('This ticket has no database id, so it cannot be cancelled here.');
      return;
    }

    const id = order.orderId;

    setError('');
    setMessage('');
    setCancelling(id);

    const result = await cancelStaffOrderAction({ orderId: id }).catch(unconfirmedChange);

    setCancelling(null);
    setConfirmCancel(null);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setSettling((current) => [...current, id]);
    advanceAfterOrderLeavesQueue(order.key);
    setMessage(result.message);
    router.refresh();
  };

  const canManageRefunds = data?.role === 'owner' || data?.role === 'manager';

  const submitApplyCoupon = async (code: string) => {
    if (!order?.orderId || couponBusy) return;
    setError('');
    setMessage('');
    setCouponBusy(true);
    const res = await applyCouponAction({ orderId: order.orderId, code }).catch(unconfirmedChange);
    setCouponBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    // A late response must never fill the next ticket's coupon input.
    setCouponInput(current => current.trim().toUpperCase() === code.trim().toUpperCase() ? '' : current);
    setMessage(res.message);
    router.refresh();
  };

  const submitSplitOrder = async () => {
    if (!order?.orderId || !order.sessionId || splitBillBusy) return;
    setError('');
    setMessage('');
    setSplitBillBusy(true);
    const res = await splitBillAction({
      sourceSessionId: order.sessionId,
      orderIds: [order.orderId],
    }).catch(unconfirmedChange);
    setSplitBillBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setMessage(res.message);
    setShowSplitBill(false);
    router.refresh();
  };

  const submitSplitItems = async () => {
    if (!order?.orderId || !order.sessionId || splitBillBusy) return;
    const itemSplits = Object.entries(splitQtyByItem)
      .filter(([, qty]) => qty > 0)
      .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
    if (itemSplits.length === 0) {
      setError('Choose at least one item quantity to move to a separate bill.');
      return;
    }
    setError('');
    setMessage('');
    setSplitBillBusy(true);
    const res = await splitBillAction({
      sourceSessionId: order.sessionId,
      itemSplits,
    }).catch(unconfirmedChange);
    setSplitBillBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setMessage(res.message);
    setSplitQtyByItem({});
    setShowSplitBill(false);
    router.refresh();
  };

  const openAdjustForOrder = () => {
    if (!order) return;
    setAdjDiscount(order.discountPaise ? String(paiseToRupees(order.discountPaise)) : '');
    setAdjDiscountReason(order.discountReason ?? '');
    setAdjService(order.serviceChargePaise ? String(paiseToRupees(order.serviceChargePaise)) : '');
    setAdjPackaging(order.packagingChargePaise ? String(paiseToRupees(order.packagingChargePaise)) : '');
    setAdjDelivery(order.deliveryChargePaise ? String(paiseToRupees(order.deliveryChargePaise)) : '');
    setAdjRoundOff(Boolean(order.roundOffPaise));
    setAdjComplimentary(Boolean(order.isComplimentary));
    setAdjCompReason('');
    setShowAdjust((prev) => !prev);
  };

  const invalidateCounterDraftKey = () => {
    // A failed/uncertain submit may still be recoverable under the old key.
    // Editing creates a new payload, so it must get a different key while the
    // original snapshot stays in the pending-recovery list.
    counterDraftKeyRef.current = null;
  };

  const addMenuLine = (itemId: string, variantId?: string) => {
    invalidateCounterDraftKey();
    setNewLines((current) => {
      const existing = current.find(
        (line) => counterLineKey(line.itemId, line.variantId) === counterLineKey(itemId, variantId),
      );
      if (existing) {
        if (existing.qty >= 99) return current;
        return current.map((line) =>
          counterLineKey(line.itemId, line.variantId) === counterLineKey(itemId, variantId)
            ? { ...line, qty: line.qty + 1 }
            : line,
        );
      }
      return [...current, { itemId, ...(variantId ? { variantId } : {}), qty: 1 }];
    });
    setError('');
  };

  const updateMenuLineQuantity = (itemId: string, variantId: string | undefined, qty: number) => {
    invalidateCounterDraftKey();
    const key = counterLineKey(itemId, variantId);
    setNewLines((current) =>
      current.flatMap((line) => {
        if (counterLineKey(line.itemId, line.variantId) !== key) return [line];
        if (qty <= 0) return [];
        return [{ ...line, qty: Math.min(99, qty) }];
      }),
    );
  };

  const submitCounterOrder = async () => {
    if (creatingOrder || counterSubmitGuardRef.current) return;
    counterSubmitGuardRef.current = true;
    setError('');
    setMessage('');
    setCreatingOrder(true);

    const idempotencyKey = counterDraftKeyRef.current ?? newIdempotencyKey();
    counterDraftKeyRef.current = idempotencyKey;
    const nowIso = new Date().toISOString();
    const tableLabel =
      newChannel === 'dine_in'
        ? (data?.tables?.find((t) => t.id === newTableId)?.label ?? null)
        : null;
    const pendingEntry: PendingCounterOrder = {
      idempotencyKey,
      channel: newChannel,
      tableId: newChannel === 'dine_in' ? newTableId : null,
      tableLabel,
      lines: newLines,
      itemCount: newLines.reduce((sum, l) => sum + l.qty, 0),
      note: newNote,
      customerName: newCustomerName,
      customerPhone: newCustomerPhone,
      status: 'submitting',
      errorMessage: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    if (outletId) {
      setPendingCounterOrders(upsertPendingCounterOrder(browserStorage(), outletId, pendingEntry));
    }

    try {
      const res = await createCounterOrderAction({
        channel: newChannel,
        tableId: newChannel === 'dine_in' ? newTableId : null,
        lines: newLines,
        note: newNote,
        customerName: newCustomerName,
        customerPhone: newCustomerPhone,
        idempotencyKey,
      });
      if (!res.ok) {
        if (outletId) {
          setPendingCounterOrders(
            upsertPendingCounterOrder(browserStorage(), outletId, {
              ...pendingEntry,
              status: 'failed',
              errorMessage: res.error,
              updatedAt: new Date().toISOString(),
            }),
          );
        }
        setError(res.error);
        return;
      }
      if (outletId) {
        setPendingCounterOrders(removePendingCounterOrder(browserStorage(), outletId, idempotencyKey));
      }
      counterDraftKeyRef.current = null;
      setMessage(res.message);
      setNewLines([]);
      setNewNote('');
      setNewCustomerName('');
      setNewCustomerPhone('');
      setShowNewOrder(false);
      if (res.orderId) setSelectedKey(res.orderId);
      router.refresh();
    } catch {
      const msg = 'Network error while sending counter order — kept in pending queue for safe retry.';
      if (outletId) {
        setPendingCounterOrders(
          upsertPendingCounterOrder(browserStorage(), outletId, {
            ...pendingEntry,
            status: 'failed',
            errorMessage: msg,
            updatedAt: new Date().toISOString(),
          }),
        );
      }
      setError(msg);
    } finally {
      setCreatingOrder(false);
      counterSubmitGuardRef.current = false;
    }
  };

  const retryPendingCounterOrder = async (entry: PendingCounterOrder) => {
    if (retryingPendingKey) return;
    setRetryingPendingKey(entry.idempotencyKey);
    setError('');
    setMessage('');
    try {
      const res = await createCounterOrderAction({
        channel: entry.channel,
        tableId: entry.tableId,
        lines: entry.lines,
        note: entry.note,
        customerName: entry.customerName,
        customerPhone: entry.customerPhone,
        idempotencyKey: entry.idempotencyKey,
      });
      if (!res.ok) {
        if (outletId) {
          setPendingCounterOrders(
            upsertPendingCounterOrder(browserStorage(), outletId, {
              ...entry,
              status: 'failed',
              errorMessage: res.error,
              updatedAt: new Date().toISOString(),
            }),
          );
        }
        setError(res.error);
        return;
      }
      if (outletId) {
        setPendingCounterOrders(removePendingCounterOrder(browserStorage(), outletId, entry.idempotencyKey));
      }
      setMessage(res.message);
      if (res.orderId) setSelectedKey(res.orderId);
      router.refresh();
    } catch {
      setError('Still unable to reach the server. The order remains in your pending recovery queue.');
    } finally {
      setRetryingPendingKey(null);
    }
  };

  const submitAdjustments = async () => {
    if (!order?.orderId || savingAdjust) return;
    setError('');
    setMessage('');
    setSavingAdjust(true);
    const res = await applyBillingAdjustmentAction({
      orderId: order.orderId,
      discountRupees: adjDiscount || '0',
      discountReason: adjDiscountReason,
      serviceChargeRupees: adjService || '0',
      packagingChargeRupees: adjPackaging || '0',
      deliveryChargeRupees: adjDelivery || '0',
      roundOff: adjRoundOff,
      isComplimentary: adjComplimentary,
      complimentaryReason: adjCompReason,
    }).catch(unconfirmedChange);
    setSavingAdjust(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setMessage(res.message);
    setShowAdjust(false);
    router.refresh();
  };

  const submitSplitPayment = () => {
    if (!order?.orderId) return;
    if (paying.current.has(order.key)) return;
    paying.current.add(order.key);
    const release = () => paying.current.delete(order.key);
    setError('');
    setMessage('');
    setPaymentReceiptUrl(null);

    const paidId = order.orderId;
    if (!keys.current[paidId]) keys.current[paidId] = newIdempotencyKey();
    setSettling((current) => (current.includes(paidId) ? current : [...current, paidId]));

    startTransition(async () => {
      try {
        const res = await recordSplitPaymentAction({
          orderId: paidId,
          splits,
          idempotencyKey: keys.current[paidId],
        });
        release();
        if (!res.ok) {
          setSettling((current) => current.filter((id) => id !== paidId));
          setError(res.error);
          return;
        }
        delete keys.current[paidId];
        setSettling((current) => current.filter((id) => id !== paidId));
        setSettledNow((current) => (current.includes(paidId) ? current : [...current, paidId]));
        setMessage(res.message);
        setSplitMode(false);
        router.refresh();
      } catch {
        release();
        setSettling((current) => current.filter((id) => id !== paidId));
        setError(
          'The connection was interrupted before the payment could be confirmed. Refresh the queue or retry safely; the same attempt key prevents a duplicate.',
        );
      }
    });
  };

  const submitRefund = async () => {
    if (refundInFlight.current || !validRefundPayment) return;
    refundInFlight.current = true;
    setRefundError('');
    setError('');
    setMessage('');
    setRefundBusy(true);
    try {
      // A lost response can follow a committed refund. Reuse its attempt
      // until confirmation, but never attach the key to a different draft.
      const draft = JSON.stringify([refundPaymentId, refundAmount, refundReason]);
      if (refundAttempt.current?.draft !== draft) {
        refundAttempt.current = { draft, key: newIdempotencyKey() };
      }
      const res = await recordRefundAction({
        paymentId: refundPaymentId,
        amountRupees: refundAmount,
        reason: refundReason,
        idempotencyKey: refundAttempt.current.key,
      });
      if (!res.ok) {
        setRefundError(res.error);
        return;
      }
      refundAttempt.current = null;
      setMessage(res.message);
      setRefundAmount('');
      setRefundReason('');
      router.refresh();
    } catch {
      setRefundError('Refund status unknown. Check payment history before retrying the same refund.');
      router.refresh();
    } finally {
      refundInFlight.current = false;
      setRefundBusy(false);
    }
  };

  const outstandingNote = isWaiter
    ? visible.length === 1
      ? '1 active ticket'
      : `${visible.length} active tickets`
    : visible.length === 1
      ? '1 ticket awaiting payment'
      : `${visible.length} tickets awaiting payment`;

  // Is the rail already on screen, rendered by the staff layout?
  const inShell = useInStaffShell();

  /*
   * INSIDE THE SHELL OR ON ITS OWN.
   *
   * The counter is a Client Component that cannot import `DashboardBar` -- the
   * bar carries a server action for sign-out -- so its page renders the bar and
   * hands it down as `nav`. Since the staff layout now renders the shell once,
   * THIS screen must not render a second one: when the shell is above it, the
   * frame is already there, `nav` is already drawn, and this returns the
   * content with the counter's own narrower column.
   *
   * The 244px offset used to live here as well as in `OwnerPage`, which is how
   * the two drifted to 232 and 244 and put twelve pixels of the page underneath
   * the rail. There is now one frame in the application, so there is one
   * number.
   */
  const content = (
    <div
      className={
        inShell
          ? 'w-full min-w-0'
          : 'mx-auto w-full max-w-[1180px] px-4 pt-5 pb-20 sm:px-7 sm:pt-7 lg:px-8 lg:pt-9'
      }
    >
          {blocked ? (
            <PageHead
              kicker={
                <span className="inline-flex items-center gap-1.5">
                  <Dot tone="idle" />
                  Counter
                </span>
              }
              title="The counter"
              meta="Payments can only be recorded by a signed-in member of staff."
            />
          ) : (
            <>
              <header className="overview-welcome counter-hero">
                <div className="overview-welcome-copy">
                  <p className="overview-eyebrow">
                    <span aria-hidden="true" />
                    {live ? (isWaiter ? 'Waiter · live orders' : 'Counter · open') : 'Counter · rehearsal'}
                  </p>
                  <h1>{live ? data?.restaurantName || 'This restaurant' : restaurant.name}</h1>
                  <div className="overview-actions">
                    {live ? (
                      <button
                        type="button"
                        className="counter-action"
                        aria-expanded={showNewOrder}
                        onClick={() => setShowNewOrder((prev) => !prev)}
                      >
                        {showNewOrder ? 'Close counter entry' : '+ New counter order'}
                      </button>
                    ) : null}
                    <Link href="/dashboard/orders" className="staff-action-forest">
                      The ledger <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </div>
                <div className="overview-clock counter-clock">
                  <span className="overview-clock-label">{isWaiter ? 'Service queue' : 'At the counter'}</span>
                  <strong className="tnum">
                    {isWaiter ? `${visible.length} active` : `${formatCounterMoney(outstandingPaise)} outstanding`}
                  </strong>
                  <span>
                    {isWaiter
                      ? 'Prep status and items only · payment handled by cashier or manager'
                      : outstandingNote}
                  </span>
                  <span className="counter-live">
                    <Dot tone={live ? 'live' : 'idle'} />
                    {live ? (isWaiter ? 'Live orders loaded' : 'Ledger connected') : 'Preview · nothing saved'}
                  </span>
                </div>
              </header>

              {isWaiter ? (
                <section aria-label="Active orders at a glance" className="ledger-stats counter-stats">
                  <div className="ledger-stat counter-stat" data-tone="accent" data-live={visible.length > 0 ? 'true' : undefined}>
                    <div className="staff-kpi-row">
                      <KpiIcon name="clock" tone="orange" />
                      <div className="staff-kpi-body">
                        <span className="ledger-stat-label">Active tickets</span>
                        <strong className="ledger-stat-value tnum">{visible.length}</strong>
                      </div>
                    </div>
                    <KpiWave tone="orange" variant="a" id="waiter-pos-active" />
                  </div>
                  <div className="ledger-stat counter-stat" data-tone="ink">
                    <div className="staff-kpi-row">
                      <KpiIcon name="split" tone="pine" />
                      <div className="staff-kpi-body">
                        <span className="ledger-stat-label">New</span>
                        <strong className="ledger-stat-value tnum">
                          {visible.filter((row) => row.state.toLowerCase() === 'new').length}
                        </strong>
                      </div>
                    </div>
                    <KpiWave tone="green" variant="b" id="waiter-pos-new" />
                  </div>
                  <div className="ledger-stat counter-stat" data-tone="calm">
                    <div className="staff-kpi-row">
                      <KpiIcon name="clock" tone="forest" />
                      <div className="staff-kpi-body">
                        <span className="ledger-stat-label">Preparing</span>
                        <strong className="ledger-stat-value tnum">
                          {visible.filter((row) => row.state.toLowerCase() === 'preparing').length}
                        </strong>
                      </div>
                    </div>
                    <KpiWave tone="green" variant="c" id="waiter-pos-preparing" />
                  </div>
                  <div className="ledger-stat counter-stat" data-tone="calm">
                    <div className="staff-kpi-row">
                      <KpiIcon name="check" tone="orange" />
                      <div className="staff-kpi-body">
                        <span className="ledger-stat-label">Ready</span>
                        <strong className="ledger-stat-value tnum">
                          {visible.filter((row) => row.state.toLowerCase() === 'ready').length}
                        </strong>
                      </div>
                    </div>
                    <KpiWave tone="orange" variant="d" id="waiter-pos-ready" />
                  </div>
                </section>
              ) : (
                <section aria-label="Counter at a glance" className="ledger-stats counter-stats">
                  <div
                    className="ledger-stat counter-stat"
                    data-tone="accent"
                    data-live={visible.length > 0 ? 'true' : undefined}
                  >
                    <div className="staff-kpi-row">
                      <KpiIcon name="clock" tone="orange" />
                      <div className="staff-kpi-body">
                        <span className="ledger-stat-label">Awaiting payment</span>
                        <strong className="ledger-stat-value tnum">{visible.length}</strong>
                      </div>
                    </div>
                    <KpiWave tone="orange" variant="a" id="pos-wave-wait" />
                  </div>
                  <div className="ledger-stat ledger-stat--money counter-stat" data-tone="money">
                    <div className="staff-kpi-row">
                      <KpiIcon name="wallet" tone="forest" />
                      <div className="staff-kpi-body">
                        <span className="ledger-stat-label">To collect</span>
                        <strong className="ledger-stat-value tnum">{formatCounterMoney(outstandingPaise)}</strong>
                      </div>
                    </div>
                    <KpiWave tone="green" variant="b" id="pos-wave-due" />
                  </div>
                  <div className="ledger-stat counter-stat" data-tone="ink">
                    <div className="staff-kpi-row">
                      <KpiIcon name="split" tone="pine" />
                      <div className="staff-kpi-body">
                        <span className="ledger-stat-label">Partly paid</span>
                        <strong className="ledger-stat-value tnum">
                          {visible.filter((row) => row.paid > 0).length}
                        </strong>
                      </div>
                    </div>
                    <KpiWave tone="green" variant="c" id="pos-wave-part" />
                  </div>
                  <div className="ledger-stat counter-stat" data-tone="calm">
                    <div className="staff-kpi-row">
                      <KpiIcon name="check" tone="orange" />
                      <div className="staff-kpi-body">
                        <span className="ledger-stat-label">
                          {live ? 'Settled sittings' : 'Settled'}
                        </span>
                        <strong className="ledger-stat-value tnum">
                          {live ? (data?.settledSessions?.length ?? 0) : demoDone.length}
                        </strong>
                      </div>
                    </div>
                    <KpiWave tone="orange" variant="d" id="pos-wave-done" />
                  </div>
                </section>
              )}
            </>
          )}

          {blocked && <SignInPrompt reason={blocked} screen="counter" />}

          {!blocked && data?.operatingMode === 'mode_a' ? (
            <Notice
              tone="plain"
              label={
                <strong className="font-semibold text-gink">
                  Mode A · Alongside {data.posIntegrationName || 'your existing POS'}
                </strong>
              }
              action={
                <Link href="/dashboard/settings#settings-operating-mode" className={btn('ghost', 'sm')}>
                  Switch to Mode B
                </Link>
              }
            >
              This outlet is configured to bill in its existing POS, so Counter is hidden from the
              staff rail. Use <Link href="/kitchen" className="underline underline-offset-2">Kitchen</Link> or{' '}
              <Link href="/dashboard/orders" className="underline underline-offset-2">Orders</Link> for KOT
              handoff, or switch to Mode B when you want AutoDine to handle billing &amp; GST receipts.
            </Notice>
          ) : null}

          {!blocked && live && pendingCounterOrders.length > 0 ? (
            <Panel
              title="Pending / failed counter orders"
              meta={`${pendingCounterOrders.length} saved locally`}
              className="mb-5 border-[var(--p-due)]/35"
            >
              <p className="mb-3 text-[12.5px] text-gink-64">
                These counter orders did not confirm cleanly. Retrying reuses the exact same
                idempotency key, so an order already saved on the server will never duplicate.
              </p>
              <ul className="m-0 flex list-none flex-col divide-y divide-hair p-0">
                {pendingCounterOrders.map((entry) => (
                  <li key={entry.idempotencyKey} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-gink">
                        <Tag tone="due">{entry.status === 'submitting' ? 'Pending' : 'Failed'}</Tag>
                        <span>
                          {entry.channel === 'dine_in'
                            ? entry.tableLabel ?? 'Dine-in'
                            : entry.channel === 'delivery'
                              ? 'Delivery'
                              : 'Takeaway'}
                        </span>
                        <span className="tnum text-[12.5px] font-normal text-gink-64">
                          · {entry.itemCount} {entry.itemCount === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[11.5px] text-gink-64">
                        {entry.lines
                          .map((line) => {
                            const item = data?.menuItems?.find((option) => option.id === line.itemId);
                            const variant = item?.variants.find((option) => option.id === line.variantId);
                            return `${line.qty} × ${item?.name ?? 'Item'}${variant ? ` · ${variant.name}` : ''}`;
                          })
                          .join(' · ')}
                      </p>
                      {entry.errorMessage ? (
                        <p className="mt-0.5 text-[12.5px] text-[var(--p-due)]">{entry.errorMessage}</p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={btn('primary', 'sm')}
                        disabled={retryingPendingKey === entry.idempotencyKey}
                        onClick={() => void retryPendingCounterOrder(entry)}
                      >
                        {retryingPendingKey === entry.idempotencyKey ? 'Checking…' : 'Retry safely'}
                      </button>
                      <button
                        type="button"
                        className={btn('quiet', 'sm')}
                        onClick={() => {
                          if (outletId) {
                            setPendingCounterOrders(
                              removePendingCounterOrder(browserStorage(), outletId, entry.idempotencyKey),
                            );
                          }
                        }}
                      >
                        Discard
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {!blocked && live && showNewOrder ? (
            <Panel title="New counter order" meta="Dine-in · Takeaway · Delivery" className="mb-5">
              <div className="flex flex-wrap gap-2">
                {(['dine_in', 'takeaway', 'delivery'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => {
                      if (newChannel !== ch) invalidateCounterDraftKey();
                      setNewChannel(ch);
                    }}
                    className={btn(newChannel === ch ? 'solid' : 'ghost', 'sm')}
                  >
                    {ch === 'dine_in' ? 'Dine-in' : ch === 'takeaway' ? 'Takeaway' : 'Delivery'}
                  </button>
                ))}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {newChannel === 'dine_in' ? (
                  <label className="text-[12.5px] text-gink-64">
                    Table
                    <select
                      value={newTableId}
                      disabled={(data?.tables?.length ?? 0) === 0}
                      onChange={(e) => {
                        invalidateCounterDraftKey();
                        setNewTableId(e.target.value);
                      }}
                      className="mt-1 w-full rounded-[var(--p-r-control)] border border-hair bg-paper px-2.5 py-2 text-[13px] text-gink disabled:opacity-55"
                    >
                      {(data?.tables ?? []).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    {(data?.tables?.length ?? 0) === 0 ? (
                      <span className="mt-1 block text-[11.5px] text-[var(--p-due)]">
                        No active tables. Choose Takeaway or Delivery, or add a table in settings.
                      </span>
                    ) : null}
                  </label>
                ) : (
                  <>
                    <label className="text-[12.5px] text-gink-64">
                      Customer name (optional)
                      <input
                        value={newCustomerName}
                        onChange={(e) => {
                          invalidateCounterDraftKey();
                          setNewCustomerName(e.target.value);
                        }}
                        className="mt-1 w-full rounded-[var(--p-r-control)] border border-hair bg-paper px-2.5 py-2 text-[13px] text-gink"
                        placeholder="Guest name"
                      />
                    </label>
                    <label className="text-[12.5px] text-gink-64">
                      Phone (optional)
                      <input
                        value={newCustomerPhone}
                        onChange={(e) => {
                          invalidateCounterDraftKey();
                          setNewCustomerPhone(e.target.value);
                        }}
                        className="mt-1 w-full rounded-[var(--p-r-control)] border border-hair bg-paper px-2.5 py-2 text-[13px] text-gink"
                        placeholder="10-digit mobile"
                      />
                    </label>
                  </>
                )}
                <label className="text-[12.5px] text-gink-64">
                  Kitchen / counter note (optional)
                  <input
                    value={newNote}
                    onChange={(e) => {
                      invalidateCounterDraftKey();
                      setNewNote(e.target.value);
                    }}
                    className="mt-1 w-full rounded-[var(--p-r-control)] border border-hair bg-paper px-2.5 py-2 text-[13px] text-gink"
                    placeholder="Extra spicy, pack separate…"
                  />
                </label>
              </div>
              <div className="mt-4">
                <label className="block text-[12.5px] text-gink-64">
                  Find a dish
                  <input
                    type="search"
                    aria-label="Search menu items"
                    value={menuSearch}
                    onChange={(event) => setMenuSearch(event.target.value)}
                    placeholder="Search all available dishes"
                    className="mt-1 w-full rounded-[var(--p-r-control)] border border-hair bg-paper px-2.5 py-2 text-[13px] text-gink"
                  />
                </label>
                <p className="mt-1 text-[11.5px] text-gink-46">
                  Choose a portion where options are listed. The server calculates the final bill and outlet charges.
                </p>
              </div>
              {matchingMenuItems.length > 0 ? (
                <ul aria-label="Available menu items" className="mt-3 grid list-none gap-2 p-0 sm:grid-cols-2">
                  {matchingMenuItems.map((item) => (
                    <li key={item.id} className="flex min-w-0 flex-col justify-between gap-2 rounded-[var(--p-r-control)] border border-hair bg-paper p-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <strong className="min-w-0 text-[13px] text-gink">{item.name}</strong>
                        <span className="shrink-0 text-[11.5px] text-gink-46">
                          {item.variants.length > 0 ? 'Choose a portion' : formatCounterMoney(item.pricePaise)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {item.variants.length > 0 ? (
                          item.variants.map((variant) => (
                            <button
                              key={variant.id}
                              type="button"
                              aria-label={`Add ${item.name}, ${variant.name}`}
                              onClick={() => addMenuLine(item.id, variant.id)}
                              className="rounded-full border border-hair bg-paper-deep px-2.5 py-1 text-[11.5px] font-medium text-gink hover:border-hair-strong"
                            >
                              + {variant.name} · {formatCounterMoney(variant.pricePaise)}
                            </button>
                          ))
                        ) : (
                          <button
                            type="button"
                            aria-label={`Add ${item.name}`}
                            onClick={() => addMenuLine(item.id)}
                            className="rounded-full border border-hair bg-paper-deep px-2.5 py-1 text-[11.5px] font-medium text-gink hover:border-hair-strong"
                          >
                            + Add · {formatCounterMoney(item.pricePaise)}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>
                  {menuSearch.trim()
                    ? `No available dishes match “${menuSearch.trim()}”.`
                    : 'No available menu items to add.'}
                </Empty>
              )}
              {newLines.length > 0 ? (
                <div className="mt-4 border-t border-hair pt-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <strong className="text-[12.5px] text-gink">Order items</strong>
                    <span className="text-[12.5px] text-gink-64">
                      Menu-price estimate <strong className="tnum text-gink">{formatCounterMoney(newOrderSubtotalPaise)}</strong>
                    </span>
                  </div>
                  <ul aria-label="New order items" className="mt-2 flex list-none flex-col divide-y divide-hair p-0">
                    {newLines.map((line) => {
                      const item = data?.menuItems?.find((option) => option.id === line.itemId);
                      const variant = item?.variants.find((option) => option.id === line.variantId);
                      const name = `${item?.name ?? 'Item'}${variant ? ` · ${variant.name}` : ''}`;
                      const unitPricePaise = variant?.pricePaise ?? item?.pricePaise ?? 0;
                      const identity = counterLineKey(line.itemId, line.variantId);
                      return (
                        <li key={identity} className="flex flex-wrap items-center justify-between gap-3 py-2">
                          <div className="min-w-0 flex-1">
                            <strong className="block truncate text-[12.5px] text-gink">
                              {line.qty} × {name}
                            </strong>
                            <span className="text-[11.5px] text-gink-46">
                              {formatCounterMoney(unitPricePaise)} each · {formatCounterMoney(unitPricePaise * line.qty)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={`Remove one ${name}`}
                              onClick={() => updateMenuLineQuantity(line.itemId, line.variantId, line.qty - 1)}
                              className="size-8 rounded-full border border-hair text-[15px] leading-none text-gink hover:border-hair-strong"
                            >
                              −
                            </button>
                            <span className="min-w-4 text-center text-[12.5px] tabular-nums text-gink">{line.qty}</span>
                            <button
                              type="button"
                              aria-label={`Add one ${name}`}
                              disabled={line.qty >= 99}
                              onClick={() => updateMenuLineQuantity(line.itemId, line.variantId, line.qty + 1)}
                              className="size-8 rounded-full border border-hair text-[15px] leading-none text-gink hover:border-hair-strong disabled:opacity-45"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${name} from order`}
                              onClick={() => updateMenuLineQuantity(line.itemId, line.variantId, 0)}
                              className="px-1 text-[11.5px] text-gink-46 underline underline-offset-2 hover:text-gink"
                            >
                              Remove
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-hair pt-3">
                    <button
                      type="button"
                      className={btn('primary', 'sm')}
                      disabled={creatingOrder || (newChannel === 'dine_in' && !newTableId)}
                      onClick={submitCounterOrder}
                    >
                      {creatingOrder ? 'Creating…' : 'Create counter order'}
                    </button>
                    {newChannel === 'dine_in' && !newTableId ? (
                      <span role="status" className="text-[11.5px] text-[var(--p-due)]">
                        Add an active table in settings or choose Takeaway / Delivery.
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </Panel>
          ) : null}

          {!blocked && (
            <div className="grid gap-5 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)] lg:items-start lg:gap-6">
              {/* -------------------------------------------------------- queue */}
              <section aria-labelledby="counter-queue">
                <SectionHead
                  title={<span id="counter-queue">{isWaiter ? 'Active tickets' : 'Awaiting payment'}</span>}
                  meta={
                    visible.length
                      ? normalizedQueueSearch
                        ? `${filteredVisible.length} of ${visible.length} shown`
                        : `${visible.length} open`
                      : 'clear'
                  }
                />
                <div className="mb-3 flex flex-wrap items-end gap-2">
                  <label className="min-w-0 basis-full text-xs font-medium text-gink-64 sm:basis-auto sm:flex-1">
                    Find by order, table or dish
                    <input
                      type="search"
                      aria-label="Search counter tickets"
                      value={queueSearch}
                      onChange={(event) => setQueueSearch(event.target.value)}
                      placeholder="Order, table or dish · e.g. T3 biryani"
                      enterKeyHint="search"
                      className="mt-1 min-h-11 w-full rounded-[var(--p-r-control)] border border-hair bg-paper px-3 py-2 text-base text-gink sm:text-sm"
                    />
                  </label>
                  {live ? (
                    <button
                      type="button"
                      className={btn('ghost', 'sm')}
                      disabled={isQueueRefreshPending}
                      onClick={() => startQueueRefreshTransition(() => router.refresh())}
                    >
                      {isQueueRefreshPending ? 'Checking…' : 'Refresh queue'}
                    </button>
                  ) : null}
                  <span className="pb-2 text-[10.5px] text-gink-46">
                    {live ? 'Recent queue · last 24 hours · auto-updates every 20 seconds' : 'Preview queue · nothing saved'}
                  </span>
                  {live ? (
                    <Link
                      href="/dashboard/orders?range=30d"
                      className="pb-2 text-[10.5px] font-medium text-[var(--p-accent-deep)] underline underline-offset-2"
                    >
                      Review older orders
                    </Link>
                  ) : null}
                </div>
                {filteredVisible.length ? (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0" data-counter-queue>
                    {filteredVisible.map((item, index) => {
                      const selected = order?.key === item.key;
                      return (
                        <li
                          key={item.key}
                          className="counter-ticket-row"
                          style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
                        >
                          <button
                            type="button"
                            data-counter-ticket
                            data-selected={selected ? 'true' : 'false'}
                            aria-pressed={selected}
                            aria-label={
                              isWaiter
                                ? `Select ${item.code} at ${item.table}, ${item.state}`
                                : `Select ${item.code} at ${item.table}, ${formatCounterMoney(item.outstandingPaise)} outstanding`
                            }
                            onClick={() => {
                              setSelectedKey(item.key);
                              setFocusDismissed(true);
                              setConfirmCancel(null);
                              setUpiRefDraft(null);
                              setError('');
                            }}
                            className={[
                              'counter-ticket o-choice w-full rounded-[var(--p-r-block)] px-4 py-3 text-left',
                              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]',
                            ].join(' ')}
                          >
                            <span className="flex items-baseline justify-between gap-3">
                              <span className="flex items-baseline gap-2">
                                <strong className="text-[13.5px] font-semibold tracking-[-0.01em] text-gink">
                                  {item.code}
                                </strong>
                                <span className="counter-ticket-table">{item.table}</span>
                              </span>
                              <span className="text-[11.5px] text-gink-64 tabular-nums">{item.at}</span>
                            </span>

                            <span className="mt-1.5 block w-full min-w-0 truncate text-[12.5px] leading-[1.45] text-gink-64">
                              {item.items}
                            </span>

                            <span className="mt-2.5 flex min-w-0 items-end justify-between gap-3">
                              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                                {/* The kitchen's own word for where the food is,
                                    as a status tag: the string was bare 11.5px
                                    grey text sitting beside two real tags. */}
                                <Tag tone="neutral">{item.state}</Tag>
                                {item.paid > 0 ? <Tag tone="due">Part paid</Tag> : null}
                              </span>
                              {isWaiter ? (
                                <span className="shrink-0 text-[11.5px] font-medium text-gink-64">View details →</span>
                              ) : (
                                <span className="shrink-0 text-[15px] leading-none font-semibold whitespace-nowrap text-gink tabular-nums">
                                  {formatCounterMoney(item.outstandingPaise)}
                                  {item.paid > 0 && (
                                    <span className="ml-1 text-[11.5px] font-normal text-gink-46">
                                      of {formatCounterMoney(item.totalPaise ?? rupeesToPaise(item.total))}
                                    </span>
                                  )}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : visible.length > 0 ? (
                  <Empty>
                    No tickets match “{queueSearch.trim()}”. Clear the search to see the full queue.
                  </Empty>
                ) : (
                  <Empty>
                    {isWaiter ? (
                      <>
                        No active tickets are in the recent floor queue.
                        {live ? (
                          <> Check <Link href="/dashboard/orders?range=30d" className="underline underline-offset-2">Orders</Link> for older tickets.</>
                        ) : null}
                      </>
                    ) : live ? (
                      <>
                        No recent orders are waiting for payment. Check <Link href="/dashboard/orders?range=30d" className="underline underline-offset-2">Orders</Link> for older tickets.
                      </>
                    ) : (
                      'No demo orders are waiting for payment.'
                    )}
                  </Empty>
                )}
                {/* The rehearsal reset belongs to the QUEUE, not to the empty
                    state: a sample settle is undoable while tickets remain,
                    not only after the last one. Rendered only while the queue
                    still has rows, so it never competes with the copy in the
                    "Queue clear" panel (same action, one at a time). */}
                {!live && filteredVisible.length > 0 && demoDone.length > 0 && (
                  <button
                    type="button"
                    className={`${btn('ghost')} mt-4`}
                    onClick={() => {
                      setDemoDone([]);
                      setSettling([]);
                      setMessage('Demo queue reset. No real payments were recorded.');
                    }}
                  >
                    Reset demo queue
                  </button>
                )}
              </section>

              {/* ------------------------------------------------------- detail */}
              {focusMissing || selectedMissing ? (
                <section aria-label="Requested ticket unavailable" className="min-w-0">
                  <Notice
                    role="status"
                    className="mb-3"
                    action={
                      <button
                        type="button"
                        className={btn('ghost', 'sm')}
                        onClick={() => {
                          setFocusDismissed(true);
                          setSelectedKey(visible[0]?.key ?? null);
                          setQueueSearch('');
                        }}
                      >
                        {visible.length > 0 ? 'Continue with oldest ticket' : 'Got it'}
                      </button>
                    }
                  >
                    {focusMissing
                      ? isWaiter
                        ? 'This order is not on the active floor queue. It may have been served, cancelled, or is no longer available in this outlet. Check the Orders ledger before taking action.'
                        : 'This order is not waiting in the counter queue. It may have been paid, cancelled, or is outside the active queue. Verify the bill before taking payment.'
                      : 'The selected ticket is no longer in the active queue. Refresh the queue and choose another ticket before taking action.'}
                    {visible.length > 0 ? ' Choose a ticket from the list to continue with that order.' : ''}
                  </Notice>
                </section>
              ) : order ? (
                <section aria-labelledby="cashier-order-title" className="min-w-0">
                  {isWaiter ? (
                    <Card>
                      <div className="counter-bill-head">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-[11.5px] font-medium tracking-[0.03em] text-gink-46">
                              Active ticket · {order.at}
                            </p>
                            <h2 id="cashier-order-title" className="counter-bill-amount">
                              Order {order.code}
                            </h2>
                            <p className="counter-bill-caption">
                              {order.table} · {order.channel === 'dine_in' ? 'Dine-in' : order.channel === 'delivery' ? 'Delivery' : 'Takeaway'}
                            </p>
                          </div>
                          <Tag tone="neutral">{order.state}</Tag>
                        </div>
                      </div>
                      <div className="px-5 py-4">
                        <h3 className="text-[12.5px] font-semibold text-gink">Items for this ticket</h3>
                        <p className="mt-2 text-[13px] leading-[1.55] text-gink-64">{order.items}</p>
                        <Notice tone="plain" className="mt-4 mb-0" label="Waiter view">
                          Payment totals and settlement controls are only shown to cashiers and managers. Ask a cashier or manager to confirm when this guest is ready to pay.
                        </Notice>
                      </div>
                    </Card>
                  ) : (
                    <Card>
                    {/* the amount is the one large thing on this screen */}
                    <div className="counter-bill-head">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-medium tracking-[0.03em] text-gink-46">
                            Order {order.code} · {order.table}
                            {order.orderId ? (
                              <>
                                {' · '}
                                <Link
                                  href={`/bill/${order.orderId}`}
                                  className="text-gink underline decoration-hair-strong underline-offset-2 hover:decoration-gink"
                                >
                                  bill
                                </Link>
                              </>
                            ) : null}
                          </div>
                          <h2 id="cashier-order-title" className="counter-bill-amount">
                            {formatCounterMoney(order.outstandingPaise)}
                          </h2>
                          <p className="counter-bill-caption">due now at the counter</p>
                        </div>
                        <div className="flex flex-col items-end gap-1.5">
                          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
                            {order.orderId ? (
                              <OrderKotPrintButton
                                orderId={order.orderId}
                                label="Print KOT"
                                tone="ghost"
                                size="sm"
                                live={live}
                              />
                            ) : null}
                            <Tag tone="due">Payment due</Tag>
                          </div>
                          {order.pendingOnline ? <Tag tone="due">Online payment in progress</Tag> : null}
                        </div>
                      </div>
                      <dl className="counter-bill-figures">
                        <div>
                          <dt>Bill total</dt>
                          <dd className="tnum">{formatCounterMoney(order.totalPaise ?? rupeesToPaise(order.total))}</dd>
                        </div>
                        <div>
                          <dt>Already paid</dt>
                          <dd className="tnum">{formatCounterMoney(order.paidPaise ?? rupeesToPaise(order.paid))}</dd>
                        </div>
                        <div className="is-due">
                          <dt>Due now</dt>
                          <dd className="tnum">{formatCounterMoney(order.outstandingPaise)}</dd>
                        </div>
                      </dl>
                    </div>

                    <div className="px-5 py-4">
                      {order.pendingOnline ? (
                        <Notice tone="due" className="mb-3" label="Online payment is in progress">
                          Do not collect at the counter while the guest&rsquo;s online attempt is unresolved. The payment button is paused to prevent double collection.
                        </Notice>
                      ) : null}
                      {order.paid > 0 && (
                        <p className="mb-3 text-[12.5px] leading-[1.5] text-gink-64">
                          {formatCounterMoney(order.paidPaise ?? rupeesToPaise(order.paid))} already recorded on this order, against a bill of{' '}
                          {formatCounterMoney(order.totalPaise ?? rupeesToPaise(order.total))}. Take the remaining {formatCounterMoney(order.outstandingPaise)}.
                        </p>
                      )}
                      {(order.recordedPayments?.length ?? 0) > 0 ? (
                        <div className="mb-4 rounded-[var(--p-r-control)] border border-hair bg-paper-deep p-3">
                          <p className="text-[11.5px] font-semibold text-gink">Payments already recorded</p>
                          <ul aria-label="Recorded payments" className="mt-1.5 flex list-none flex-col gap-1 p-0">
                            {(order.recordedPayments ?? []).map((payment) => (
                              <li key={payment.id} className="flex items-baseline justify-between gap-3 text-[11.5px]">
                                <span className="min-w-0 text-gink-64">
                                  {payment.method.toUpperCase()}
                                  {payment.splitLabel ? ` · ${payment.splitLabel}` : ''}
                                  {' · '}{payment.recordedAt}
                                </span>
                                <strong className="shrink-0 tabular-nums text-gink">
                                  {formatCounterMoney(payment.amountPaise)}
                                </strong>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      <ul className="m-0 flex list-none flex-col gap-2 p-0">
                        <li className="flex items-baseline justify-between gap-4 text-[13px] text-gink-64">
                          <span className="min-w-0">{order.items}</span>
                          <span className="shrink-0 tabular-nums">
                            {formatCounterMoney(order.subtotalPaise ?? rupeesToPaise(order.total))}
                          </span>
                        </li>
                        {(order.discountPaise ?? 0) > 0 ? (
                          <li className="flex items-baseline justify-between gap-4 text-[12.5px] text-gink-64">
                            <span>
                              Discount {order.discountReason ? `(${order.discountReason})` : ''}
                            </span>
                            <span className="tabular-nums">−{formatCounterMoney(order.discountPaise ?? 0)}</span>
                          </li>
                        ) : null}
                        {(order.serviceChargePaise ?? 0) > 0 ? (
                          <li className="flex items-baseline justify-between gap-4 text-[12.5px] text-gink-64">
                            <span>Service charge</span>
                            <span className="tabular-nums">{formatCounterMoney(order.serviceChargePaise ?? 0)}</span>
                          </li>
                        ) : null}
                        {(order.packagingChargePaise ?? 0) > 0 ? (
                          <li className="flex items-baseline justify-between gap-4 text-[12.5px] text-gink-64">
                            <span>Packaging charge</span>
                            <span className="tabular-nums">{formatCounterMoney(order.packagingChargePaise ?? 0)}</span>
                          </li>
                        ) : null}
                        {(order.deliveryChargePaise ?? 0) > 0 ? (
                          <li className="flex items-baseline justify-between gap-4 text-[12.5px] text-gink-64">
                            <span>Delivery charge</span>
                            <span className="tabular-nums">{formatCounterMoney(order.deliveryChargePaise ?? 0)}</span>
                          </li>
                        ) : null}
                        {(order.roundOffPaise ?? 0) !== 0 ? (
                          <li className="flex items-baseline justify-between gap-4 text-[12.5px] text-gink-64">
                            <span>Round-off</span>
                            <span className="tabular-nums">
                              {(order.roundOffPaise ?? 0) > 0 ? '+' : '−'}
                              {formatCounterMoney(Math.abs(order.roundOffPaise ?? 0))}
                            </span>
                          </li>
                        ) : null}
                      </ul>
                      <div className="mt-3 flex items-baseline justify-between gap-4 border-t border-hair pt-3 text-[13px]">
                        <span className="font-medium text-gink">Outstanding</span>
                        <strong className="tabular-nums text-gink">{formatCounterMoney(order.outstandingPaise)}</strong>
                      </div>

                      {!isWaiter && live && order.orderId && order.paid === 0 ? (
                        <div className="mt-3 flex flex-col gap-2">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              className={btn('ghost', 'sm')}
                              onClick={openAdjustForOrder}
                            >
                              {showAdjust ? 'Hide bill adjustments' : 'Discount / charges / complimentary'}
                            </button>
                            {order.sessionId &&
                            ((order.sessionOrderCount ?? 1) > 1 ||
                              (order.lineItems ?? []).reduce((s, l) => s + l.qty, 0) > 1) ? (
                              <button
                                type="button"
                                className={btn('ghost', 'sm')}
                                onClick={() => setShowSplitBill((prev) => !prev)}
                              >
                                {showSplitBill ? 'Hide split bill' : 'Split bill into separate invoice'}
                              </button>
                            ) : null}
                          </div>

                          {/* Promo / Coupon code entry */}
                          <div className="rounded-[var(--p-r-control)] border border-hair bg-paper-deep p-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                aria-label="Promo code"
                                value={couponInput}
                                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                                placeholder={order.couponCode ? `Applied: ${order.couponCode}` : 'Promo code (e.g. WELCOME10)'}
                                className="min-w-[140px] flex-1 rounded border border-hair bg-paper px-2 py-1.5 font-mono text-[12.5px] uppercase text-gink"
                              />
                              <button
                                type="button"
                                className={btn('ghost', 'sm')}
                                disabled={couponBusy || !couponInput.trim()}
                                onClick={() => void submitApplyCoupon(couponInput)}
                              >
                                {couponBusy ? 'Applying…' : 'Apply coupon'}
                              </button>
                              {order.couponCode ? (
                                <button
                                  type="button"
                                  className={btn('quiet', 'sm')}
                                  disabled={couponBusy}
                                  onClick={() => void submitApplyCoupon('')}
                                >
                                  Remove ({order.couponCode})
                                </button>
                              ) : null}
                            </div>
                            {(data?.coupons?.length ?? 0) > 0 ? (
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <span className="text-[10.5px] text-gink-46">Active promos:</span>
                                {(data?.coupons ?? []).map((c) => (
                                  <button
                                    key={c.code}
                                    type="button"
                                    disabled={couponBusy}
                                    onClick={() => void submitApplyCoupon(c.code)}
                                    className="rounded border border-hair bg-paper px-2 py-0.5 font-mono text-[10.5px] text-gink hover:border-hair-strong"
                                    title={c.description || c.code}
                                  >
                                    {c.code}
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>

                          {showSplitBill && order.sessionId ? (
                            <div className="rounded-[var(--p-r-control)] border border-hair bg-paper-deep p-3">
                              <p className="text-[11.5px] font-medium text-gink">
                                Split into separate bill / invoice
                              </p>
                              <p className="mt-0.5 text-[11.5px] text-gink-64">
                                Move an entire ticket or chosen item quantities onto an independent bill that can be paid and invoiced separately.
                              </p>
                              {(order.sessionOrderCount ?? 1) > 1 ? (
                                <div className="mt-2.5">
                                  <button
                                    type="button"
                                    className={btn('solid', 'sm')}
                                    disabled={splitBillBusy}
                                    onClick={() => void submitSplitOrder()}
                                  >
                                    {splitBillBusy ? 'Splitting…' : `Move ${order.code} to a separate bill`}
                                  </button>
                                </div>
                              ) : null}
                              {(order.lineItems?.length ?? 0) > 0 &&
                              (order.lineItems ?? []).reduce((s, l) => s + l.qty, 0) > 1 ? (
                                <div className="mt-3 border-t border-hair pt-2.5">
                                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                                    {(order.lineItems ?? []).map((item) => {
                                      const chosen = splitQtyByItem[item.id] ?? 0;
                                      return (
                                        <li key={item.id} className="flex items-center justify-between gap-2 text-[12.5px]">
                                          <span className="min-w-0 truncate text-gink">
                                            {item.qty} × {item.name}
                                          </span>
                                          <label className="flex items-center gap-1.5 text-[11.5px] text-gink-64">
                                            Move
                                            <select
                                              aria-label={`Split quantity for ${item.name}`}
                                              value={chosen}
                                              onChange={(e) =>
                                                setSplitQtyByItem((prev) => ({
                                                  ...prev,
                                                  [item.id]: Number(e.target.value),
                                                }))
                                              }
                                              className="rounded border border-hair bg-paper px-1.5 py-1 text-[11.5px] text-gink"
                                            >
                                              {Array.from({ length: item.qty + 1 }, (_, n) => (
                                                <option key={n} value={n}>
                                                  {n}
                                                </option>
                                              ))}
                                            </select>
                                          </label>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                  <button
                                    type="button"
                                    className={`${btn('solid', 'sm')} mt-2.5`}
                                    disabled={splitBillBusy}
                                    onClick={() => void submitSplitItems()}
                                  >
                                    {splitBillBusy ? 'Creating split bill…' : 'Create separate bill with selected items'}
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          ) : null}

                          {showAdjust ? (
                            <div className="mt-2.5 grid gap-2.5 rounded-[var(--p-r-control)] border border-hair bg-paper-deep p-3 sm:grid-cols-2">
                              <label className="text-[11.5px] text-gink-64">
                                Discount (₹)
                                <input
                                  type="number"
                                  min={0}
                                  step="1"
                                  value={adjDiscount}
                                  onChange={(e) => setAdjDiscount(e.target.value)}
                                  className="mt-1 w-full rounded border border-hair bg-paper px-2 py-1.5 text-[12.5px] text-gink"
                                />
                              </label>
                              <label className="text-[11.5px] text-gink-64">
                                Discount reason
                                <input
                                  type="text"
                                  value={adjDiscountReason}
                                  onChange={(e) => setAdjDiscountReason(e.target.value)}
                                  placeholder="e.g. Regular guest 10%"
                                  className="mt-1 w-full rounded border border-hair bg-paper px-2 py-1.5 text-[12.5px] text-gink"
                                />
                              </label>
                              <label className="text-[11.5px] text-gink-64">
                                Service charge (₹)
                                <input
                                  type="number"
                                  min={0}
                                  step="1"
                                  value={adjService}
                                  onChange={(e) => setAdjService(e.target.value)}
                                  className="mt-1 w-full rounded border border-hair bg-paper px-2 py-1.5 text-[12.5px] text-gink"
                                />
                              </label>
                              <label className="text-[11.5px] text-gink-64">
                                Packaging (₹)
                                <input
                                  type="number"
                                  min={0}
                                  step="1"
                                  value={adjPackaging}
                                  onChange={(e) => setAdjPackaging(e.target.value)}
                                  className="mt-1 w-full rounded border border-hair bg-paper px-2 py-1.5 text-[12.5px] text-gink"
                                />
                              </label>
                              <label className="text-[11.5px] text-gink-64">
                                Delivery (₹)
                                <input
                                  type="number"
                                  min={0}
                                  step="1"
                                  value={adjDelivery}
                                  onChange={(e) => setAdjDelivery(e.target.value)}
                                  className="mt-1 w-full rounded border border-hair bg-paper px-2 py-1.5 text-[12.5px] text-gink"
                                />
                              </label>
                              <label className="flex items-center gap-2 self-end pb-1.5 text-[12.5px] text-gink">
                                <input
                                  type="checkbox"
                                  checked={adjRoundOff}
                                  onChange={(e) => setAdjRoundOff(e.target.checked)}
                                />
                                Auto round-off to ₹1
                              </label>
                              {canManageRefunds ? (
                                <div className="sm:col-span-2 flex flex-wrap items-center gap-2 border-t border-hair pt-2">
                                  <label className="flex items-center gap-2 text-[12.5px] text-gink">
                                    <input
                                      type="checkbox"
                                      checked={adjComplimentary}
                                      onChange={(e) => setAdjComplimentary(e.target.checked)}
                                    />
                                    Mark complimentary (₹0)
                                  </label>
                                  {adjComplimentary ? (
                                    <input
                                      type="text"
                                      value={adjCompReason}
                                      onChange={(e) => setAdjCompReason(e.target.value)}
                                      placeholder="Reason (required)"
                                      className="counter-field flex-1"
                                    />
                                  ) : null}
                                </div>
                              ) : null}
                              <div className="sm:col-span-2">
                                <button
                                  type="button"
                                  className={btn('solid', 'sm')}
                                  disabled={savingAdjust}
                                  onClick={submitAdjustments}
                                >
                                  {savingAdjust ? 'Applying…' : 'Apply adjustments'}
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {isWaiter ? (
                        <Notice tone="plain" className="mt-4 mb-0" label="Waiter login">
                          Take table or counter orders using <strong className="text-gink">+ New counter order</strong> above. Ask a cashier or manager to settle bills and issue invoices.
                        </Notice>
                      ) : (
                        <>
                      <div className="mt-5">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-medium text-gink-64">Payment method</span>
                          {live && order.orderId ? (
                            <button
                              type="button"
                              className="text-[11.5px] font-medium text-gink underline decoration-hair-strong underline-offset-2"
                              onClick={() => setSplitMode((prev) => !prev)}
                            >
                              {splitMode ? 'Single full payment' : 'Split / partial pay'}
                            </button>
                          ) : null}
                        </div>
                        {!splitMode ? (
                          <Segmented
                            label="Payment method"
                            value={method}
                            onChange={setMethod}
                            options={COUNTER_METHODS.map((value) => ({
                              value,
                              label: COUNTER_METHOD_LABEL[value],
                            }))}
                          />
                        ) : (
                          <div className="flex flex-col gap-2 rounded-[var(--p-r-control)] border border-hair bg-paper-deep p-3">
                            {splits.map((s, idx) => (
                              <div key={idx} className="flex flex-wrap items-center gap-2">
                                <select
                                  aria-label={`Payment ${idx + 1} method`}
                                  value={s.method}
                                  onChange={(e) =>
                                    setSplits((prev) =>
                                      prev.map((row, i) =>
                                        i === idx ? { ...row, method: e.target.value as SplitMethod } : row,
                                      ),
                                    )
                                  }
                                  className="counter-field"
                                >
                                  {SPLIT_METHODS.map((m) => (
                                    <option key={m} value={m}>
                                      {SPLIT_METHOD_LABEL[m]}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="number"
                                  min={1}
                                  step="0.01"
                                  aria-label={`Payment ${idx + 1} amount in rupees`}
                                  inputMode="decimal"
                                  placeholder="₹ amount"
                                  value={s.amountRupees}
                                  onChange={(e) =>
                                    setSplits((prev) =>
                                      prev.map((row, i) =>
                                        i === idx ? { ...row, amountRupees: e.target.value } : row,
                                      ),
                                    )
                                  }
                                  className="counter-field w-28 tabular-nums"
                                />
                                <input
                                  type="text"
                                  aria-label={`Payment ${idx + 1} label`}
                                  placeholder="Label (e.g. Guest A)"
                                  value={s.splitLabel}
                                  onChange={(e) =>
                                    setSplits((prev) =>
                                      prev.map((row, i) =>
                                        i === idx ? { ...row, splitLabel: e.target.value } : row,
                                      ),
                                    )
                                  }
                                  className="counter-field min-w-0 flex-1"
                                />
                                {splits.length > 1 ? (
                                  <button
                                    type="button"
                                    className="text-[12.5px] text-gink-46 hover:text-gink"
                                    onClick={() => setSplits((prev) => prev.filter((_, i) => i !== idx))}
                                  >
                                    ×
                                  </button>
                                ) : null}
                              </div>
                            ))}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <button
                                type="button"
                                className={btn('ghost', 'sm')}
                                onClick={() =>
                                  setSplits((prev) =>
                                    prev.length < 10
                                      ? [...prev, { method: 'cash', amountRupees: '', splitLabel: '' }]
                                      : prev,
                                  )
                                }
                              >
                                + Add split
                              </button>
                              <button
                                type="button"
                                className={btn('primary', 'sm')}
                                disabled={isPending}
                                onClick={submitSplitPayment}
                              >
                                {isPending ? 'Recording…' : 'Record split / partial payment'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {method === 'upi' && (
                        <div className="mt-5">
                          <label htmlFor="cashier-upi-ref" className="mb-1.5 block text-[12.5px] font-medium text-gink-64">
                            UPI transaction reference (optional)
                          </label>
                          <input
                            id="cashier-upi-ref"
                            type="text"
                            aria-label="UPI transaction reference (optional)"
                            value={currentUpiRef}
                            onChange={(event) => setUpiRefDraft({ orderKey: order.key, value: event.target.value })}
                            placeholder="UPI TRN, if available"
                            className="counter-field w-full"
                            autoComplete="off"
                            spellCheck={false}
                          />
                          <p className="mt-1 text-[11.5px] leading-[1.4] text-gink-46">
                            Leave blank if the guest&rsquo;s TRN is unavailable. The payment can still be recorded; a reference only helps with reconciliation.
                          </p>
                        </div>
                      )}
                      <p className="mt-3 text-[11.5px] leading-[1.5] text-gink-46">
                        This records a counter payment. Nothing is charged here &mdash; the guest
                        pays on the terminal or by scanning the shop&rsquo;s code, and this writes
                        down that it happened.
                      </p>

                      {error && (
                        <Notice
                          role="alert"
                          tone="due"
                          className="mt-3 mb-0"
                          label={
                            <strong className="text-[12.5px] font-semibold text-gink">
                              Could not record the payment.
                            </strong>
                          }
                        >
                          {error}
                        </Notice>
                      )}

                      <button
                        type="button"
                        data-counter-cta
                        className={`${btn('primary')} mt-4 w-full`}
                        disabled={isPending || order.pendingOnline || Boolean(live && !order.orderId)}
                        aria-busy={isPending}
                        onClick={recordPayment}
                      >
                        {isPending
                          ? 'Recording…'
                          : `Record ${method === 'cash' ? 'cash' : method.toUpperCase()} ${formatCounterMoney(order.outstandingPaise)}`}
                      </button>
                      {/* A disabled button with no reason is the failure this
                          screen has already had once. If the ticket cannot be
                          paid, the screen says so under the button. */}
                      {live && !order.orderId && (
                        <p className="mt-2 text-[11.5px] leading-[1.5] text-gink-46">
                          This ticket arrived without an id, so no payment can be recorded against
                          it. Ask the kitchen to re-send the order.
                        </p>
                      )}

                      {confirmCancel === (order.orderId ?? order.key) ? (
                        <div
                          role="group"
                          aria-label="Confirm cancellation"
                          className="mt-3 rounded-[var(--p-r-control)] border border-[var(--p-due)]/30 bg-[var(--p-due)]/6 px-3.5 py-3"
                        >
                          <strong className="text-[12.5px] text-gink">
                            Cancel {order.code} for {order.table}?
                          </strong>
                          <p className="mt-1 text-[12.5px] leading-[1.5] text-gink-64">
                            Nothing is charged. The kitchen is told at once and the ticket leaves
                            this queue — this cannot be undone.
                          </p>
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            <button
                              type="button"
                              className={btn('danger', 'sm')}
                              disabled={order.pendingOnline || cancelling === order.orderId}
                              onClick={cancelOrder}
                            >
                              {cancelling === order.orderId ? 'Cancelling…' : 'Yes, cancel it'}
                            </button>
                            <button
                              type="button"
                              className={btn('ghost', 'sm')}
                              onClick={() => setConfirmCancel(null)}
                            >
                              Keep it
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className={`${btn('quiet', 'sm')} mt-1`}
                          disabled={isPending || order.pendingOnline || Boolean(live && !order.orderId)}
                          onClick={cancelOrder}
                        >
                          Cancel this order
                        </button>
                      )}

                      {message && (
                        <Notice role="status" tone="live" className="mt-3 mb-0" label={<span className="text-[11.5px] font-semibold text-[var(--p-live)]">Recorded</span>}>
                          {message}
                          {paymentReceiptUrl ? (
                            <Link href={paymentReceiptUrl} className="ml-2 font-medium underline decoration-hair-strong underline-offset-2">
                              View payment receipt
                            </Link>
                          ) : null}
                        </Notice>
                      )}
                      {/* One footnote, not two saying the same thing: the
                          paragraph above already says nothing is charged. */}
                      <p className="mt-2 text-[11.5px] leading-[1.5] text-gink-46">
                        {live
                          ? 'Every write here leaves an audit entry.'
                          : 'Preview only: nothing is persisted, and reloading this page brings the queue back.'}
                      </p>
                        </>
                      )}
                    </div>
                    </Card>
                  )}
                </section>
              ) : (
                <section aria-live="polite" className="min-w-0">
                  <Panel
                    title={
                      visible.length > 0
                        ? filteredVisible.length ? 'Select a matching ticket' : 'No matching tickets'
                        : isWaiter
                          ? 'All caught up'
                          : 'Queue clear'
                    }
                    meta={visible.length > 0 ? 'search' : live ? 'recent queue' : 'preview'}
                  >
                    <p className="m-0 text-[13px] leading-[1.55] text-gink-64">
                      {visible.length > 0 ? (
                        filteredVisible.length
                          ? 'Your selected ticket is hidden by this search. Choose a result or clear the search to return to it.'
                          : 'No open ticket matches this search. Clear the search field to restore the full queue.'
                      ) : isWaiter ? (
                        <>
                          No active tickets are waiting in the recent floor queue.
                          {live ? (
                            <> Review <Link href="/dashboard/orders?range=30d" className="underline underline-offset-2">Orders</Link> for older tickets.</>
                          ) : null}
                        </>
                      ) : live ? (
                        <>
                          No recent orders are waiting for payment. Review <Link href="/dashboard/orders?range=30d" className="underline underline-offset-2">Orders</Link> for older or settled tickets.
                        </>
                      ) : (
                        'Every demo order in this preview has been settled.'
                      )}
                    </p>
                    {visible.length > 0 ? (
                      <button
                        type="button"
                        className={`${btn('ghost', 'sm')} mt-3`}
                        onClick={() => setQueueSearch('')}
                      >
                        Clear search
                      </button>
                    ) : null}
                    {message && (
                      <p role="status" className="mt-3 text-[12.5px] leading-[1.5] text-gink-64">
                        {message}
                      </p>
                    )}
                    {error && (
                      <div
                        role="alert"
                        className="mt-3 rounded-[var(--p-r-control)] border border-[var(--p-due)]/30 bg-[var(--p-due)]/8 px-3.5 py-3 text-[12.5px] text-[var(--p-due)]"
                      >
                        {error}
                      </div>
                    )}
                    {!live && demoDone.length > 0 && (
                      <button
                        type="button"
                        className={`${btn('ghost')} mt-4`}
                        onClick={() => {
                          setDemoDone([]);
                          setSettling([]);
                          setMessage('Demo queue reset. No real payments were recorded.');
                        }}
                      >
                        Reset demo queue
                      </button>
                    )}
                  </Panel>
                </section>
              )}
            </div>
          )}

          {!blocked && !isWaiter && live && (data?.settledSessions?.length ?? 0) > 0 ? (
            <Panel title="Ready to close & issue invoice" meta="B2C or B2B GSTIN" className="mt-6">
              <p className="mb-3 text-[12.5px] text-gink-64">
                These open sittings are fully paid. Close a sitting to issue its sequential final invoice (with optional business buyer GSTIN in Regular GST mode).
              </p>
              <ul className="m-0 flex list-none flex-col divide-y divide-hair p-0">
                {(data?.settledSessions ?? []).map((sess) => (
                  <li key={sess.sessionId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <div className="text-[13px] font-semibold text-gink">{sess.label}</div>
                      <div className="text-[11.5px] text-gink-64">
                        {sess.orderCount} {sess.orderCount === 1 ? 'order' : 'orders'} · Paid {formatCounterMoney(sess.totalPaise)}
                      </div>
                    </div>
                    <CloseSessionButton
                      sessionId={sess.sessionId}
                      table={sess.label}
                      outstandingPaise={0}
                      gstMode={data?.gstMode ?? 'off'}
                      printers={data?.printers}
                    />
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {!blocked && live && canManageRefunds && (data?.refundablePayments?.length ?? 0) > 0 ? (
            <Panel title="Refunds (owner / manager)" meta="last 24h" className="mt-6">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-[12.5px] text-gink-64">
                  Settled payment
                  <select
                    disabled={refundBusy}
                    value={validRefundPayment ? refundPaymentId : ''}
                    onChange={(e) => setRefundPaymentId(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-[var(--p-r-control)] border border-hair bg-paper px-3 py-2 text-base text-gink sm:text-sm"
                  >
                    {!validRefundPayment && <option value="" disabled>Select a payment</option>}
                    {(data?.refundablePayments ?? []).map((p) => (
                      <option key={p.paymentId} value={p.paymentId}>
                        {p.orderCode} ({p.table}) · {p.method.toUpperCase()} {formatCounterMoney(p.refundablePaise)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[12.5px] text-gink-64">
                  Refund amount (₹)
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    disabled={refundBusy}
                    value={refundAmount}
                    onChange={(e) => setRefundAmount(e.target.value)}
                    placeholder="e.g. 120"
                    className="mt-1 min-h-11 w-full rounded-[var(--p-r-control)] border border-hair bg-paper px-3 py-2 text-base text-gink sm:text-sm tabular-nums"
                  />
                </label>
                <label className="text-[12.5px] text-gink-64">
                  Refund reason
                  <input
                    type="text"
                    disabled={refundBusy}
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Item out of stock / customer dispute"
                    className="mt-1 min-h-11 w-full rounded-[var(--p-r-control)] border border-hair bg-paper px-3 py-2 text-base text-gink sm:text-sm"
                  />
                </label>
              </div>
              <div className="mt-3">
                <button
                  type="button"
                  className={btn('danger', 'sm')}
                  disabled={refundBusy || !validRefundPayment}
                  onClick={submitRefund}
                >
                  {refundBusy ? 'Recording refund…' : 'Record audited refund'}
                </button>
                {refundError && <p role="alert" className="mt-2 text-sm">{refundError}</p>}
              </div>
            </Panel>
          ) : null}
    </div>
  );

  if (inShell) return content;

  return (
    <div data-surface="owner" className="min-h-dvh bg-paper text-gink antialiased">
      {nav}
      <div className="lg:pl-[244px]">{content}</div>
    </div>
  );
}
