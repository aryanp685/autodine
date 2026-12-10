import { TRIAL_DAYS } from './trial';

/**
 * Plans, and what is actually in the product.
 *
 * One source of truth. The pricing page, the plan cards on the home page and
 * the comparison table are all rendered from this file, so a claim cannot
 * exist in two places in two different shapes.
 *
 * ── WHAT THIS FILE IS CAREFUL ABOUT ────────────────────────────────────────
 *
 * No subscription checkout or payment provider is configured, so a customer
 * cannot buy a plan or be charged. The account-level subscription, trial and
 * outlet entitlements are nevertheless stored and enforced by the database;
 * this catalog is presentation data, never authorization. It separates:
 *
 *   live      built and available to an account whose server-side access allows it
 *   planned   not built or not yet available as a plan-specific entitlement
 *
 * Prices and plan details are approved, but they remain unavailable for
 * purchase until the provider boundary is explicitly configured and approved.
 */

export type PlanId = 'starter' | 'professional' | 'business';

/**
 * What a plan may use, in code.
 *
 * This is the same matrix as public.plan_features() in migration
 * 20261126200000, and lib/plans.test.ts parses that file and fails if the two
 * disagree. It exists client-side for one reason: a screen must be able to say
 * "menu import is on Professional" before it renders the control. The SERVER
 * still decides, because a hidden button is not a permission.
 *
 * `trial` carries the Professional feature set for TRIAL_DAYS, but not its
 * outlet allowance: trial accounts may have four outlets; paid Professional
 * accounts may have two. Business-only extras stay off the trial.
 */
export type FeatureId =
  | 'menus'
  | 'qr'
  | 'ordering'
  | 'kitchen'
  | 'cashier'
  | 'reports'
  | 'roles'
  | 'import'
  | 'outlets'
  | 'support';

export const ALL_FEATURES: FeatureId[] = [
  'menus',
  'qr',
  'ordering',
  'kitchen',
  'cashier',
  'reports',
  'roles',
  'import',
  'outlets',
  'support',
];

/** Deny by default: an unknown plan is not in this record at all. */
export const ENTITLEMENTS: Record<PlanId | 'trial', FeatureId[]> = {
  // The trial has the Professional feature set for TRIAL_DAYS, but its
  // account outlet limit is four rather than Professional's two. When the
  // trial ends, buying Starter must be a real step down and buying Business a
  // real step up — a trial that carries Business would let an owner run the
  // whole evaluation on features they are not buying.
  trial: ['menus', 'qr', 'ordering', 'kitchen', 'cashier', 'reports', 'roles', 'import', 'outlets'],
  starter: ['menus', 'qr', 'ordering', 'kitchen', 'cashier', 'reports'],
  professional: ['menus', 'qr', 'ordering', 'kitchen', 'cashier', 'reports', 'roles', 'import', 'outlets'],
  business: ALL_FEATURES,
};

/** Does this plan include this feature? Unknown plan or feature -> false. */
export function planHasFeature(plan: string, feature: string): boolean {
  const list = (ENTITLEMENTS as Record<string, FeatureId[] | undefined>)[plan];
  return Array.isArray(list) && list.includes(feature as FeatureId);
}

export type Plan = {
  id: PlanId;
  name: string;
  /** Monthly, in rupees. Planning figures: nothing is charged. */
  price: number;
  /** One line, in the voice of the restaurant, not the vendor. */
  fit: string;
  /**
   * How many outlets one account may own on this plan. Every plan is
   * bounded (1 / 2 / 4); `null` is kept in the type because the label
   * helper still understands it. Mirrors public.account_outlet_limit()
   * in migration 20261209000000; lib/plans.test.ts parses that file so
   * the two cannot drift.
   */
  outlets: number | null;
  /** The plan we would recommend, and why it is marked. */
  recommended?: boolean;
};

