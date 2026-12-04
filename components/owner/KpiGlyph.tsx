import type { ReactNode } from 'react';

export type KpiTone = 'forest' | 'orange' | 'pine' | 'due';

export type KpiIconName =
  | 'receipt'
  | 'alert'
  | 'wallet'
  | 'check'
  | 'utensils'
  | 'layers'
  | 'eyeOff'
  | 'book'
  | 'table'
  | 'powerOff'
  | 'clock'
  | 'flame'
  | 'bell'
  | 'creditCard'
  | 'split'
  | 'fileText'
  | 'image'
  | 'palette'
  | 'sparkles'
  | 'trending'
  | 'star'
  | 'printer'
  | 'users'
  | 'percent'
  | 'store'
  | 'upload'
  | 'list';

const PATHS: Record<KpiIconName, ReactNode> = {
  receipt: (
    <>
      <path d="M5 3v18l2.5-1.6L10 21l2-1.6L14 21l2.5-1.6L19 21V3l-2.5 1.6L14 3l-2 1.6L10 3 7.5 4.6 5 3Z" />
      <path d="M8.5 9h7M8.5 13h4.5" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4.5M12 16h.01" />
    </>
  ),
  wallet: (
    <>
      <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5" />
      <circle cx="16.5" cy="13" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.2 2.4 2.4 4.8-5.1" />
    </>
  ),
  utensils: (
    <>
      <path d="M4 3v6a3 3 0 0 0 6 0V3M7 3v18" />
      <path d="M17 3c1.6 1.8 2 4.3 2 7h-3v11" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z" />
      <path d="m3 12 9 4.5 9-4.5" />
      <path d="m3 16.5 9 4.5 9-4.5" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M9.9 4.2A10.2 10.2 0 0 1 12 4c5 0 9 3.6 10 8a10.4 10.4 0 0 1-3.1 5" />
      <path d="M6.6 6.6A10.5 10.5 0 0 0 2 12c1 4.4 5 8 10 8a9.8 9.8 0 0 0 5.4-1.6" />
      <path d="M3 3l18 18" />
    </>
  ),
  book: (
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" />
    </>
  ),
  table: (
    <>
      <path d="M3 10h18M5 10v8M19 10v8M9 10v4h6v-4" />
      <path d="M7 6h10" />
    </>
  ),
  powerOff: (
    <>
      <path d="M12 3v7" />
      <path d="M16.9 6.6a8 8 0 1 1-9.8 0" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.2 2" />
    </>
  ),
  flame: (
    <path d="M12 2.8c.8 3.2-1.2 4.9-1.2 6.8a2.8 2.8 0 0 0 4.8 1.9c.2.8.4 1.6.4 2.5a6 6 0 1 1-12 0c0-3.4 2.2-6.2 4.4-8.2-.1 1.3.4 2.2 1.2 2.7C9.7 6.2 10.6 4.1 12 2.8Z" />
  ),
  bell: (
    <>
      <path d="M4 17h16" />
      <path d="M6 17a6 6 0 1 1 12 0" />
      <path d="M12 8v3M10 8h4" />
    </>
  ),
  creditCard: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3 10h18M7 15h3.5" />
    </>
  ),
  split: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v18M12 12h9" />
    </>
  ),
  fileText: (
    <>
      <path d="M14 2.5H7a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5L14 2.5Z" />
      <path d="M14 2.5v5h5M9 12.5h6M9 16h4" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="8.5" cy="9.5" r="1.4" fill="currentColor" stroke="none" />
      <path d="m21 15.5-5-5-7 7" />
    </>
  ),
  palette: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18h1.5a2.2 2.2 0 0 0 1.6-3.7 2.2 2.2 0 0 1 1.6-3.7H18a3 3 0 0 0 3-3A7.6 7.6 0 0 0 12 3Z" />
      <circle cx="7.8" cy="10.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="11.5" cy="7.6" r="1" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="9.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  sparkles: (
    <>
      <path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z" />
      <path d="M19 16v4M17 18h4" />
    </>
  ),
  trending: (
    <>
      <path d="M4 18h16" />
      <path d="M6.5 14v-3M10.5 14V9M14.5 14v-4M18.5 14V6" />
      <path d="m5.5 9.5 4-3 3.5 1.8 5.2-4.3" />
    </>
  ),
  star: (
    <path d="m12 3.4 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.6l-5.2 2.8 1-5.8-4.2-4.1 5.8-.8L12 3.4Z" />
  ),
  printer: (
    <>
      <path d="M6 9V4h12v5" />
      <rect x="4" y="9" width="16" height="8" rx="2" />
      <path d="M7 14h10v6H7v-6Z" />
    </>
  ),
  users: (
    <>
      <circle cx="9.5" cy="8.5" r="3" />
      <path d="M3.5 19a6 6 0 0 1 12 0" />
      <circle cx="16.8" cy="9.5" r="2.2" />
      <path d="M17 13.8a4.5 4.5 0 0 1 3.8 4.4" />
    </>
  ),
  percent: (
    <>
      <path d="M18 6 6 18" />
      <circle cx="7.5" cy="7.5" r="2.2" />
      <circle cx="16.5" cy="16.5" r="2.2" />
    </>
  ),
  store: (
    <>
      <path d="M4 9.5 5.6 4h12.8L20 9.5a2.6 2.6 0 0 1-5.2 0 2.6 2.6 0 0 1-5.6 0 2.6 2.6 0 0 1-5.2 0Z" />
      <path d="M5.5 12v8h13v-8" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" />
      <path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16" />
    </>
  ),
  list: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="18" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
};

