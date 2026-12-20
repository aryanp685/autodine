'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The page index for Settings, and the phone shortcut for it.
 *
 * WHY THIS IS A CLIENT ISLAND
 *
 * Settings is nine screens' worth of forms in one scroll. The static index told
 * you where you could go; it never told you where you were, so on a phone --
 * where the index lands at the very bottom -- it was a table of contents after
 * the book. Both surfaces here read the same section ids the page renders, mark
 * the section the reader is actually inside, and draw a thin read-progress rule.
 *
 * No JavaScript is not a broken page: every entry is still a real `href="#id"`
 * anchor that lands on a real heading, exactly as before. The enhancement only
 * adds the current-section marking and smooth travel.
 */

export type SettingsSectionRef = { readonly id: string; readonly label: string };

const PROBE = 140; // px from the top where "the section you are in" begins

function useReadingPosition(ids: readonly string[]) {
  const [active, setActive] = useState('');
  const [progress, setProgress] = useState(0);
  const frame = useRef(0);
  const key = ids.join('|');

  useEffect(() => {
    const els = key
      .split('|')
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));

    const update = () => {
      frame.current = 0;
      let current = '';
      for (const el of els) {
        if (el.getBoundingClientRect().top <= PROBE) current = el.id;
      }
      setActive(current);
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0);
    };

    const onScroll = () => {
      if (!frame.current) frame.current = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [key]);

  return { active, progress };
}

function travel(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  history.replaceState(null, '', `#${id}`);
}

function Chevron() {
  return (
    <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none">
      <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The sticky "On this page" panel used from the laptop breakpoint up. */
export function SettingsIndex({ sections }: { sections: readonly SettingsSectionRef[] }) {
  const ids = sections.map((s) => s.id);
  const { active, progress } = useReadingPosition(ids);

  return (
    <div>
      <div aria-hidden="true" className="mx-2.5 mb-1.5 mt-1 h-[2px] overflow-hidden rounded-full bg-[var(--p-line-soft)]">
        <span
          className="block h-full origin-left rounded-full bg-[var(--p-accent)] transition-transform duration-200 ease-[var(--o-ease)] motion-reduce:transition-none"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
      <nav aria-label="Sections on this page">
        <ul className="m-0 flex list-none flex-col p-0">
          {sections.map((section, i) => {
            const here = active === section.id;
            return (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  aria-current={here ? 'true' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    travel(section.id);
                  }}
                  className={[
                    'group flex items-center gap-2.5 rounded-[var(--p-r-control)] px-2.5 py-2 text-[12.5px] transition-colors duration-150 ease-[var(--o-ease)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]',
                    here
                      ? 'bg-[var(--p-accent-wash)] font-semibold text-gink'
                      : 'text-gink-64 hover:bg-[var(--p-accent-wash)] hover:text-gink',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'tnum text-[10.5px] font-semibold tracking-[0.1em] transition-colors',
                      here ? 'text-[var(--p-accent)]' : 'text-gink-28 group-hover:text-[var(--p-accent)]',
                    ].join(' ')}
                  >
                    {String(i + 1).padStart(2, '0')}
                  </span>{' '}
                  <span className="min-w-0 flex-1 truncate">{section.label}</span>
                  <span
                    aria-hidden="true"
                    className={[
                      'transition-colors',
                      here ? 'text-[var(--p-accent)]' : 'text-gink-46 group-hover:text-[var(--p-accent)]',
                    ].join(' ')}
                  >
                    <Chevron />
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

/**
 * The same index as a single swipeable row of chips above the first form.
 *
 * A phone cannot afford a 300px sticky aside, and the desktop index would only
 * arrive after nine sections of scrolling. The chip row sits where the reader
 * starts and shows the current section by name, so "where am I" needs no
 * guesswork. Buttons, not anchors: the real anchor list above is the no-JS path.
 */
export function SettingsJumpRail({ sections }: { sections: readonly SettingsSectionRef[] }) {
  const ids = sections.map((s) => s.id);
  const { active } = useReadingPosition(ids);
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active) return;
    const chip = row.current?.querySelector<HTMLElement>(`[data-section="${active}"]`);
    // Only move the chip row. scrollIntoView also scrolls the page back
    // to this row when a later section becomes active on a phone.
    const rail = row.current;
    if (!chip || !rail) return;
    const offset = chip.getBoundingClientRect().left - rail.getBoundingClientRect().left;
    rail.scrollLeft += offset + (chip.offsetWidth - rail.clientWidth) / 2;
  }, [active]);

  return (
    <div className="lg:hidden">
      <div
        ref={row}
        role="group"
        aria-label="Jump to a settings section"
        className="-mx-4 flex snap-x gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {sections.map((section, i) => {
          const here = active === section.id;
          return (
            <button
              key={section.id}
              type="button"
              data-section={section.id}
              aria-current={here ? 'true' : undefined}
              onClick={() => travel(section.id)}
              className={[
                'flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-2 text-[12px] whitespace-nowrap transition-colors duration-150 ease-[var(--o-ease)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]',
                here
                  ? 'border-[var(--p-accent)] bg-[var(--p-accent-soft)] font-semibold text-[var(--p-accent-strong)]'
                  : 'border-hair bg-paper text-gink-64',
              ].join(' ')}
            >
              <span className="tnum text-[10px] font-semibold tracking-[0.08em] text-gink-46">
                {String(i + 1).padStart(2, '0')}
              </span>{' '}
              {section.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
