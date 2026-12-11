'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { previewTextMenuImportAction } from '@/app/(staff)/dashboard/menus/import-actions';
import type { MenuImportDraft } from '@/lib/menu-import';
import { Card, btn, inputClass } from '@/components/owner/chrome';
import type { PhotoDraft } from '@/components/PhotoImportPanel';

const EXAMPLE = 'STARTERS\nPaneer Tikka 320';
const MAX_TEXT_CHARS = 20_000;

/** Deterministic, no-AI path for owners who have a text menu or no vision service. */
export function TextImportPanel({
  canWrite,
  active = false,
  readOnlyMessage = 'Saving this draft is unavailable for the current role or plan.',
  onDraftChange,
}: {
  canWrite: boolean;
  /** Is this read the one the screen is currently holding as its draft? */
  active?: boolean;
  /** Why saving is unavailable, expressed for this account rather than a generic role claim. */
  readOnlyMessage?: string;
  onDraftChange: (draft: PhotoDraft | null) => void;
}) {
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<MenuImportDraft | null>(null);
  const [error, setError] = useState('');
  const [reading, startReading] = useTransition();
  const readSeq = useRef(0);
  const emitRef = useRef(onDraftChange);
  useEffect(() => {
    emitRef.current = onDraftChange;
  }, [onDraftChange]);

  const read = useCallback((source: string) => {
    const emit = emitRef.current;
    const seq = ++readSeq.current;
    setError('');
    startReading(async () => {
      try {
        const result = await previewTextMenuImportAction(source);
        if (seq !== readSeq.current) return;
        if (!result.ok) {
          setParsed(null);
          emit(null);
          setError(result.error);
          return;
        }

        const draft = result.draft;
        setParsed(draft);
        emit({
          payload: {
            categories: draft.categories.map((category) => ({
              name: category.name,
              items: category.items.map((item) => ({
                name: item.name,
                pricePaise: item.pricePaise,
                description: item.description,
                isVeg: item.isVeg,
                ...(item.variants?.length ? { variants: item.variants } : {}),
              })),
            })),
          },
          crops: [],
          file: null,
        });
      } catch {
        if (seq !== readSeq.current) return;
        setParsed(null);
        emit(null);
        setError('Could not read that text. Try again.');
      }
    });
  }, []);

  // Reading happens as soon as the text looks like a menu, so a paste shows its
  // draft without a second click. Typing still re-reads, and the button is
  // there for an explicit re-read.
  useEffect(() => {
    const trimmed = text.trim();
    if (trimmed === '' || !/\d/.test(trimmed)) return;
    const timer = setTimeout(() => read(text), 700);
    return () => clearTimeout(timer);
  }, [text, read]);

  const itemCount = parsed?.categories.reduce((sum, category) => sum + category.items.length, 0) ?? 0;
  const categoryCount = parsed?.categories.length ?? 0;
  const hasText = text.trim() !== '';

  return (
    <Card className="import-source-card" data-text-import data-active={active ? 'true' : 'false'}>
      <div className="import-source-head">
        <span aria-hidden="true" className="import-source-glyph">
          <svg viewBox="0 0 20 20" fill="none">
            <path
              d="M5 3.5h7.5L16 7v9.5H5z"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path d="M12 3.5V7h3.5M7.5 10h6M7.5 13h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="import-source-title">Paste a menu</h2>
        </div>
        {active && <span className="import-source-badge">In the draft</span>}
      </div>

      <div className="import-source-body">
        <label className="grid gap-1.5 text-[12px] font-medium text-gink-64">
          Menu text
          <textarea
            aria-label="Menu text"
            className={`${inputClass} min-h-36 resize-y font-mono text-[12.5px]!`}
            maxLength={MAX_TEXT_CHARS}
            value={text}
            onChange={(event) => {
              // A pending read belongs to the old text. Invalidate it now,
              // not after the debounce, so it cannot restore a stale draft.
              readSeq.current += 1;
              setText(event.target.value);
              setParsed(null);
              onDraftChange(null);
            }}
            placeholder={'STARTERS\nPaneer Tikka 320\nDal Makhani 280'}
          />
        </label>

        <div className="import-source-actions">
          <button
            type="button"
            className={btn('solid', 'sm')}
            disabled={reading || !hasText}
            onClick={() => read(text)}
          >
            {reading ? 'Reading…' : 'Read the menu'}
          </button>
          <button
            type="button"
            className={btn('quiet', 'sm')}
            disabled={reading}
            onClick={() => {
              readSeq.current += 1;
              setText(EXAMPLE);
              setParsed(null);
              setError('');
              onDraftChange(null);
            }}
          >
            Paste an example
          </button>
          <span className="import-source-count">
            {hasText
              ? `${text.length.toLocaleString()} / ${MAX_TEXT_CHARS.toLocaleString()} characters`
              : 'A heading and a dish with its price is enough'}
          </span>
        </div>

        {error && (
          <p role="alert" className="m-0 text-[12.5px] leading-[1.5] text-[var(--p-due)]">
            {error}
          </p>
        )}

        {parsed && (
          <p role="status" className="import-source-status">
            <strong className="font-semibold text-gink">
              {itemCount} priced dish{itemCount === 1 ? '' : 'es'}
            </strong>{' '}
            in {categoryCount} categor{categoryCount === 1 ? 'y' : 'ies'} — held as the draft below.
          </p>
        )}

        {parsed?.issues.length ? (
          <div role="status" className="import-source-issues">
            <strong className="font-semibold text-gink">
              Check these lines; they were not imported.
            </strong>
            {parsed.issues.map((issue, index) => (
              <p key={`${index}-${issue.line}`} className="m-0">
                <span className="font-mono text-[11.5px]">{issue.line}</span> — {issue.reason}
              </p>
            ))}
          </div>
        ) : null}

        {!canWrite && (
          <p className="m-0 text-[12px] leading-[1.5] text-gink-46">{readOnlyMessage}</p>
        )}
      </div>
    </Card>
  );
}
