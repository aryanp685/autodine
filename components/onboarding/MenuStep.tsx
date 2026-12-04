'use client';

/**
 * Setup step 2 — the menu.
 *
 * Dishes, categories and prices are what the guest's phone renders and what
 * the counter charges, so this step points at the menu editor and states the
 * two rules a new owner needs: prices are tax-inclusive rupees, and a sold-out
 * dish leaves the guest menu without being deleted.
 */

import { StepShell } from './StepShell';
import type { OnboardingStepProps } from './types';

export function MenuStep(props: OnboardingStepProps) {
  return (
    <StepShell
      {...props}
      title="Your menu"
      lede="The dishes guests order from on their phone. Build it once and every table, ticket and bill reads the same."
      icon={
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H12v16H5.5A1.5 1.5 0 0 1 4 18.5v-13Z" />
          <path d="M12 4h6.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H12" />
          <path d="M7.5 9h1.5M7.5 13h1.5M15 9h1.5M15 13h1.5" />
        </svg>
      }
      points={[
        {
          title: 'Categories and dishes',
          note: 'Starters, mains, drinks — each dish with a photo and a one-line description.',
        },
        {
          title: 'Prices in rupees, tax-inclusive',
          note: 'The price a guest sees is the price charged. GST is extracted from it, never added on top.',
        },
        {
          title: 'Sold out, not deleted',
          note: 'Mark a dish unavailable for the evening and it leaves the guest menu; it stays in your history.',
        },
      ]}
      action={{ href: '/dashboard/menus', label: 'Build your menu' }}
      secondaryAction={{ href: '/dashboard/menus/import', label: 'Import menu' }}
      note="Menu edits publish to the guest menu immediately — no rebuild, no reprint of the QR card."
    />
  );
}
