/**
 * Shared class strings for the preview surface. A plain module (no
 * `'use client'`) so server components can import them — a value exported from
 * a client module cannot be called or read on the server.
 */

export const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--p-accent)]';

export function buttonClass(variant: 'primary' | 'quiet' | 'ghost' = 'quiet', size: 'sm' | 'md' = 'md') {
  const base = 'inline-flex items-center justify-center gap-2 rounded-g font-semibold transition-colors ' + FOCUS;
  const sizes = size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm';
  const variants = {
    primary: 'bg-accent text-[color:var(--p-on-accent)] hover:brightness-95',
    quiet: 'border border-hair bg-card text-gink hover:bg-paper-deep',
    ghost: 'text-gink-64 hover:bg-gink-07 hover:text-gink',
  } as const;
  return `${base} ${sizes} ${variants[variant]}`;
}
