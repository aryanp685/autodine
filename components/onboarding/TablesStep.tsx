'use client';

/**
 * Setup step 3 — the tables.
 *
 * One table, one QR card, one open sitting. This step explains the model before
 * an owner prints a card, because the "later orders join the same bill" rule is
 * the one that surprises people at the counter.
 */

import { StepShell } from './StepShell';
import type { OnboardingStepProps } from './types';

export function TablesStep(props: OnboardingStepProps) {
  return (
    <StepShell
      {...props}
      title="Your tables"
      lede="Give every table a name and a QR card. That card is the whole guest journey — scan, order, pay at the counter."
      icon={
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="4" width="6" height="6" rx="1" />
          <rect x="14" y="4" width="6" height="6" rx="1" />
          <rect x="4" y="14" width="6" height="6" rx="1" />
          <path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" />
        </svg>
      }
      points={[
        {
          title: 'Name each table',
          note: '“Window 2”, “Garden 4” — the name is what the kitchen announcement reads out.',
        },
        {
          title: 'Print or share its QR card',
          note: 'A fresh card any time from the dashboard — the table’s session, not the paper, is what counts.',
        },
        {
          title: 'One sitting at a time',
          note: 'A second scan at an open table opens a new ticket in the same sitting — nothing is duplicated.',
        },
      ]}
      action={{ href: '/dashboard/tables', label: 'Set up tables and QR' }}
      note="Re-printing a card can never start a second sitting; the table's session is what matters, not the paper."
    />
  );
}
