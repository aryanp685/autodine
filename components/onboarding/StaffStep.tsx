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
      icon={
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="8.5" r="3" />
          <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
          <circle cx="16.5" cy="9.5" r="2.2" />
          <path d="M15.5 14.5a4.5 4.5 0 0 1 5 4.5" />
        </svg>
      }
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
