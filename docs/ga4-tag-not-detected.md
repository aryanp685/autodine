# Why GA4 says "Your Google tag wasn't detected on your website"

It is telling the truth, and it is not a bug. Read this before pasting anything
GA suggests.

## What GA's "Test" button does

It fetches `https://autodine.in` as an anonymous visitor and greps the HTML for
`googletagmanager.com`. That visitor has **no consent**, so:

- no banner click has happened,
- `components/Analytics.tsx` has not injected gtag.js,
- the HTML contains no Google tag.

GA reports "not detected". The tag is working exactly as the privacy policy
promises it works.

## Why we cannot just satisfy the button

The obvious "fix" is GA's own snippet, pasted into `<head>`:

```html
<script async src="https://www.googletagmanager.com/gtm.js?id=G-FEFHYC684E"></script>
```

That would:

1. **Break the privacy policy.** `app/privacy/page.tsx` states that Google
   Analytics 4 loads only after the visitor accepts the banner. A tag in the
   HTML loads for everyone, before any choice.
2. **Break the consent banner's whole purpose** — the script identifies the
   visitor on the very first request, before they have been asked.
3. **Double-count** if the consent-gated loader also runs.

So the tag stays consent-gated and GA's button keeps saying "not detected".
That is the correct trade.

## What to use instead

**Realtime**, not the installation test. `autodine.in/debug/analytics` proves
the tag works on a browser that granted consent, and the "Send a test page
view" button there sends a hit on demand and reports whether it reached the
network.

- GA4 → Reports → Realtime (≤30 s after a granted visit)
- GA4 → Admin → Data streams → your stream → **Diagnostics** (GA's own view)

If Realtime stays empty while `/debug/analytics` shows all green, the browser is
blocking Google — the diagnostics page now names which layer.
