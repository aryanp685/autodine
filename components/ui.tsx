import { inr } from '@/lib/demo-data';
import { paiseToRupees } from '@/lib/money';

/** Deterministic pseudo-QR so the layouts can be judged with realistic shapes.
 *  This is a decorative pattern, NOT a working QR code. */
export function QrChip({ value, size = 96 }: { value: string; size?: number }) {
  const n = 21;
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rand = (i: number) => {
    h ^= i * 2654435761;
    h = Math.imul(h, 40503);
    return ((h >>> 8) & 255) / 255;
  };
  const isFinder = (r: number, c: number) => {
    const inBox = (r0: number, c0: number) => r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7;
    const ring = (r0: number, c0: number) => {
      if (!inBox(r0, c0)) return null;
      const dr = r - r0;
      const dc = c - c0;
      const edge = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      return edge || core;
    };
    return ring(0, 0) ?? ring(0, n - 7) ?? ring(n - 7, 0);
  };

  // One <path>, not one <rect> per dark cell.
  //
  // The obvious version pushes a <rect> for each of the ~210 dark cells in the
  // grid. That is 210 React elements per chip, and the RSC payload serialises
  // every one of them. /dashboard/tables renders 18 chips, so a single page
  // carried ~3,800 elements and 586 KB of HTML -- 23x the next heaviest page.
  //
  // Horizontal runs are merged, so a row of adjacent dark cells is one
  // subpath. The rendered result is identical: same cells, same fill.
  const parts: string[] = [];
  for (let r = 0; r < n; r++) {
    let runStart = -1;
    for (let c = 0; c <= n; c++) {
      const f = c < n ? isFinder(r, c) : null;
      const on = c < n && (f === null ? rand(r * n + c) > 0.52 : f);
      if (on && runStart < 0) runStart = c;
      else if (!on && runStart >= 0) {
        const w = c - runStart;
        parts.push(`M${runStart} ${r}h${w}v1h-${w}z`);
        runStart = -1;
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${n} ${n}`}
      role="img"
      aria-label={`QR placeholder for ${value}`}
      style={{
        background: '#fff',
        padding: 4,
        borderRadius: 6,
        display: 'block',
        maxWidth: '100%',
        height: 'auto',
      }}
    >
      <path d={parts.join('')} fill="currentColor" />
    </svg>
  );
}

/**
 * One drawn chevron for every up/down control in the product. Text glyphs
 * (↑ ↓) sit at a different weight and baseline in every font the browser picks,
 * which is why the reorder and scroll arrows used to look like stray marks next
 * to the drawn select arrow.
 */
export function Chevron({
  dir,
  size = 12,
  className = '',
}: {
  dir: 'up' | 'down';
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      width={size}
      height={size}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={dir === 'up' ? 'M2.5 7.5 6 4 9.5 7.5' : 'M2.5 4.5 6 8 9.5 4.5'} />
    </svg>
  );
}

export function VegMark({ veg, size = 14 }: { veg: boolean | null; size?: number }) {
  /* The square-and-dot mark, drawn rather than typed. It is a legal marker in
     India, not a decoration, so the colours are the two conventional ones and
     they are hard-coded on purpose: a restaurant's accent must never repaint a
     dietary mark. An UNMARKED dish (null) gets no mark at all -- a green dot
     AutoDine invented is worse than no dot. */
  if (veg === null) return null;
  return (
    <span
      data-veg={veg ? 'veg' : 'non'}
      className={[
        'inline-grid shrink-0 place-items-center rounded-[3px] border-[1.5px] bg-transparent',
        veg ? 'border-[#1a7f37]' : 'border-[#9b2c2c]',
      ].join(' ')}
      style={{ width: size, height: size }}
      title={veg ? 'Vegetarian' : 'Non-vegetarian'}
      aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}
    >
      <span
        aria-hidden="true"
        className="block rounded-full"
        style={{
          width: Math.max(4, Math.round(size * 0.42)),
          height: Math.max(4, Math.round(size * 0.42)),
          background: veg ? '#1a7f37' : '#9b2c2c',
        }}
      />
    </span>
  );
}

export function JainMark({ jain, size = 14 }: { jain: boolean | null; size?: number }) {
  if (jain === null) return null;
  return (
    <span
      data-jain={jain ? 'jain' : 'non'}
      className={[
        'inline-grid shrink-0 place-items-center rounded-[3px] border-[1.5px] bg-transparent',
        jain ? 'border-[#1a7f37]' : 'border-[#9b2c2c]',
      ].join(' ')}
      style={{ width: size, height: size }}
      title={jain ? 'Jain' : 'Non-Jain'}
      aria-label={jain ? 'Jain' : 'Non-Jain'}
    >
      <span
        aria-hidden="true"
        className="block rounded-full"
        style={{
          width: Math.max(4, Math.round(size * 0.42)),
          height: Math.max(4, Math.round(size * 0.42)),
          background: jain ? '#1a7f37' : '#9b2c2c',
        }}
      />
    </span>
  );
}

export function AllergenBadge({ allergens }: { allergens: string[] | null }) {
  const hasAllergens = allergens != null && allergens.length > 0;
  if (!hasAllergens) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {allergens.map((a) => (
        <span key={a} className="g-badge px-2 py-0.5 text-[11px]">
          {a}
        </span>
      ))}
    </div>
  );
}

/**
 * An amount of money.
 *
 * `value` is PAISE, always -- the same unit as every *_paise column and every
 * money helper in lib/money.ts. It used to be formatted straight through
 * `inr()` without dividing by 100, which meant every live figure on the
 * dashboard read one hundred times too large: a day that took Rs 1,557.60 was
 * displayed as Rs 1,55,760. The demo rows passed whole rupees, so the bug was
 * invisible in preview mode and only ever appeared against real data.
 *
 * Callers holding rupees must convert at the boundary with rupeesToPaise().
 */
export function Money({ value, strong = false }: { value: number; strong?: boolean }) {
  return (
    <span className={strong ? 'font-semibold tabular-nums' : 'tabular-nums'}>{inr(paiseToRupees(value))}</span>
  );
}

/**
 * A trend line.
 *
 * `className` exists so a chart can be fluid instead of pinned to a pixel
 * width. The overview's chart was drawn at a hard 520px and overflowed every
 * phone it was opened on -- the panel scrolled sideways and the last hour was
 * off-screen, which is exactly the part an owner looks for.
 *
 * `markIndex` puts a dot on one bucket. It is the only point in the data the
 * line cannot say by itself: which hour was the busy one.
 *
 * The padding is not decoration. A stroke drawn at the very edge of the
 * viewBox is clipped in half by it, so the first and last points sit inside a
 * hairline instead of being shaved.
 */
export function Sparkline({
  data,
  width = 120,
  height = 34,
  className,
  markIndex,
  baseline = 'zero',
  area = false,
  areaGradient = false,
  strokeWidth = 1.6,
  label = 'Revenue by hour',
}: {
  data: number[];
  width?: number;
  height?: number;
  /** Fluid sizing, e.g. `h-[120px] w-full`. Omit to keep the pixel size. */
  className?: string;
  /** Index of the bucket to dot -- the peak, when the chart names one. */
  markIndex?: number;
  /**
   * Where the bottom of the line sits.
   *
   * `min` scales to the smallest value in the series, which is right for a
   * genuine sparkline -- a 34px squiggle where the shape is the whole message.
   * It is wrong for money on a card with an axis under it: a day that took
   * between Rs 8,000 and Rs 8,200 an hour drew a mountain range, and the eye
   * reads a mountain range as a busy day.
   *
   * `zero` is the honest baseline for an amount. An hour that took nothing
   * sits on the floor, and the height of a point is proportional to the money.
   */
  baseline?: 'zero' | 'min';
  /** A soft wash under the line. Only meaningful with `baseline="zero"`. */
  area?: boolean;
  /**
   * Fades the wash from the line down to the floor instead of a flat tint.
   * The overview's chart is the screen's one big picture, so the fill carries
   * direction: strongest under the busiest hour, gone by the axis.
   */
  areaGradient?: boolean;
  /** The line weight, when the shape is the point rather than a sparkline. */
  strokeWidth?: number;
  /** What the shape is, for a screen reader. */
  label?: string;
}) {
  const max = Math.max(...data, 1);
  const min = Math.min(...data);
  const step = data.length > 1 ? width / (data.length - 1) : 0;
  const y = (d: number) =>
    baseline === 'zero'
      ? height - (d / max) * height
      : height - ((d - min) / (max - min || 1)) * height;
  const pts = data.map((d, i) => `${(i * step).toFixed(2)},${y(d).toFixed(2)}`).join(' ');
  const mark = markIndex !== undefined && data[markIndex] !== undefined ? markIndex : null;
  // Stable per-swatch id: two charts with different labels get different
  // gradients, and the same label twice is the same paint anyway.
  const fillId = `pg-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className={className}
      /* The stroke would otherwise be clipped by a pixel at the top of the
         viewBox on the busiest hour of the day. */
      style={{ overflow: 'visible' }}
    >
      {area && baseline === 'zero' && areaGradient ? (
        <defs>
          <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="55%" stopColor="currentColor" stopOpacity="0.08" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
      ) : null}
      {area && baseline === 'zero' ? (
        <polygon
          data-area="true"
          points={`0,${height} ${pts} ${width},${height}`}
          fill={areaGradient ? `url(#${fillId})` : 'currentColor'}
          fillOpacity={areaGradient ? undefined : '0.055'}
        />
      ) : null}
      {/* The floor. Without it a line that starts at zero has nothing to stand
          on, and the card reads as a shape floating in space. */}
      {baseline === 'zero' ? (
        <line
          data-baseline="true"
          x1="0"
          y1={height - 0.5}
          x2={width}
          y2={height - 0.5}
          stroke="currentColor"
          strokeOpacity="0.14"
        />
      ) : null}
      <polyline
        points={pts}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {mark !== null ? (
        <>
          {/* A halo, not a dot: the peak is the one figure the eye should land
              on, and a 3px dot at 520px wide is a speck. */}
          <circle
            data-peak-halo="true"
            cx={mark * step}
            cy={y(data[mark])}
            r="7"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <circle data-peak="true" cx={mark * step} cy={y(data[mark])} r="3" fill="currentColor" />
        </>
      ) : null}
    </svg>
  );
}

export type PillTone = 'sage' | 'alert' | 'blue' | 'sand' | 'ink' | 'outline';

/**
 * A status pill.
 *
 * These live here rather than with the owner kit because the kitchen board, the
 * counter and the order lists all use them, and the guest's order page uses the
 * same two words for the same two states. The owner palette supplies the
 * values: green for paid or ready, a muted red for money still owed, ink for
 * something new, hairline for something finished.
 */
export function Pill({ children, tone = 'outline' }: { children: React.ReactNode; tone?: PillTone }) {
  /*
   * ONE STATUS SHAPE, TWO HOUSES.
   *
   * `Tag` in the owner kit is the same object: a pill, no ring, 11.5px. This
   * one kept its own ring, its own 10.5px type and its own padding for a year,
   * so a dashboard row could carry "Paid" at one size and "Live" at another
   * in the same column. The tones are named differently here because the
   * callers predate the kit; the geometry is identical.
   */
  const tones: Record<PillTone, string> = {
    /* Status labels are 11.5px, so the label carries the dark token and the
       wash keeps the hue: the pair the owner kit already uses, so a "Paid" in
       a dashboard row and a "Paid" in a bill read the same. */
    sage: 'bg-[var(--p-live-soft)] text-[var(--p-live)]',
    alert: 'bg-[var(--p-due-soft)] text-[var(--p-due)]',
    blue: 'bg-[var(--p-accent-soft)] text-[var(--p-accent-strong)]',
    sand: 'bg-paper-deep text-gink-64',
    ink: 'bg-gink text-onink',
    outline: 'border border-hair-strong bg-transparent text-gink-46',
  };
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[11.5px] font-semibold tracking-[0.01em] whitespace-nowrap',
        tones[tone],
      ].join(' ')}
    >
      {children}
    </span>
  );
}

export function PaymentPill({ state }: { state: 'paid' | 'pending' | 'failed' }) {
  if (state === 'paid') return <Pill tone="sage">Paid</Pill>;
  if (state === 'pending') return <Pill tone="alert">Counter due</Pill>;
  return <Pill tone="alert">Payment failed</Pill>;
}

export function PrepPill({ state }: { state: 'new' | 'preparing' | 'ready' | 'served' }) {
  const map: Record<string, { tone: PillTone; label: string }> = {
    new: { tone: 'ink', label: 'New' },
    preparing: { tone: 'blue', label: 'Preparing' },
    ready: { tone: 'sage', label: 'Ready' },
    served: { tone: 'outline', label: 'Served' },
  };
  const m = map[state];
  return <Pill tone={m.tone}>{m.label}</Pill>;
}

export function Avatar({ initials }: { initials: string }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gink text-[11px] font-semibold text-onink">
      {initials}
    </span>
  );
}
