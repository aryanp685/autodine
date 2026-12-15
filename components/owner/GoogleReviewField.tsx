'use client';

import { useState } from 'react';
import { MAX_GOOGLE_REVIEW_URL_LENGTH, normalizeGoogleReviewInput } from '@/lib/settings-input';

export function GoogleReviewField({ initialValue, disabled, className }: {
  initialValue: string;
  disabled: boolean;
  className: string;
}) {
  const [value, setValue] = useState(initialValue);
  const link = normalizeGoogleReviewInput(value);
  return (
    <>
      <input
        id="settings-google-review"
        className={className}
        name="googleReviewUrl"
        type="text"
        spellCheck={false}
        autoCapitalize="none"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        disabled={disabled}
        aria-invalid={link === ''}
        aria-describedby="settings-review-hint"
        placeholder="https://g.page/r/…/review or Google Place ID"
      />
      <div id="settings-review-hint" className="mt-2 text-[12.5px] leading-relaxed text-gink-64">
        {link ? (
          <>
            <a href={link} target="_blank" rel="noopener noreferrer" className="font-semibold text-gink underline underline-offset-2">
              Preview guest link
            </a>
            <p>Check that Google opens this outlet before saving. A Maps link may open the listing first.</p>
          </>
        ) : value.trim().length > MAX_GOOGLE_REVIEW_URL_LENGTH ? (
          <p role="alert">The link exceeds {MAX_GOOGLE_REVIEW_URL_LENGTH} characters. Use the short review link from Google Business Profile.</p>
        ) : link === '' ? (
          <p role="alert">Enter a valid Google review link, Maps listing or Place ID.</p>
        ) : (
          <p>Paste this outlet’s review link from Google Business Profile. Leave blank to hide the invitation.</p>
        )}
      </div>
    </>
  );
}
