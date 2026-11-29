'use client';

import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { buttonClass, FOCUS } from './style';

export { FOCUS };

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-gink-46">{children}</p>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'quiet' | 'ghost';
  size?: 'sm' | 'md';
};

export function Button({ variant = 'quiet', size = 'md', className = '', ...rest }: ButtonProps) {
  return <button className={`${buttonClass(variant, size)} disabled:opacity-50 ${className}`} {...rest} />;
}

/**
 * Same shape as Button, but a real link. The preview keeps its demo state in
 * the URL, so these navigate — and they answer a tap before React hydrates.
 */
export function ButtonLink({
  href,
  variant = 'quiet',
  size = 'md',
  className = '',
  label,
  children,
}: {
  href: string;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  className?: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      role="button"
      aria-label={label}
      prefetch={false}
      scroll
      className={`${buttonClass(variant, size)} ${className}`}
    >
      {children}
    </Link>
  );
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-g-lg border border-hair bg-card shadow-g1 ${className}`}>{children}</section>
  );
}

export function PanelHead({
  title,
  meta,
  action,
}: {
  title: string;
  meta?: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-4 border-b border-hair px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-tight text-[color:var(--p-heading)]">{title}</h2>
        {meta ? <p className="mt-0.5 text-xs text-gink-46">{meta}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

export function Chip({
  tone,
  children,
  dot = false,
}: {
  tone: 'new' | 'prep' | 'ready' | 'due' | 'quiet';
  children: ReactNode;
  dot?: boolean;
}) {
  return (
    <span className="pc-chip" data-tone={tone}>
      {dot ? <span className="pc-dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  foot,
  tone = 'quiet',
}: {
  label: string;
  value: string;
  foot: string;
  tone?: 'live' | 'prep' | 'quiet';
}) {
  const footTone =
    tone === 'live' ? 'text-[color:var(--p-live)]' : tone === 'prep' ? 'text-[color:var(--p-warn)]' : 'text-gink-46';
  return (
    <div className="rounded-g-lg border border-hair bg-card px-4 py-3 shadow-g1">
      <p className="text-xs font-medium text-gink-46">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-[color:var(--p-heading)]">
        {value}
      </p>
      <p className={`mt-1 text-xs ${footTone}`}>{foot}</p>
    </div>
  );
}

export function Meter({ value, tone }: { value: number; tone: 'live' | 'prep' | 'due' }) {
  const fill = tone === 'live' ? 'var(--p-live)' : tone === 'prep' ? 'var(--p-warn)' : 'var(--p-due)';
  return (
    <span className="block h-1 w-full overflow-hidden rounded-full bg-gink-07" aria-hidden="true">
      <span
        className="block h-full rounded-full"
        style={{ width: `${Math.min(100, Math.max(4, value))}%`, background: fill }}
      />
    </span>
  );
}
