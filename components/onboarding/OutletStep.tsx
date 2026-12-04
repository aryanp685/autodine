'use client';

/**
 * Setup step 1 — the outlet.
 *
 * What a guest and a bill both depend on: the name and phone on the menu, the
 * address and state on the invoice, and the GST switch that stays off until the
 * owner turns it on with a real GSTIN.
 */

import { StepShell } from './StepShell';
import type { OnboardingStepProps } from './types';

export function OutletStep(props: OnboardingStepProps) {
  return (
    <StepShell
      {...props}
      title="Your outlet"
      lede="The details guests see and the ones your bills need. Set them once — everything stays editable in Settings."
      icon={
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10.5 5 5h14l2 5.5" />
          <path d="M3 10.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
          <path d="M5 13v6h14v-6" />
          <path d="M10 19v-4h4v4" />
        </svg>
      }
      points={[
        {
          title: 'Name and customer-facing phone',
          note: 'Shown on the guest menu, the table cards and every bill you issue.',
        },
        {
          title: 'Address and state',
          note: 'The outlet address on invoices; the state fixes the place of supply for GST.',
        },
        {
          title: 'GST, only when you are ready',
          note: 'Normal billing is the default. GST billing turns on only with your GSTIN.',
        },
      ]}
      action={{ href: '/dashboard/settings', label: 'Open restaurant settings' }}
      secondaryAction={{ href: '/dashboard/branding', label: 'Menu branding' }}
    />
  );
}
