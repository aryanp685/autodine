'use client';

/**
 * What the sitting has already ordered, said as part of the same bill.
 *
 * A guest who orders again is placing a second ticket, not a second bill. The
 * cart on this screen holds only the new items, so this card names the earlier
 * ones and their money, and the summary below adds the two together. Nothing
 * here is editable: those lines have already gone to the kitchen, and the
 * counter settles the sitting as one bill.
 */

import { VegMark } from '@/components/ui';
import { inr } from '@/lib/demo-data';
import { paiseToRupees } from '@/lib/money';
import type { TableSessionBill } from '@/lib/db/table-session-bill';

/** How many dishes are already on the table, for the "n items" label. */
export function sittingItemCount(bill: TableSessionBill): number {
  return bill.lines.reduce((sum, line) => sum + line.qty, 0);
}

export function SittingBillCard({
  bill,
  variant = 'cart',
}: {
  bill?: TableSessionBill | null;
  /** `cart` names the earlier tickets beside a new one; `bill` is the sitting's own bill. */
  variant?: 'cart' | 'bill';
}) {
  if (!bill || bill.lines.length === 0) return null;

  const count = sittingItemCount(bill);
  const asBill = variant === 'bill';

  return (
    <section
      aria-labelledby="sitting-bill-heading"
      data-sitting-bill=""
      className="g-panel mt-4 rounded-[22px] px-5 py-4"
    >
      <h2
        id="sitting-bill-heading"
        className="g-serif flex items-center gap-2 text-[19px] font-bold text-gink"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <path d="M4 18h16M6 18V9.5a6 6 0 0 1 12 0V18" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M9.5 11.5h5" strokeLinecap="round" />
        </svg>
        {asBill ? 'Your bill this sitting' : 'Already at your table'}
      </h2>
      <p className="mt-1 mb-2.5 text-[12px] leading-[1.5] text-gink-64">
        {asBill
          ? `Every ticket in this sitting, added up: ${count === 1 ? 'one dish' : `${count} dishes`}. The counter settles it as one bill.`
          : `${count === 1 ? 'One dish' : `${count} dishes`} ordered earlier in this sitting. It stays on the same bill.`}
      </p>
      <ul className="divide-y divide-hair">
        {bill.lines.map((line, index) => (
          <li
            key={`${line.orderCode ?? ''}|${line.name}|${line.variant ?? ''}|${index}`}
            className="flex items-start justify-between gap-3 py-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <VegMark veg={line.isVeg} />
                <span className="truncate text-[13.5px] font-semibold text-gink">
                  <span className="tnum">{line.qty}</span> × {line.name}
                </span>
              </div>
              {line.variant || line.addons ? (
                <div className="mt-0.5 truncate text-[11.5px] text-gink-64">
                  {[line.variant, line.addons].filter(Boolean).join(' · ')}
                </div>
              ) : null}
            </div>
            <span className="tnum shrink-0 text-[13.5px] font-semibold text-gink-80">
              {inr(paiseToRupees(line.lineTotalPaise))}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-2 flex items-baseline justify-between border-t border-hair pt-2.5">
        <span className="text-[13px] font-semibold text-gink-80">{asBill ? 'Sitting total' : 'Ordered earlier'}</span>
        <span className="g-forest-text tnum text-[17px] font-bold">
          {inr(paiseToRupees(bill.totalPaise))}
        </span>
      </div>
    </section>
  );
}
