import Link from 'next/link';
import { ANSWER_TARGETS, FAQ_ITEMS } from '@/lib/faq';
import { SITE_CONTACT } from '@/lib/site-contact';

/**
 * The FAQ block, rendered as plain HTML with no client JavaScript.
 *
 * Deliberately not an accordion. A collapsed answer is content a crawler may
 * still read but a person cannot, and Google's FAQ guidance is about what is
 * visible on the page. Open text also survives a failed hydration, which is the
 * state a crawler most often sees.
 *
 * The markup is what makes it citable: each question is its own <h3>, each
 * answer its own <p>, and every answer names the product and the domain so it
 * stands alone when an assistant lifts it out of the page.
 */
export function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="mx-auto max-w-[900px] px-5 py-16 sm:py-20">
      <p className="text-[12px] font-semibold tracking-[0.14em] text-[#8B7A65] uppercase">
        Frequently asked
      </p>
      <h2 id="faq-heading" className="display mt-3 text-[clamp(1.7rem,5vw,2.6rem)] leading-[1.08] text-[#172B23]">
        Questions about Autodine, answered plainly.
      </h2>
      <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-[#4A4038]">
        Short, direct answers about what {SITE_CONTACT.product} is, what it costs, and which
        restaurants it fits. Everything below describes what the product does today.
      </p>

      <dl className="mt-9 divide-y divide-[#E6DBCB] border-y border-[#E6DBCB]">
        {FAQ_ITEMS.map((item) => (
          <div key={item.id} className="py-6">
            <dt>
              <h3 className="text-[16.5px] font-semibold leading-snug tracking-[-0.01em] text-[#172B23]">
                {item.question}
              </h3>
            </dt>
            <dd className="mt-2 max-w-[68ch] text-[14.5px] leading-relaxed text-[#4A4038]">
              {item.answer}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-6 text-[14px] leading-relaxed text-[#4A4038]">
        Still deciding? See the{' '}
        <Link className="font-semibold text-[#C2410C] underline underline-offset-2" href="/pricing">
          plans and prices
        </Link>{' '}
        or write to{' '}
        <a className="font-semibold text-[#C2410C] underline underline-offset-2" href={`mailto:${SITE_CONTACT.email}`}>
          {SITE_CONTACT.email}
        </a>
        .
      </p>
    </section>
  );
}

/**
 * The three phrases people type into an assistant when they do not yet know
 * the product's name -- "best way to take orders at a table", "how to automate
 * table ordering".
 *
 * These are noun phrases, not questions, so they are NOT published as FAQPage
 * schema; they are a visible section whose headings match the query. That is
 * what both a crawler and a language model read when judging whether this page
 * answers the question.
 */
export function AnswerTargetsSection() {
  return (
    <section
      id="answers"
      aria-labelledby="answers-heading"
      className="mx-auto max-w-[900px] px-5 py-14 sm:py-16"
    >
      <h2 id="answers-heading" className="display text-[clamp(1.5rem,4.4vw,2.2rem)] leading-[1.1] text-[#172B23]">
        Taking orders without a pad and a pen.
      </h2>
      <div className="mt-7 grid gap-7 sm:grid-cols-3">
        {ANSWER_TARGETS.map((target) => (
          <div key={target.id}>
            <h3 className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[#172B23]">
              {target.heading}
            </h3>
            <p className="mt-2 text-[14px] leading-relaxed text-[#4A4038]">{target.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
