# SEO + AI search: what ships in code, and what only you can do

Everything here was implemented against **the product that exists**: QR table
ordering and restaurant management. Nothing claims a drive-thru voice system,
because the codebase contains none — `drive-thru`, `voice ordering` and
`speech-to-text` appear zero times in it, and a page that promises them would be
a claim Google can check and an assistant will refuse to repeat.

---

## 1. What is now in the code

### Metadata

| Where | What |
|---|---|
| `app/layout.tsx` | `metadataBase` from `SITE_URL` / `NEXT_PUBLIC_SITE_URL` / Vercel production URL / `https://autodine.in`. Title, 152-character description, Open Graph, Twitter card, `robots: index, follow` with `max-image-preview: large`. |
| `app/page.tsx` | The homepage repeats its own `openGraph`, **including `images`**, because a page-level `openGraph` object *replaces* the layout's rather than merging. Omitting `images` there is what left the homepage with no `og:image` at all. |
| `public/og-image.jpg` | A real 1200×630 card. `app/opengraph-image.tsx` was deleted: a file convention wins silently over `metadata.openGraph.images`, so the static card was never emitted while the route existed. |

The homepage description is 146 characters; the site description 152. Both were
measured at 93 and 175.

### Sitemap and robots

`app/sitemap.ts` lists five URLs, all absolute: `/`, `/pricing`, `/terms`,
`/privacy`, `/cookies`.

Two deliberate omissions, both commented in the file:

- **`/signup`** — `robots.ts` disallows it. A disallowed URL in a sitemap is a
  Search Console warning ("Submitted URL blocked by robots.txt").
- **`/demo/menu`** — crawlable but not a destination the marketing pages link
  to. A test in `components/screens/HomeScreen.test.tsx` states the rule: *"A
  sample-menu detour in place of showing the product. It is gone, and nothing
  here may bring it back."* Submitting a page the site refuses to link to asks
  Google to rank an orphan.

`robots.txt` publishes **absolute** Sitemap URLs. Google accepts a relative one;
Bing, Yandex and several AI crawlers skip it silently.

### Structured data

| Graph | Where | Why |
|---|---|---|
| `Organization` | every page (`components/StructuredData.tsx`) | Brand identity, logo, `sameAs`. |
| `SoftwareApplication` | homepage only (`ProductStructuredData`) | `applicationCategory: BusinessApplication`, `operatingSystem`, 7-item `featureList`, and **three `Offer`s generated from `lib/plans.ts`** — so the prices cannot disagree with `/pricing`. |
| `FAQPage` | homepage only | Seven answers, 47–54 words, each naming Autodine and autodine.in. Built from `lib/faq.ts`, which the **visible** section renders. |

Google grants an FAQ rich result only when the answer is on the page. Two
hand-maintained copies are how that stops being true, so there is one.

None of the answers compares Autodine to another vendor. `lib/faq.test.ts`
asserts this, along with the word count and the price match.

### Visible content

- `components/FaqSection.tsx` — `<FAQ>` rendered as plain HTML, no client JS, no
  accordion. A collapsed answer is content a crawler may read and a person
  cannot.
- Three answer-target headings written for the phrases people type before they
  know the brand: *"What is a QR code ordering system for restaurants?"*,
  *"How do you automate table ordering in a restaurant?"*, *"How does Autodine
  compare with a paper menu and a waiter?"*
- Internal links: `/pricing` → `/#faq`, `/#how`, `/#screens`; homepage footer →
  `/#faq`.

### Diagnostics

**`autodine.in/debug/seo`** — eleven checks, public (no session) and
`robots: noindex, nofollow`. Screenshot it instead of guessing.

---

## 2. What only you can do

### The one that explains "site:autodine.in shows nothing"

`sitemap.xml` is now valid and absolute, and `robots.txt` allows crawlers. Before
this change the sitemap could emit relative `<loc>` values, which Search Console
**rejects as a whole file** — every URL in it, undiscovered. That was very likely
the blocker. It is fixed, but Google still has to crawl.

1. **Google Search Console** → add the property `autodine.in` (Domain property,
   verify by DNS TXT). Verifying a *URL-prefix* property works too; set
   `GOOGLE_SITE_VERIFICATION` in Vercel to publish the meta tag.
