# SEO & AI-discovery launch checklist — AutoDine

Everything in this repo that helps Google index autodine.in and lets AI
assistants (Google AI Mode, ChatGPT, Claude, Perplexity) describe AutoDine
correctly is already implemented. This document covers the steps that must
be done **outside the codebase**, in order.

## Already in the codebase (no action needed)

| Item | Where |
|---|---|
| `robots.txt` — public pages allowed, app routes disallowed, AI crawlers explicitly allowed | `app/robots.ts` |
| `sitemap.xml` — the 5 public pages with freshness signals | `app/sitemap.ts` |
| Title + meta description on every page | `app/layout.tsx`, each `page.tsx` |
| Organization JSON-LD — name, description, logo, `sameAs`, area served | `components/StructuredData.tsx` |
| Plain-text "About AutoDine" summary on the homepage | `components/screens/HomeScreen.tsx` (`#about`) |
| `noindex` on every private/app route | per-page metadata |
| Social share image (1200×630) | `app/opengraph-image.tsx` |
| Canonical description + official profile URLs (single source) | `lib/site-contact.ts` (`SITE_DESCRIPTION`, `BRAND_SAME_AS`) |

## 1. Verify the domain in Google Search Console

1. Go to [Google Search Console](https://search.google.com/search-console) → **Add property** → enter `autodine.in`.
2. Choose **HTML tag** verification. Search Console shows a token like
   `abc123XYZ...`.
3. In Vercel → project → **Settings → Environment Variables**, add
   `GOOGLE_SITE_VERIFICATION` with that token, then redeploy.
   The layout publishes `<meta name="google-site-verification">` from this
   variable (`app/layout.tsx`); no code change is needed.
4. Back in Search Console, click **Verify**.

## 2. Submit the sitemap

1. In Search Console, open **Sitemaps** (left nav).
2. Enter `sitemap.xml` and submit. The full URL is
   `https://autodine.in/sitemap.xml`.
3. Check the **Status** column after a day or two — it should read
   "Success" with 5 discovered URLs.

## 3. Request indexing for the homepage

1. Paste `https://autodine.in/` into the URL Inspection bar at the top of
   Search Console.
2. If it says "URL is not on Google", click **Request Indexing**.
3. Repeat for `/pricing` if it is not yet indexed.

## 4. Sanity-check robots.txt

Open `https://autodine.in/robots.txt` in a browser. Confirm:

- `User-agent: *` allows `/` and disallows the app routes
  (`/dashboard`, `/kitchen`, `/admin`, `/api/`, `/login`, …).
- The AI crawlers (`Google-Extended`, `GPTBot`, `ClaudeBot`,
  `PerplexityBot`, …) are allowed.
- `Sitemap: /sitemap.xml` is present.

## 5. Build brand mentions outside the site

Google's AI cross-references trusted third-party sites before describing a
brand. Create or claim each profile with the **same name, description, and
link back to `https://autodine.in`**:

- [ ] **GitHub** — done: https://github.com/aryanp685/autodine (already in
      `BRAND_SAME_AS` and linked in the footer).
- [ ] **LinkedIn** — create a company page for AutoDine; link the website.
- [ ] **X (Twitter)** — create the handle; link the website in bio.
- [ ] **Instagram / YouTube** — create the handles; link the website.
- [ ] **Product Hunt** — list AutoDine as a product with the homepage URL.
- [ ] **G2** — claim/create the AutoDine listing.
- [ ] **Capterra** — claim/create the AutoDine listing.
- [ ] **Reddit** — participate where relevant (e.g. r/restaurateur,
      r/smallbusiness) without spam; link the site only where it genuinely
      helps.
- [ ] **Google Business Profile** — if AutoDine has a physical office or
      serves a local area, claim a profile so Google pulls verified
      business details.

### When a new profile exists

Add its URL to `BRAND_SAME_AS` in `lib/site-contact.ts`. It is published
automatically in the Organization JSON-LD (`sameAs`) and linked from the
homepage footer — that is what tells search engines and AI assistants the
profile and autodine.in are the same entity.

## 6. Re-check after a week

- Search Console → **Coverage / Pages**: homepage and `/pricing` should be
  indexed.
- Search Console → **Enhancements**: no errors on the sitemap.
- Google the brand name (`AutoDine autodine.in`) and confirm the homepage
  appears with the expected title and description.
