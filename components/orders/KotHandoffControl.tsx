'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { btn } from '@/components/owner/chrome';
import { toggleOrderKotHandoffAction } from '@/app/orders/actions';
import type { KotHandoffStatus } from '@/lib/operating-mode';

const COMPLETED_HANDOFFS: readonly KotHandoffStatus[] = ['entered_in_pos', 'webhook_sent'];

/** Small, observable POS handoff control shared by desktop and mobile ledger rows. */
export function KotHandoffControl({
  orderId,
  status,
}: {
  orderId: string;
  status: KotHandoffStatus;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const isComplete = COMPLETED_HANDOFFS.includes(status);
  const nextStatus = isComplete ? 'pending' : 'entered_in_pos';

  async function save() {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await toggleOrderKotHandoffAction({ orderId, nextStatus });
      if (!result.ok) {
        setFeedback({ ok: false, text: result.error });
        return;
      }
      setFeedback({ ok: true, text: result.message });
      router.refresh();
    } catch {
      setFeedback({
        ok: false,
        text: 'The POS handoff could not be confirmed. Refresh the ledger and check before retrying.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={saving}
        aria-busy={saving}
        title={isComplete ? 'Reset the POS handoff status' : 'Mark this order as entered in the POS'}
        onClick={() => void save()}
        className={btn('quiet', 'sm')}
      >
        {saving ? 'Saving…' : isComplete ? 'Reset' : 'Mark entered'}
      </button>
      {feedback ? (
        <span
          role={feedback.ok ? 'status' : 'alert'}
          className={feedback.ok ? 'max-w-[240px] text-[11px] leading-[1.35] text-gink-64' : 'max-w-[240px] text-[11px] leading-[1.35] text-[var(--p-alert)]'}
        >
          {feedback.text}
        </span>
      ) : null}
    </span>
  );
}
