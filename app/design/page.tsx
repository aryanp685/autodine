import type { Metadata } from 'next';
import { PassControlPreview } from '@/components/design/PassControlPreview';
import { parseCart, tables } from '@/components/design/pass-data';
import { isView } from '@/components/design/view';

/**
 * Visual preview of the approved "Pass Control" direction (2026-11-29).
 *
 * The owner asked to see the new visual system on real compositions before any
 * live screen is restyled. This route renders the direction against sample
 * service data only: no database read, no write, no auth, and it is scoped by
 * `data-surface="pass"` so the rest of the product keeps its current palette.
 *
 * The section and its demo state live in the query string and are resolved on
 * the server, so every control works from the first paint.
 */
export const metadata: Metadata = {
  title: 'Design preview · Pass Control · AutoDine',
  description: 'Visual preview of the approved Pass Control direction, with sample service data.',
  robots: { index: false, follow: false },
};

type Params = Record<string, string | string[] | undefined>;

function one(params: Params, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export default async function DesignPreviewPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const viewParam = one(params, 'view');
  const tableParam = one(params, 'table');
  const cartParam = one(params, 'cart');

  return (
    <PassControlPreview
      state={{
        view: viewParam && isView(viewParam) ? viewParam : 'service',
        table: tables.some((row) => row.id === tableParam) ? (tableParam as string) : '07',
        ready: one(params, 'ready'),
        done: one(params, 'done'),
        cart: parseCart(cartParam),
        paid: one(params, 'paid') === '1',
        error: one(params, 'error') === '1',
      }}
    />
  );
}