export const PLANS: Plan[] = [
  {
    id: 'starter',
    name: 'Starter',
    price: 999,
    fit: 'One room, one menu, one counter.',
    outlets: 1,
  },
  {
    id: 'professional',
    name: 'Professional',
    price: 1999,
    fit: 'A full floor, a kitchen board and a manager.',
    outlets: 2,
    recommended: true,
  },
  {
    id: 'business',
    name: 'Business',
    price: 3699,
    fit: 'Several rooms, several screens, a team.',
    outlets: 4,
  },
];

/**
 * Outlets per plan, keyed the way the database keys them.
 *
 * Every plan is bounded now: Business carries 4, not "unlimited". `trial`
 * carries the Professional feature set but has a separate four-outlet limit;
 * an unrecognised plan falls back to the smallest number rather than a big one.
 */
export const PLAN_OUTLET_LIMITS: Record<PlanId | 'trial', number | null> = {
  trial: 4,
  starter: 1,
  professional: 2,
  business: 4,
};

/**
 * How many outlets this plan allows. `null` is unlimited.
 *
 * Unknown plan -> the smallest allowance, because an unrecognised tier must
 * never be read as "unlimited". Note the `in` check: Business's allowance is
 * `null`, and `??` would replace that null with the fallback.
 */
export function planOutletLimit(plan: string): number | null {
  const table = PLAN_OUTLET_LIMITS as Record<string, number | null | undefined>;
  return plan in table ? (table[plan] ?? null) : PLAN_OUTLET_LIMITS.starter;
}

/** "1 outlet" / "2 outlets" / "4 outlets". Never says "null". */
export function outletLimitLabel(limit: number | null): string {
  if (limit === null) return 'Unlimited outlets';
  return `${limit} ${limit === 1 ? 'outlet' : 'outlets'}`;
}

export type Capability = {
  id: string;
  label: string;
  detail: string;
  /**
   * Which plans it belongs to when billing opens.
   * 'all' means every plan, including the smallest.
   */
  tiers: PlanId[] | 'all';
  state: 'live' | 'planned';
};

/**
 * The product as it exists today.
 *
 * Everything here is built and included in the trial. The server still
 * enforces account access: a trial has a recorded end date, and a plan or
 * expired state can restrict writes. A plan card is not an authorization check.
 */
export const LIVE: Capability[] = [
  {
    id: 'menus',
    label: 'Menus and dish editing',
    detail:
      'Sections, dishes, prices, portions and add-ons, edited and published from the dashboard.',
    tiers: 'all',
    state: 'live',
  },
  {
    id: 'qr',
    label: 'Table cards and sessions',
    detail:
      'A card per table, a session that expires, and a menu that opens only where the card is.',
    tiers: 'all',
    state: 'live',
  },
  {
    id: 'ordering',
    label: 'Guest ordering',
    detail: 'Scan, six-digit code, cart, order. No app, no account, nothing to install.',
    tiers: 'all',
    state: 'live',
  },
  {
    id: 'kitchen',
    label: 'Kitchen board',
    detail: 'Tickets ordered by what needs cooking next, with the ticket read aloud.',
    tiers: 'all',
    state: 'live',
  },
  {
    id: 'cashier',
    label: 'Counter and receipts',
    detail: 'Billed and collected kept as two numbers, with the receipt printed from the browser.',
    tiers: 'all',
    state: 'live',
  },
  {
    id: 'reports',
    label: 'Reports',
    detail: 'Sales by day, item performance, and a CSV of exactly what is on screen.',
    tiers: 'all',
    state: 'live',
  },
];

/**
 * Tier-specific capabilities and their actual availability.
 *
 * Outlets, manager roles and menu import are implemented and gated by the
 * account plan. Higher usage limits and guided onboarding remain planned.
 * Kept short on purpose: real differences are more useful than a matrix of
 * rows where half are the same tick in every column.
 */