const WAVES = {
  a: {
    stroke: 'M0 30 C 44 22, 74 34, 118 23 C 160 13, 198 28, 260 14',
    fill: 'M0 30 C 44 22, 74 34, 118 23 C 160 13, 198 28, 260 14 L 260 44 L 0 44 Z',
  },
  b: {
    stroke: 'M0 24 C 48 33, 86 15, 134 26 C 180 35, 218 18, 260 22',
    fill: 'M0 24 C 48 33, 86 15, 134 26 C 180 35, 218 18, 260 22 L 260 44 L 0 44 Z',
  },
  c: {
    stroke: 'M0 31 C 52 27, 94 18, 140 27 C 186 35, 224 20, 260 16',
    fill: 'M0 31 C 52 27, 94 18, 140 27 C 186 35, 224 20, 260 16 L 260 44 L 0 44 Z',
  },
  d: {
    stroke: 'M0 20 C 46 29, 92 25, 138 19 C 182 13, 220 31, 260 23',
    fill: 'M0 20 C 46 29, 92 25, 138 19 C 182 13, 220 31, 260 23 L 260 44 L 0 44 Z',
  },
} as const;

/** Inline 1.8px stroke glyph matching the approved Orange Dashboard icon family. */
export function StaffIcon({
  name,
  size = 18,
  className = '',
}: {
  name: KpiIconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {PATHS[name]}
    </svg>
  );
}

/** Circular 44px icon disc used inside staff KPI wave cards. */
export function KpiIcon({
  name,
  tone = 'forest',
}: {
  name: KpiIconName;
  tone?: KpiTone;
}) {
  return (
    <span aria-hidden="true" className={`staff-kpi-icon staff-kpi-icon--${tone}`}>
      <StaffIcon name={name} size={20} />
    </span>
  );
}

/** Soft curved bottom wave accent matching the approved Orange Dashboard KPI cards. */
export function KpiWave({
  tone = 'green',
  variant = 'a',
  id,
}: {
  tone?: 'green' | 'orange';
  variant?: keyof typeof WAVES;
  id: string;
}) {
  const path = WAVES[variant];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 260 44"
      preserveAspectRatio="none"
      className={`staff-kpi-wave staff-kpi-wave--${tone}`}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.2" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={path.fill} fill={`url(#${id})`} />
      <path
        d={path.stroke}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
