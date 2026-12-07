'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useState, type InputHTMLAttributes, type ReactNode } from 'react';

type FieldType = 'text' | 'email' | 'tel' | 'password';
type FieldIcon = 'mail' | 'lock' | 'user' | 'store' | 'phone' | 'none';

function resolveIcon(icon: FieldIcon | undefined, type: FieldType, name: string): FieldIcon {
  if (icon) return icon;
  if (type === 'email') return 'mail';
  if (type === 'password') return 'lock';
  if (type === 'tel') return 'phone';
  if (name === 'fullName') return 'user';
  if (name === 'restaurantName') return 'store';
  return 'none';
}

function LeadingGlyph({ kind }: { kind: Exclude<FieldIcon, 'none'> }) {
  switch (kind) {
    case 'mail':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <path d="m4 7 8 6 8-6" />
        </svg>
      );
    case 'lock':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="11" width="16" height="10" rx="2.5" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          <circle cx="12" cy="16" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'user':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
        </svg>
      );
    case 'store':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 10h16l-1.2-5.2A1.5 1.5 0 0 0 17.34 4H6.66A1.5 1.5 0 0 0 5.2 4.8L4 10Z" />
          <path d="M5 10v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9" />
          <path d="M9.5 20v-5.5h5V20" />
        </svg>
      );
    case 'phone':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6.6 3.8h3.1l1.4 4-2 1.5a13 13 0 0 0 5.6 5.6l1.5-2 4 1.4v3.1a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 6a2 2 0 0 1 2-2.2Z" />
        </svg>
      );
  }
}

/**
 * A labelled account field with a crisp leading outline icon, password reveal
 * toggle, and inline validation message where the hint sits.
 *
 * Validation is presentation only. The input keeps its native attributes and
 * the server action underneath is unchanged, so a client message can never be
 * the thing that decides whether an account is created.
 */