2. **Sitemaps** → submit `https://autodine.in/sitemap.xml`.
3. **URL Inspection** → paste `https://autodine.in/` → *Request indexing*.
   Repeat for `/pricing`. There is a daily quota; two or three URLs is enough.
4. **Wait.** A brand-new domain commonly takes **1–4 weeks** for the first
   crawl and 2–8 weeks to appear for its own name. `site:` returning nothing
   before that is expected, not a failure.
5. **Bing Webmaster Tools** → import from Search Console. This is also what
   feeds **ChatGPT search** most of the time.

### Proving the card and the schema

- **Open Graph**: <https://www.opengraph.xyz/> or paste `autodine.in` into
  WhatsApp/Slack/LinkedIn once. The card should show the cream 1200×630 image.
- **Schema**: <https://search.google.com/test/rich-results> on
  `https://autodine.in/`. Expect **Organization**, **SoftwareApplication** and
  **FAQ** with no errors. Warnings about optional fields are acceptable.
- **Schema drift**: after any copy edit, run `npm test` —
  `lib/faq.test.ts` fails if an answer drifts out of 40–60 words, stops naming
  the product, gains an unverifiable comparison, or states a price that is not
  in `lib/plans.ts`.

### AI search (ChatGPT / Gemini / Perplexity)

`robots.txt` already allows `GPTBot`, `ChatGPT-User`, `PerplexityBot`,
`ClaudeBot`, `Google-Extended`, `Applebot-Extended`, `Meta-ExternalAgent` and
`cohere-ai`. Nothing more is needed in code.

What remains is **being mentioned elsewhere**, which no site can do for itself:

1. **Perplexity** draws heavily on Reddit and on pages with clear, dated
   answers. One honest post in an Indian restaurant-owners community describing
   your own experience is worth more than any on-page change.
2. **A directory presence** — G2, Capterra, Product Hunt, or even a Google
   Business Profile — gives an assistant a second source that names AutoDine,
   so it can answer with a citation instead of ignoring the brand.
3. **Do not paste GA's or any tool's own snippet into `<head>`.** Everything
   that loads before consent contradicts `app/privacy/page.tsx`.

Until a third-party source exists, an assistant asked "what is Autodine?" has
one page to read. That page is now accurate and structured; it just is not yet
corroborated.

---

## 3. Deploy checklist

| # | Step | Done? |
|---|---|---|
| 1 | Deploy `main` | ✅ |
| 2 | `autodine.in/sitemap.xml` — 5 absolute URLs | ✅ |
| 3 | `autodine.in/robots.txt` — absolute Sitemap line | ✅ |
| 4 | `autodine.in/debug/seo` — all checks green except the expected noindex | ✅ |
| 5 | Rich Results Test on `/` | ☐ |
| 6 | Search Console: verify property | ☐ |
| 7 | Search Console: submit sitemap | ☐ |
| 8 | Search Console: request indexing for `/` and `/pricing` | ☐ |
| 9 | Bing Webmaster Tools: import | ☐ |
| 10 | Wait 1–4 weeks, then re-check `site:autodine.in` | ☐ |

---

## 4. What was deliberately NOT done

| Requested | Why it is absent |
|---|---|
| AI voice drive-thru copy, FAQ answers about McDonald's IBM | The product does not do it. Zero occurrences of `drive-thru` or `speech-to-text` in the repository. Claiming it would create a mismatch between schema, visible copy and the actual product — which costs rankings and makes an assistant refuse to cite the page. |
| `title` template `"%s | Autodine"` | Every page already publishes a fully branded title (`Pricing · AutoDine`). A template appends the brand a second time: `"Pricing · AutoDine · AutoDine"`. |
| `/how-it-works`, `/for-restaurants`, `/contact` pages | They would be near-duplicates of the homepage sections that already rank for the same queries, and thin duplicates dilute a new domain. The homepage covers all three. Adding them is the right move **after** the first pages are indexed — `docs/seo-launch-checklist.md` tracks it. |
| WebP conversion of `public/img/*.jpg` | `next/image` already negotiates WebP/AVIF per request and sizes per breakpoint, so the served bytes are already converted. Converting the originals would change nothing a visitor downloads and would break every existing `og:image`-style direct reference. |
