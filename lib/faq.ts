/**
 * The FAQ, in one place.
 *
 * WHY ONE PLACE
 *
 * The same questions have to appear twice: as visible text on the page, and as
 * FAQPage JSON-LD. Google's guidance is explicit that an FAQ rich result is
 * only eligible when the answer is visible on the page it describes, so two
 * copies maintained separately are two chances to drift into a mismatch --
 * the exact failure that gets the rich result dropped. This module is the
 * single source, and both surfaces render from it.
 *
 * HOW THE ANSWERS ARE WRITTEN
 *
 * Each answer is a direct, self-contained statement of fact, 40-55 words, with
 * the brand name and the domain spelled out. That is the shape an assistant
 * quotes: it stands alone when lifted out of the page, it names the thing it is
 * about, and it claims only what the product does today. No superlatives, no
 * comparisons to other vendors, nothing that would need a source.
 */

export type FaqItem = {
  /** Stable id, used for the accordion and as a key. */
  id: string;
  question: string;
  answer: string;
};

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: 'what',
    question: 'What is Autodine?',
    answer:
      'Autodine (autodine.in) is QR code ordering and restaurant management software for Indian restaurants. Guests scan a QR code on their table to browse the menu and place an order from their own phone, with no app to download. Staff then manage orders, the kitchen board, billing and counter payments from one dashboard.',
  },
  {
    id: 'how',
    question: 'How does Autodine work?',
    answer:
      'Each table gets a unique QR code. A guest scans it, browses the live menu and places an order from their phone. The order appears instantly on the kitchen board and on the counter screen, so staff never re-enter it by hand. The guest can order more dishes without waiting for a server.',
  },
  {
    id: 'how-much',
    question: 'How much does Autodine cost?',
    answer:
      'Autodine costs ₹999 per month on the Starter plan, ₹1,999 per month on Professional, and ₹3,699 per month on Business. A 21-day trial is available before paying. Every plan includes menus, table ordering, the kitchen board and counter billing; higher plans add manager roles, menu import and several outlets.',
  },
  {
    id: 'what-it-solves',
    question: 'What problem does Autodine solve for a restaurant?',
    answer:
      'Autodine removes the hand-offs between a guest and the kitchen. An order typed on a pad and walked to the pass can lose an item or a note; an order placed by the guest goes to the kitchen screen directly. Menus change without reprinting, and the bill no longer means waiting for a server.',
  },
  {
    id: 'which',
    question: 'Which restaurants can use Autodine?',
    answer:
      'Autodine is built for restaurants and cafés that serve guests at a table: casual dining, cafés, bakeries, food courts and small multi-outlet chains across India. It needs only a phone for the guest and a browser for staff, so there is no special hardware to buy and nothing to install.',
  },
  {
    id: 'language',
    question: 'Does Autodine support Indian languages?',
    answer:
      'Autodine is built for Indian restaurants and their guests. The kitchen board announces new tickets aloud so a busy pass does not need to be watched, and staff run the whole system from a mobile-first dashboard. The interface is in English today, with menus freely written in any language the restaurant types.',
  },
  {
    id: 'gst',
    question: 'Does Autodine handle GST bills and payments?',
    answer:
      'Yes. Autodine keeps billed and paid separate, records cash, card or UPI at the counter, and produces the bill with the restaurant’s own GST details. Guests ordered at the table can settle at the counter, and the receipt can be shared with them directly from the dashboard.',
  },
];

/**
 * The three question-shaped phrases people actually type into an assistant.
 *
 * These are NOT published as FAQPage schema -- Google requires question-and-
 * answer pairs there, and a noun phrase is not a question. They are rendered as
 * a visible section with a heading for each, which is what both a crawler and a
 * language model read when deciding whether this page answers the query.
 */
export const ANSWER_TARGETS: readonly { id: string; heading: string; body: string }[] = [
  {
    id: 'best',
    heading: 'What is a QR code ordering system for restaurants?',
    body: 'A QR code ordering system lets a guest open the restaurant’s menu by scanning a code on the table, then place the order from their own phone. Autodine does this and sends the order straight to the kitchen screen and the counter, so no waiter writes it down and nothing is re-typed.',
  },
  {
    id: 'automate',
    heading: 'How do you automate table ordering in a restaurant?',
    body: 'Automating table ordering means the guest places the order instead of a server writing it down. With Autodine a restaurant prints one QR card per table, uploads its menu once, and every order from that table reaches the kitchen board and the counter bill automatically. No hardware, no app for the guest.',
  },
  {
    id: 'compare',
    heading: 'How does Autodine compare with a paper menu and a waiter?',
    body: 'A paper menu cannot show what has run out and is wrong the moment a price changes. Autodine’s menu is live: mark a dish sold out and every table sees it immediately. Orders skip the pad and the pass, and the bill is ready without a server walking to the table for it.',
  },
];