export function AuthField({
  id,
  name,
  label,
  labelRight,
  type = 'text',
  icon,
  autoComplete,
  placeholder,
  defaultValue,
  required = false,
  minLength,
  hint,
  requiredMessage,
  invalidMessage,
  showRequirements = false,
  compact = false,
  inputMode,
  className = '',
}: {
  id: string;
  name: string;
  label: string;
  labelRight?: ReactNode;
  type?: FieldType;
  icon?: FieldIcon;
  autoComplete?: string;
  placeholder?: string;
  /** Fills the input on first render; the owner can still edit it. */
  defaultValue?: string;
  required?: boolean;
  minLength?: number;
  hint?: string;
  requiredMessage?: string;
  invalidMessage?: string;
  /** Password only: a live checklist for the rule the server also enforces. */
  showRequirements?: boolean;
  /** Slightly tighter height for dense multi-field forms such as signup. */
  compact?: boolean;
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'];
  className?: string;
}) {
  const reduce = useReducedMotion();
  const describedBy = `${id}-help`;
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [value, setValue] = useState(defaultValue ?? '');
  const [touched, setTouched] = useState(false);

  const glyph = resolveIcon(icon, type, name);

  const messageFor = (input: HTMLInputElement): string | null => {
    const validity = input.validity;
    if (validity.valueMissing) return requiredMessage ?? `${label} is required.`;
    if (validity.typeMismatch) return invalidMessage ?? 'Enter a valid email address.';
    if (validity.tooShort) return `Use at least ${minLength} characters.`;
    return null;
  };

  const check = (input: HTMLInputElement) => setError(messageFor(input));

  const passwordRules = [
    { label: `At least ${minLength ?? 10} characters`, met: minLength ? value.length >= minLength : true },
    { label: 'An uppercase letter', met: /[A-Z]/.test(value) },
    { label: 'A lowercase letter', met: /[a-z]/.test(value) },
    { label: 'A number', met: /[0-9]/.test(value) },
    { label: 'A special character', met: /[^\p{L}\p{N}\s]/u.test(value) },
    { label: 'No spaces at the start or end', met: value.length > 0 && value === value.trim() },
  ];
  const showChecklist = showRequirements && (touched || value.length > 0);

  return (
    <div className={className}>
      <div className={`flex items-baseline justify-between gap-2 ${compact ? 'mb-1' : 'mb-1.5'}`}>
        <label
          htmlFor={id}
          className={`block font-medium tracking-[-0.005em] text-[var(--auth-heading)] ${
            compact ? 'text-[11.5px] leading-tight lg:text-[12px]' : 'text-[13px]'
          }`}
        >
          {label}
        </label>
        {labelRight ? <span className="shrink-0 text-[12px]">{labelRight}</span> : null}
      </div>

      <div className="relative">
        {glyph !== 'none' ? (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 flex items-center text-[var(--auth-field-icon)]/80 ${
              compact ? 'left-3' : 'left-3.5'
            }`}
          >
            <LeadingGlyph kind={glyph} />
          </span>
        ) : null}

        <input
          id={id}
          name={name}
          type={type === 'password' && revealed ? 'text' : type}
          autoComplete={autoComplete}
          placeholder={placeholder}
          defaultValue={defaultValue}
          required={required}
          minLength={minLength}
          inputMode={inputMode}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`w-full rounded-[12px] border bg-[var(--auth-field-bg)] text-[var(--auth-heading)] placeholder:text-[var(--auth-field-placeholder)] transition-[border-color,background-color,box-shadow] duration-150 focus:border-[var(--auth-accent)] focus:bg-white focus:ring-2 focus:ring-[var(--auth-accent)]/15 focus:outline-none ${
            compact ? 'h-[39px] md:placeholder:text-[11.5px] lg:placeholder:text-[13px] xl:h-[41px]' : 'h-[45px]'
          } ${glyph !== 'none' ? (compact ? 'pl-9' : 'pl-10') : 'px-3.5'} ${
            type === 'password' ? 'pr-10' : compact ? 'pr-2.5' : 'pr-3.5'
          } ${
            error
              ? 'border-[var(--p-due)] focus:border-[var(--p-due)] focus:ring-[var(--p-due)]/20'
              : 'border-[var(--auth-field-border)] hover:border-[var(--auth-divider)]'
          }`}
          onInput={(event) => {
            setValue(event.currentTarget.value);
            if (error && event.currentTarget.validity.valid) setError(null);
          }}
          onBlur={(event) => {
            setTouched(true);
            if (event.currentTarget.value.trim()) check(event.currentTarget);
          }}
          onInvalid={(event) => {
            event.preventDefault();
            check(event.currentTarget);
          }}
        />

        {type === 'password' ? (
          <button
            type="button"
            onClick={() => setRevealed((current) => !current)}
            aria-label={revealed ? 'Hide password' : 'Show password'}
            aria-pressed={revealed}
            className="absolute inset-y-0 right-1.5 my-auto grid size-8 place-items-center rounded-full text-[var(--p-ink-46)] transition-colors hover:bg-[var(--auth-eyebrow-bg)] hover:text-[var(--auth-heading)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--auth-accent)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {revealed ? (
                <>
                  <path d="M3 12c0-1.8 3.6-7 9-7s9 5.2 9 7-3.6 7-9 7-9-5.2-9-7Z" />
                  <circle cx="12" cy="12" r="2.6" />
                </>
              ) : (
                <>
                  <path d="M3 3l18 18" />
                  <path d="M10.6 10.7a2 2 0 0 0 2.8 2.8" />
                  <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.4 0 9 5.2 9 7a12 12 0 0 1-2.4 3.4M6.6 6.7C4.3 8.2 3 10.2 3 12c0 1.8 3.6 7 9 7a9.7 9.7 0 0 0 4.2-1" />
                </>
              )}
            </svg>
          </button>
        ) : null}
      </div>

      <div id={describedBy} aria-live="polite">
        <AnimatePresence initial={false} mode="wait">
          {error ? (
            <motion.p
              key="error"
              initial={reduce ? false : { opacity: 0, y: -3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -3 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="mt-1 text-[11.5px] leading-[1.45] text-[var(--p-due)]"
            >
              {error}
            </motion.p>
          ) : hint ? (
            <p key="hint" className="mt-1 text-[11.5px] leading-[1.45] text-[var(--p-ink-46)]">
              {hint}
            </p>
          ) : null}
        </AnimatePresence>
      </div>

      {showChecklist ? (
        <ul aria-label="Password requirements" className="mt-2 grid list-none grid-cols-1 gap-1 p-0 text-[11px] sm:grid-cols-2">
          {passwordRules.map((rule) => (
            <li
              key={rule.label}
              className={
                rule.met
                  ? 'flex items-center gap-1.5 text-forest'
                  : 'flex items-center gap-1.5 text-[var(--p-ink-46)]'
              }
            >
              <span
                aria-hidden="true"
                className={`grid size-3.5 shrink-0 place-items-center rounded-full text-[8px] ${
                  rule.met ? 'bg-forest-soft' : 'bg-[var(--auth-eyebrow-bg)]'
                }`}
              >
                {rule.met ? '✓' : '·'}
              </span>
              <span>
                {rule.label}
                <span className="sr-only">{rule.met ? ' — met' : ' — not met yet'}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** A short, honest confirmation that the form is working, not stuck. */
export function AuthSpinner() {
  const reduce = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      className="inline-block size-3.5 rounded-full border-2 border-white/35 border-t-white"
      animate={reduce ? undefined : { rotate: 360 }}
      transition={reduce ? undefined : { duration: 0.9, ease: 'linear', repeat: Infinity }}
    />
  );
}
