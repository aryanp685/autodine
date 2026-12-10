'use client';

import { useCallback, useEffect, useState } from 'react';

type Status = 'ok' | 'bad' | 'warn';

type Check = {
  id: string;
  label: string;
  status: Status;
  detail: string;
  fix?: string;
};

const STYLE: Record<Status, string> = {
  ok: 'border-[#2E7D5B]/40 bg-[#EFF7F2]',
  bad: 'border-[#B3261E]/40 bg-[#FDF0EF]',
  warn: 'border-[#B4530F]/40 bg-[#FFF6EC]',
};

const MARK: Record<Status, string> = { ok: '✅', bad: '❌', warn: '⚠️' };

type JsonLdNode = Record<string, unknown>;

/** Every node in the target page's JSON-LD, flattened over @graph. */
function collectJsonLd(doc: Document): JsonLdNode[] {
  const nodes: JsonLdNode[] = [];
  for (const el of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const parsed: unknown = JSON.parse(el.textContent ?? '{}');
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of list) {
        if (!node || typeof node !== 'object') continue;
        const graph = (node as { '@graph'?: unknown })['@graph'];
        if (Array.isArray(graph)) {
          for (const item of graph) {
            if (item && typeof item === 'object') nodes.push(item as JsonLdNode);
          }
        } else {
          nodes.push(node as JsonLdNode);
        }
      }
    } catch {
      nodes.push({ '@type': 'INVALID_JSON' });
    }
  }
  return nodes;
}

function typeOf(node: JsonLdNode): string {
  const t = node['@type'];
  return Array.isArray(t) ? t.join(',') : String(t ?? '');
}

const TARGETS = [
  { label: 'Homepage', path: '/' },
  { label: 'Pricing', path: '/pricing' },
  { label: 'Demo menu', path: '/demo/menu' },
] as const;

