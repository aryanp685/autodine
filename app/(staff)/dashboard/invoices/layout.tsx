import type { ReactNode } from 'react';
import { RoleGate } from '@/components/owner/RoleGate';

/** Invoice history is a cashier/finance surface, not part of the waiter floor. */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <RoleGate allow={['owner', 'manager', 'cashier'] as const} area="money">
      {children}
    </RoleGate>
  );
}