export const DIFFERENCES: Capability[] = [
  {
    id: 'outlets',
    label: 'Several outlets',
    detail:
      'Professional and Business run more than one outlet under one owner account — separate menus, separate tables, one report.',
    tiers: ['professional', 'business'],
    state: 'live',
  },
  {
    id: 'roles',
    label: 'Manager roles',
    detail:
      'Professional and Business add managers who can run the floor and edit settings without owning the account.',
    tiers: ['professional', 'business'],
    state: 'live',
  },
  {
    id: 'import',
    label: 'Menu import',
    detail:
      'Photograph or paste an existing menu and it is drafted for review instead of typed in.',
    tiers: ['professional', 'business'],
    state: 'live',
  },
  {
    id: 'limits',
    label: 'Higher limits',
    detail:
      'Tables, staff seats and stored history grow with the plan. The numbers are not final, so they are not printed.',
    tiers: ['professional', 'business'],
    state: 'planned',
  },
  {
    id: 'support',
    label: 'Onboarding',
    detail: 'Business includes a guided setup: menus imported, tables printed, staff invited.',
    tiers: ['business'],
    state: 'planned',
  },
];

/**
 * A count, as a word.
 *
 * Headlines on the marketing pages say "Six things work. Three do not." and
 * "Five differences, not fifty." Those numbers are claims about lists that
 * live in this file, so they are derived from the lists rather than typed.
 * A hand-typed count is a claim that expires the first time somebody adds an
 * item, and expires silently.
 */
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

export function numberWord(n: number): string {
  return COUNT_WORDS[n] ?? String(n);
}

/** The same word, capitalised, for the start of a sentence. */
export function NumberWord(n: number): string {
  const word = numberWord(n);
  return word[0].toUpperCase() + word.slice(1);
}

/** Everything the pricing page needs, in the order it should be read. */
export const CAPABILITIES: Capability[] = [...LIVE, ...DIFFERENCES];

/** Capabilities that are in every plan — today, all of them. */
export function capabilitiesFor(planId: PlanId): Capability[] {
  return CAPABILITIES.filter((c) => c.tiers === 'all' || c.tiers.includes(planId));
}

/** How many currently live capabilities a plan includes, including tier-specific features. */
export function liveCountFor(planId: PlanId): number {
  return capabilitiesFor(planId).filter((capability) => capability.state === 'live').length;
}

/**
 * What this deployment does NOT do.
 *
 * Kept beside the live list because the home page shows both together: a
 * product that only advertises what works is a brochure, and the three things
 * below are the ones a buyer would otherwise assume are included.
 */
export const NOT_CONNECTED = [
  {
    id: 'payments',
    label: 'Card payments',
    detail:
      'No customer gateway or restaurant UPI-QR flow is available. Guests pay at the counter; staff record cash, card or UPI only after checking that it arrived.',
  },
  {
    id: 'billing',
    label: 'Buying a plan',
    detail:
      `A new account gets the Professional feature set for ${TRIAL_DAYS} days, with up to four outlets. Paid plans and published prices are for reference only; online checkout is not available and no payment is taken.`,
  },
  {
    id: 'messages',
    label: 'Messages and reminders',
    detail: 'Nothing is sent by SMS or WhatsApp — not receipts, not trial reminders.',
  },
];

/**
 * The state of billing, in one place, because it is said in four.
 *
 * No subscription checkout or payment provider is configured. Account
 * subscription writes and access decisions are database-backed, but provider-
 * dependent purchase and charge operations fail closed. This is separate from
 * staff recording a payment already collected at the counter. Every screen
 * that describes buying a plan reads this state.
 */
export const BILLING = {
  connected: false,
  /**
   * Twenty-one days, and it is not copy: public.account_can_write() and the
   * new-account path in migration 20261110001000 both use
   * `interval '21 days'`, and lib/plans.test.ts reads that file so the two
   * numbers cannot drift. lib/trial.ts holds the app-side constant.
   *
   * The interval is how a NEW trial is measured. A trial that was already
   * running when the length changed keeps its own activation date and runs 21
   * days from it, and one that had already expired stays expired -- both are
   * materialised per account in `accounts.trial_ends_at`, not recomputed here.
   */
  trialDays: TRIAL_DAYS,
  /** Shown wherever a price appears. */
  note: 'Published prices are for reference. Paid checkout is not available, and nothing is charged.',
} as const;