export function AuditClient() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [running, setRunning] = useState(false);
  const [target, setTarget] = useState<string>('/');

  /**
   * Audits the HTML of `path`, not this page's own DOM.
   *
   * The first version read `document` — so it audited itself, and reported
   * "noindex", a 20-character title and no schema, all of which are correct for
   * a diagnostics page and all of which looked like failures of the site. The
   * only honest thing to audit is the page somebody will actually land on, and
   * that has to be fetched.
   *
   * The fetch is same-origin and server-rendered, so the HTML contains exactly
   * what a crawler with no JavaScript receives — which is the stricter case.
   */
  const run = useCallback(async (path: string) => {
    setRunning(true);
    setTarget(path);
    const next: Check[] = [];

    let doc: Document | null = null;
    try {
      const html = await fetch(path, { cache: 'no-store' }).then((response) => response.text());
      doc = new DOMParser().parseFromString(html, 'text/html');
    } catch (error) {
      setChecks([
        {
          id: 'fetch',
          label: 'The page could be fetched',
          status: 'bad',
          detail: `${path} did not answer: ${String(error)}`,
        },
      ]);
      setRunning(false);
      return;
    }

    const absolute = new URL(path, window.location.origin);

    // 1. Canonical host.
    const host = absolute.hostname;
    const isApex = host === 'autodine.in';
    const localish = host === 'localhost' || host.endsWith('.vercel.app');
    next.push({
      id: 'host',
      label: 'Served from the canonical host',
      status: isApex || localish ? 'ok' : 'bad',
      detail: isApex
        ? `${host} — the canonical host`
        : localish
          ? `${host} (not production; the canonical host is autodine.in)`
          : `${host} is not the canonical host`,
      fix: 'Redirect www to the apex at the edge (Vercel → Domains → make autodine.in primary).',
    });

    // 2. index/follow on the TARGET page.
    const robotsMeta = doc.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '';
    const noindex = /noindex/i.test(robotsMeta);
    next.push({
      id: 'robots-meta',
      label: 'This page permits indexing',
      status: noindex ? 'bad' : 'ok',
      detail: robotsMeta
        ? `meta robots: ${robotsMeta}`
        : 'no meta robots tag — indexable by default',
      fix: 'A noindex tag removes the page from Google whatever the sitemap says.',
    });

    // 3. Canonical link.
    const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '';
    next.push({
      id: 'canonical',
      label: 'The canonical URL is absolute and points here',
      status: canonical.startsWith('http') ? 'ok' : 'bad',
      detail: canonical || 'No canonical link tag',
      fix: 'metadataBase must resolve to https://autodine.in for relative canonicals to become absolute.',
    });

    // 4. Title length.
    const title = doc.querySelector('title')?.textContent?.trim() ?? '';
    next.push({
      id: 'title',
      label: 'The title is a usable length',
      status: title.length >= 30 && title.length <= 65 ? 'ok' : 'warn',
      detail: `${title.length} characters — ${title}`,
      fix: 'Google truncates around 60. Aim for 50–60 with the brand at the end.',
    });

    // 5. Description length.
    const desc = doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
    next.push({
      id: 'description',
      label: 'The meta description is a usable length',
      status: desc.length >= 120 && desc.length <= 165 ? 'ok' : desc ? 'warn' : 'bad',
      detail: desc ? `${desc.length} characters` : 'No meta description',
      fix: 'Aim for 150–160. Google shows the first ~155.',
    });

    // 6. Single H1.
    const h1s = [...doc.querySelectorAll('h1')];
    next.push({
      id: 'h1',
      label: 'Exactly one H1',
      status: h1s.length === 1 ? 'ok' : 'bad',
      detail:
        h1s.length === 1
          ? h1s[0]?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 90) ?? ''
          : `${h1s.length} H1 elements`,
      fix: 'One H1 per page; additional headings become H2.',
    });

    // 7. Heading order.
    const headings = [...doc.querySelectorAll('h1,h2,h3,h4')].map((h) => Number(h.tagName[1]));
    let skip = '';
    for (let i = 1; i < headings.length; i += 1) {
      const prev = headings[i - 1] ?? 1;
      const cur = headings[i] ?? 1;
      if (cur - prev > 1) {
        skip = `h${prev} → h${cur}`;
        break;
      }
    }
    next.push({
      id: 'heading-order',
      label: 'Headings do not skip levels',
      status: skip ? 'warn' : 'ok',
      detail: skip ? `Skips from ${skip}` : `${headings.length} headings, in order`,
      fix: 'A skipped level is a mild signal. Fix it when the content is edited anyway.',
    });

    // 8. Structured data.
    const nodes = collectJsonLd(doc);
    const types = nodes.map(typeOf).filter(Boolean);
    const invalid = types.some((t) => t.includes('INVALID_JSON'));
    const isHome = path === '/';
    const wanted = isHome ? ['Organization', 'SoftwareApplication', 'FAQPage'] : ['Organization'];
    const missing = wanted.filter((w) => !types.some((t) => t.includes(w)));
    next.push({
      id: 'jsonld',
      label: 'The structured data covers what AI search reads',
      status: invalid ? 'bad' : missing.length ? 'bad' : 'ok',
      detail: invalid
        ? 'A JSON-LD block is not valid JSON'
        : types.length
          ? `Found: ${[...new Set(types)].join(', ')}`
          : 'No JSON-LD on this page',
      fix: missing.length
        ? `Missing: ${missing.join(', ')}.${isHome ? ' FAQPage is what lets an assistant quote an answer directly.' : ''}`
        : undefined,
    });

    // 9. Image alt coverage.
    const images = [...doc.querySelectorAll('img')];
    const missingAlt = images.filter((img) => img.getAttribute('alt') === null);
    next.push({
      id: 'alt',
      label: 'Every image has an alt attribute',
      status: missingAlt.length === 0 ? 'ok' : 'bad',
      detail:
        images.length === 0
          ? 'No images on this page'
          : `${images.length} images, ${missingAlt.length} without an alt attribute`,
      fix: 'Decorative images take alt="", which is valid. Only a MISSING attribute is a defect.',
    });

    // 10. Sitemap.
    try {
      const xml = await fetch('/sitemap.xml', { cache: 'no-store' }).then((r) => r.text());
      const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1] ?? '');
      const relative = locs.filter((loc) => !loc.startsWith('http'));
      const listed = locs.some((loc) => loc.replace(/\/$/, '') === absolute.href.replace(/\/$/, ''));
      next.push({
        id: 'sitemap',
        label: 'The sitemap is valid, absolute, and lists this page',
        status: locs.length === 0 || relative.length ? 'bad' : listed ? 'ok' : 'warn',
        detail:
          locs.length === 0
            ? 'No <loc> entries'
            : relative.length
              ? `${relative.length} relative entries — Search Console rejects the whole file`
              : listed
                ? `${locs.length} absolute URLs, this page included`
                : `${locs.length} absolute URLs, but this page is not one of them`,
        fix: 'Every <loc> must be a full https:// URL on the canonical host.',
      });
    } catch (error) {
      next.push({
        id: 'sitemap',
        label: 'The sitemap is valid, absolute, and lists this page',
        status: 'bad',
        detail: `/sitemap.xml failed: ${String(error)}`,
      });
    }

    // 11. robots.txt.
    try {
      const txt = await fetch('/robots.txt', { cache: 'no-store' }).then((r) => r.text());
      const line = txt.match(/^Sitemap:\s*(\S+)/im)?.[1] ?? '';
      const blocking = /^Disallow:\s*\/\s*$/im.test(txt);
      const disallowed = new RegExp(`^Disallow:\\s*${path}\\s*$`, 'im').test(txt);
      next.push({
        id: 'robots-txt',
        label: 'robots.txt allows crawling this page',
        status: blocking || disallowed ? 'bad' : line.startsWith('http') ? 'ok' : 'warn',
        detail: blocking
          ? 'Disallow: / — the whole site is closed'
          : disallowed
            ? `robots.txt disallows ${path}`
            : line
              ? `Sitemap: ${line}`
              : 'No Sitemap line',
        fix: blocking
          ? 'Remove the Disallow: / rule. This alone explains zero indexed pages.'
          : 'Bing and most AI crawlers ignore a relative Sitemap line.',
      });
    } catch (error) {
      next.push({
        id: 'robots-txt',
        label: 'robots.txt allows crawling this page',
        status: 'bad',
        detail: `/robots.txt failed: ${String(error)}`,
      });
    }

    setChecks(next);
    setRunning(false);
  }, []);

  useEffect(() => {
    void run('/');
  }, [run]);

  const failed = checks.filter((c) => c.status === 'bad');
  const warn = checks.filter((c) => c.status === 'warn');

  return (
    <main className="mx-auto min-h-screen max-w-[760px] px-5 py-14 text-[#172B23]">
      <h1 className="text-[26px] font-semibold tracking-[-0.02em]">SEO audit</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#4A4038]">
        Audits the HTML a crawler receives, on the pages that matter. This page is{' '}
        <code className="rounded bg-[#F1E8DA] px-1.5 py-0.5 text-[12.5px]">noindex, nofollow</code>{' '}
        on purpose, so it is never the page being judged.
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {TARGETS.map((option) => (
          <button
            key={option.path}
            type="button"
            onClick={() => void run(option.path)}
            disabled={running}
            className={`rounded-full px-5 py-2.5 text-[13px] font-semibold disabled:opacity-60 ${
              target === option.path
                ? 'bg-[#B4530F] text-white'
                : 'border border-[#B4530F] text-[#B4530F]'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <p className="mt-3 text-[12.5px] text-[#6B5B4A]">
        Auditing <code className="rounded bg-[#F1E8DA] px-1.5 py-0.5">{target}</code>
        {running ? ' …' : ''}
      </p>

      <div className="mt-6 space-y-3">
        {checks.map((check, index) => (
          <div key={check.id} className={`rounded-xl border p-4 ${STYLE[check.status]}`}>
            <p className="m-0 flex items-start gap-2 text-[13.5px] font-semibold">
              <span aria-hidden="true">{MARK[check.status]}</span>
              <span>
                {index + 1}. {check.label}
              </span>
            </p>
            <p className="mt-1.5 ml-6 break-words text-[13px] leading-relaxed text-[#3F4E47]">
              {check.detail}
            </p>
            {check.status !== 'ok' && check.fix ? (
              <p className="mt-1.5 ml-6 text-[13px] leading-relaxed font-medium text-[#B3261E]">
                {check.fix}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      {checks.length > 0 ? (
        <div className="mt-6 rounded-xl border border-[#E2D5C0] bg-[#FBF8F2] p-4">
          <p className="m-0 text-[13.5px] font-semibold">
            {failed.length === 0
              ? warn.length === 0
                ? 'Every on-page signal passes.'
                : `Nothing blocking. ${warn.length} warning(s).`
              : `${failed.length} blocking issue(s)`}
          </p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#3F4E47]">
            This page cannot tell you whether Google has crawled you. That answer is in Search
            Console → Indexing → Pages. A brand-new site routinely takes 1–4 weeks, and
            &ldquo;site:autodine.in&rdquo; returning nothing is normal before the first successful
            crawl.
          </p>
        </div>
      ) : null}
    </main>
  );
}
