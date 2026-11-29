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
      note="Menu edits publish to the guest menu immediately — no rebuild, no reprint of the QR card."
    />
  );
}
