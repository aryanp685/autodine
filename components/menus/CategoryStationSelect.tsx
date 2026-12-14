'use client';

import { useState, useTransition } from 'react';
import { KOT_STATIONS, normalizeKotStation } from '@/lib/kot';
import { updateCategoryStationAction } from '@/app/(staff)/dashboard/menus/actions';

export function CategoryStationSelect({
  categoryId,
  categoryName,
  initialStation,
  readOnly = false,
}: {
  categoryId: string;
  categoryName: string;
  initialStation?: string | null;
  readOnly?: boolean;
}) {
  const [value, setValue] = useState(() => normalizeKotStation(initialStation));
  const [pending, startTransition] = useTransition();

  return (
    <select
      aria-label={`KOT station for ${categoryName}`}
      value={value}
      disabled={pending || readOnly}
      onChange={(e) => {
        const next = normalizeKotStation(e.target.value);
        setValue(next);
        startTransition(async () => {
          const res = await updateCategoryStationAction(categoryId, next);
          if (!res.ok) setValue(normalizeKotStation(initialStation));
        });
      }}
      className="h-6 w-[104px] max-w-full min-w-0 rounded-[var(--p-r-chip)] border border-hair bg-paper pl-1.5 pr-7 text-[11.5px] font-medium text-gink-64 outline-none hover:border-hair-strong hover:text-gink focus-visible:border-gink disabled:opacity-50"
    >
      {KOT_STATIONS.map((s) => (
        <option key={s.key} value={s.key}>
          {s.label}
        </option>
      ))}
    </select>
  );
}
