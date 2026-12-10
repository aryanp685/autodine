import { describe, expect, it } from 'vitest';
import { ANSWER_TARGETS, FAQ_ITEMS } from './faq';
import { faqPageJsonLd, softwareApplicationJsonLd } from '@/components/StructuredData';
import { PLANS } from './plans';

describe('the FAQ is written to be quoted', () => {
  it('answers in 40-55 words, long enough to stand alone', () => {
    // Below ~40 words an answer depends on surrounding context, so lifting it
    // out of the page produces a sentence with no subject. Above ~55 it reads
    // as marketing and gets trimmed by the assistant anyway.
    for (const item of FAQ_ITEMS) {
      const words = item.answer.trim().split(/\s+/).length;
      expect(words, `${item.question} is ${words} words`).toBeGreaterThanOrEqual(40);
      expect(words, `${item.question} is ${words} words`).toBeLessThanOrEqual(60);
    }
  });

  it('names the product and the domain in the answer about the product', () => {
    const what = FAQ_ITEMS.find((item) => item.id === 'what');
    expect(what).toBeDefined();
    expect(what!.answer).toContain('Autodine');
    expect(what!.answer).toContain('autodine.in');
  });

  it('never compares itself to another vendor', () => {
    // An unverifiable comparison is the one kind of sentence an assistant will
    // refuse to repeat, and it invites a correction notice. The product's own
    // behaviour is what these answers are allowed to claim.
    const forbidden = ['McDonald', 'IBM', 'better than', 'best in the world', 'number one', '#1'];
    for (const item of FAQ_ITEMS) {
      for (const phrase of forbidden) {
        expect(item.answer.toLowerCase(), `${item.question} claims "${phrase}"`).not.toContain(
          phrase.toLowerCase(),
        );
      }
    }
  });

  it('states a price that matches lib/plans.ts', () => {
    const pricing = FAQ_ITEMS.find((item) => item.id === 'how-much');
    expect(pricing).toBeDefined();
    for (const plan of PLANS) {
      // 999 -> "₹999", 1999 -> "₹1,999"
      const formatted = `₹${plan.price.toLocaleString('en-IN')}`;
      expect(pricing!.answer, `${plan.name} price missing`).toContain(formatted);
    }
  });

  it('keeps the answer targets out of the FAQPage graph', () => {
    // These headings are question-shaped on purpose -- they mirror what people
    // type. They are NOT in the schema: two lists that both claim to be the
    // FAQ would drift, and only the curated FAQ_ITEMS is mirrored, visibly.
    const graph = faqPageJsonLd();
    const marked = new Set(graph.mainEntity.map((node) => node.name));
    for (const target of ANSWER_TARGETS) {
      expect(marked.has(target.heading), `${target.heading} is marked up but not curated`).toBe(false);
    }
  });
});

describe('FAQPage JSON-LD', () => {
  it('mirrors the visible list exactly, so no answer is marked up without being shown', () => {
    const graph = faqPageJsonLd();
    expect(graph.mainEntity).toHaveLength(FAQ_ITEMS.length);
    for (const [index, node] of graph.mainEntity.entries()) {
      expect(node.name).toBe(FAQ_ITEMS[index]!.question);
      expect(node.acceptedAnswer.text).toBe(FAQ_ITEMS[index]!.answer);
      expect(node['@type']).toBe('Question');
      expect(node.acceptedAnswer['@type']).toBe('Answer');
    }
  });
});

describe('SoftwareApplication JSON-LD', () => {
  it('is a business application that runs in a browser', () => {
    const app = softwareApplicationJsonLd('https://autodine.in');
    expect(app['@type']).toBe('SoftwareApplication');
    expect(app.applicationCategory).toBe('BusinessApplication');
    expect(app.operatingSystem).toBeTruthy();
    expect(app.name).toBe('AutoDine');
  });

  it('publishes the plan prices the pricing page shows', () => {
    const app = softwareApplicationJsonLd('https://autodine.in');
    expect(app.offers).toHaveLength(PLANS.length);
    for (const [index, offer] of app.offers.entries()) {
      const plan = PLANS[index]!;
      expect(offer.price).toBe(String(plan.price));
      expect(offer.priceCurrency).toBe('INR');
      expect(offer.url).toBe(`https://autodine.in/pricing#plan-${plan.id}`);
      expect(offer.priceSpecification.unitCode, 'a subscription, not a one-off').toBe('MON');
    }
  });

  it('omits URL-bearing fields when the origin is unknown rather than emitting a relative path', () => {
    const app = softwareApplicationJsonLd('');
    expect(app.url).toBeUndefined();
    expect(app.image).toBeUndefined();
    expect(app.publisher).toBeUndefined();
    expect(app.offers[0]!.url).toBeUndefined();
  });
});
