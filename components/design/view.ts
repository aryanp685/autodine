/**
 * The preview's sections. Plain module, no `'use client'`: the server page
 * validates `?view=` with the same guard the client rail uses.
 */
export type View = 'service' | 'tables' | 'kitchen' | 'billing' | 'guest';

const VIEWS: readonly View[] = ['service', 'tables', 'kitchen', 'billing', 'guest'];

export function isView(value: string): value is View {
  return (VIEWS as readonly string[]).includes(value);
}
