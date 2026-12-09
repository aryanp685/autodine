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

function collectJsonLd(): JsonLdNode[] {
  const nodes: JsonLdNode[] = [];
  for (const el of document.querySelectorAll('script[type="application/ld+json"]')) {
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
      // A malformed block is itself a finding; report it as an empty node.
      nodes.push({ '@type': 'INVALID_JSON' });
    }
  }
  return nodes;
}

function typeOf(node: JsonLdNode): string {
  const t = node['@type'];
  return Array.isArray(t) ? t.join(',') : String(t ?? '');
}

export function AuditClient() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [running, setRunning] = useState(false);

  const run = useCallback(async () => {
    setRunning(true);
    const next: Check[] = [];

    // 1. Canonical host. A site that answers on both autodine.in and
    //    www.autodine.in splits its own signals until Google picks a winner.
    const host = window.location.hostname;
    const isApex = host === 'autodine.in';
    next.push({
      id: 'host',
      label: 'This page is served from the canonical host',
      status: isApex || host === 'localhost' || host.endsWith('.vercel.app') ? 'ok' : 'bad',
      detail:
        isApex || host === 'localhost' || host.endsWith('.vercel.app')
          ? host
          : `${host} — the canonical host is autodine.in`,
      fix: 'Redirect www to the apex at the edge (Vercel: Settings → Domains → set autodine.in as primary and let www redirect).',
    });

    // 2. index/follow on THIS page.
    const robotsMeta = document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '';
    const noindex = /noindex/i.test(robotsMeta);
    next.push({
      id: 'robots-meta',
      label: 'This page permits indexing',
      status: noindex ? 'bad' : 'ok',
      detail: robotsMeta ? `meta robots: ${robotsMeta}` : 'no meta robots tag — indexable by default',
      fix: 'A meta robots tag with noindex removes this page from Google entirely, whatever the sitemap says.',
    });

    // 3. The canonical link.
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '';
    next.push({
      id: 'canonical',
      label: 'The canonical URL is absolute',
      status: canonical.startsWith('http') ? 'ok' : 'bad',
      detail: canonical || 'No canonical link tag',
      fix: 'metadataBase must resolve to https://autodine.in for relative canonicals to become absolute.',
    });

    // 4. The title.
    const title = document.title;
    next.push({
      id: 'title',
      label: 'The title is a usable length',
      status: title.length >= 30 && title.length <= 65 ? 'ok' : 'warn',
      detail: `${title.length} characters — ${title}`,
      fix: 'Google truncates around 60 characters. Aim for 50–60 with the brand at the end.',
    });

    // 5. The description.
    const desc = document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
    next.push({
      id: 'description',
      label: 'The meta description is a usable length',
      status: desc.length >= 120 && desc.length <= 165 ? 'ok' : desc ? 'warn' : 'bad',
      detail: desc ? `${desc.length} characters` : 'No meta description',
      fix: 'Aim for 150–160 characters. Google shows the first ~155.',
    });

    // 6. Exactly one H1.
    const h1s = [...document.querySelectorAll('h1')];
    next.push({
      id: 'h1',
      label: 'Exactly one H1 on the page',
      status: h1s.length === 1 ? 'ok' : 'bad',
      detail: h1s.length === 1 ? h1s[0]?.textContent?.trim().slice(0, 90) ?? '' : `${h1s.length} H1 elements`,
      fix: 'One H1 per page. Additional headings become H2.',
    });

    // 7. Heading order: no skipped levels.
    const headings = [...document.querySelectorAll('h1,h2,h3,h4')].map((h) => Number(h.tagName[1]));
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
      fix: 'A skipped level is a mild signal, not a blocker. Fix it when the content is edited anyway.',
    });

    // 8. Structured data.
    const nodes = collectJsonLd();
    const types = nodes.map(typeOf).filter(Boolean);
    const invalid = types.some((t) => t.includes('INVALID_JSON'));
    const wanted = ['Organization', 'SoftwareApplication', 'FAQPage'];
    const missing = wanted.filter((w) => !types.some((t) => t.includes(w)));
    next.push({
      id: 'jsonld',
      label: 'The structured data covers what AI search reads',
      status: invalid ? 'bad' : missing.length ? 'warn' : 'ok',
      detail: invalid
        ? 'A JSON-LD block is not valid JSON'
        : types.length
          ? `Found: ${[...new Set(types)].join(', ')}`
          : 'No JSON-LD on this page',
      fix: missing.length
        ? `Missing: ${missing.join(', ')}. FAQPage is what lets an assistant quote the answer directly.`
        : undefined,
    });

    // 9. Image alt coverage.
    const images = [...document.querySelectorAll('img')];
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

    // 10. The sitemap is valid XML with absolute URLs.
    try {
      const xml = await fetch('/sitemap.xml', { cache: 'no-store' }).then((r) => r.text());
      const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1] ?? '');
      const relative = locs.filter((loc) => !loc.startsWith('http'));
      next.push({
        id: 'sitemap',
        label: 'The sitemap is valid and absolute',
        status: locs.length === 0 ? 'bad' : relative.length ? 'bad' : 'ok',
        detail:
          locs.length === 0
            ? 'No <loc> entries found'
            : relative.length
              ? `${relative.length} relative entries — Search Console rejects the whole file`
              : `${locs.length} absolute URLs`,
        fix: 'Every <loc> must be a full https:// URL on the canonical host.',
      });
    } catch (error) {
      next.push({
        id: 'sitemap',
        label: 'The sitemap is valid and absolute',
        status: 'bad',
        detail: `/sitemap.xml failed: ${String(error)}`,
      });
    }

    // 11. robots.txt points at the sitemap, absolutely.
    try {
      const txt = await fetch('/robots.txt', { cache: 'no-store' }).then((r) => r.text());
      const line = txt.match(/^Sitemap:\s*(\S+)/im)?.[1] ?? '';
      const blocking = /^Disallow:\s*\/\s*$/im.test(txt);
      next.push({
        id: 'robots-txt',
        label: 'robots.txt allows crawling and points at the sitemap',
        status: blocking ? 'bad' : line.startsWith('http') ? 'ok' : 'warn',
        detail: blocking
          ? 'Disallow: / — the whole site is closed to crawlers'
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
        label: 'robots.txt allows crawling and points at the sitemap',
        status: 'bad',
        detail: `/robots.txt failed: ${String(error)}`,
      });
    }

    setChecks(next);
    setRunning(false);
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  const failed = checks.filter((c) => c.status === 'bad');

  return (
    <main className="mx-auto min-h-screen max-w-[760px] px-5 py-14 text-[#172B23]">
      <h1 className="text-[26px] font-semibold tracking-[-0.02em]">SEO audit</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#4A4038]">
        Everything about discoverability that can be checked from the deployed page itself. What
        this page cannot see — whether Google has indexed it — lives in Search Console, not here.
      </p>

      <button
        type="button"
        onClick={() => void run()}
        disabled={running}
        className="mt-5 rounded-full bg-[#B4530F] px-5 py-2.5 text-[13px] font-semibold text-white disabled:opacity-60"
      >
        {running ? 'Checking…' : 'Run audit'}
      </button>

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
            {failed.length === 0 ? 'Every on-page signal passes.' : `${failed.length} blocking issue(s)`}
          </p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#3F4E47]">
            This page cannot tell you whether Google has crawled you. That answer is in Search
            Console → Indexing → Pages. A brand-new site routinely takes 1–4 weeks, and
            &ldquo;site:autodine.in&rdquo; returning nothing is normal before the first successful crawl.
          </p>
        </div>
      ) : null}
    </main>
  );
}
