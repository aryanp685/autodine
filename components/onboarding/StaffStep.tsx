'use client';

/**
 * Setup step 4 — the team.
 *
 * Invitations and roles are the last thing before service, and the one place a
 * wrong choice costs money: a cashier should settle bills, not change prices.
 */

import { StepShell } from './StepShell';
import type { OnboardingStepProps } from './types';

export function StaffStep(props: OnboardingStepProps) {
  return (
    <StepShell
      {...props}
      title="Your team"
      lede="Invite your manager, cashier and kitchen, each with only the access their job needs."
      points={[
        {
          title: 'Roles decide what can change',
          note: 'Managers run the outlet; cashiers settle bills; the kitchen sees orders and KOT only.',
        },
        {
          title: 'Invite by email',
          note: 'Each teammate joins with their own sign-in — never a shared password.',
        },
        {
          title: 'Access can be removed any time',
          note: 'Removing someone revokes their access; nothing they recorded is lost.',
        },
      ]}
      action={{ href: '/dashboard/settings', label: 'Manage your team' }}
      note="You can run a single-person outlet too — staff is optional and can wait until your first busy night."
    />
  );
}
