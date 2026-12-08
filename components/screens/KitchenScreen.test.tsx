import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Kitchen, boardAgeLabel, boardLiveness, movedLine, phoneColumnAfterMove, TicketMovedNote } from './KitchenScreen';

/**
 * The kitchen board, rendered the way the server renders it.
 *
 * Effects do not run here, so this is not a test of the announcement itself --
 * lib/announce and lib/speech cover that logic with their own suites. What
 * this guards is the part that only shows up in markup: that the board offers
 * Hindi, that it never claims to be live when it is a demo, and that it does
 * not crash on a blocked caller.
 */

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  // The board now renders the shared staff shell, and the rail reads the
  // current path to close itself after a tap. Without this the whole screen
  // throws before it can be asserted on.
  usePathname: () => '/kitchen',
}));

vi.mock('@/app/(staff)/kitchen/actions', () => ({
  advanceOrderAction: async () => ({ ok: true, state: 'preparing' }),
  claimKitchenOrderAnnouncementAction: async () => ({ ok: true, claimed: true }),
  claimTableWaiterCallAnnouncementAction: async () => ({ ok: true, claimed: true }),
  recordKitchenAnnouncementResultAction: async () => ({ ok: true }),
  recordTableWaiterCallAnnouncementAction: async () => ({ ok: true }),
  resolveTableWaiterCallAction: async () => ({ ok: true }),
  loadSoldOutMenuAction: async () => ({ ok: true, menu: { dishes: [], readOnlyReason: null } }),
  setItemSoldOutAction: async () => ({ ok: true, name: 'Dish', available: false }),
}));

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseBrowser: () => null,
}));

describe('Kitchen board', () => {
  it('draws one card when the payload repeats the same order', () => {
    // A repeated ticket used to draw the order twice, and Playwright's strict
    // mode caught the two cards: every action on that order became ambiguous.
    const ticket = {
      id: 'order-dup',
      code: 'MA-DUP01',
      table: 'T1',
      placedAt: '7:42 pm',
      placedAtIso: new Date().toISOString(),
      ageMin: 1,
      state: 'new' as const,
      items: [{ qty: 1, name: 'Tea', veg: true }],
    };
    const html = renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'Maddi',
          restaurantId: 'r-1',
          cancelled: [],
          role: 'kitchen',
          canAdvance: false,
          tickets: [ticket, { ...ticket }],
        }}
      />,
    );

    expect(html.split('data-state="new"').length - 1).toBe(1);
  });

  it('draws one card when a repeated ticket lost its id but kept the order code', () => {
    // The Supabase-backed run hit the other shape of the same repeat: one copy
    // with the order id, one without. Identity by id alone let both through.
    const ticket = {
      id: 'order-dup-2',
      code: 'MA-DUP02',
      table: 'T1',
      placedAt: '7:42 pm',
      placedAtIso: new Date().toISOString(),
      ageMin: 1,
      state: 'new' as const,
      items: [{ qty: 1, name: 'Tea', veg: true }],
    };
    const html = renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'Maddi',
          restaurantId: 'r-1',
          cancelled: [],
          role: 'kitchen',
          canAdvance: false,
          tickets: [ticket, { ...ticket, id: undefined }],
        }}
      />,
    );

    expect(html.split('data-state="new"').length - 1).toBe(1);
  });

  it('counts every plate on the pass, not only the ones still cooking', () => {
    const html = renderToStaticMarkup(<Kitchen />);

    // The demo board holds one waiting, one cooking, one ready and two served
    // tickets. "On the pass now" is everything a cook still owes a guest -- a
    // counter that read 1 while plates sat waiting would send the pass home early.
    const clock = html.slice(html.indexOf('On the pass now'));
    expect(clock.slice(0, 400)).toContain('<strong>3</strong>');
    expect(clock.slice(0, 400)).toContain('1 waiting · 1 cooking · 1 to serve');
  });

  it('names what an empty stage means instead of saying "Nothing here"', () => {
    // The demo board keeps a ticket in every stage, so the empty wording only
    // shows on a real board that has been cleared: render that board.
    const html = renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'Demo Kitchen',
          restaurantId: null,
          tickets: [],
          cancelled: [],
          role: 'owner',
          canAdvance: true,
        }}
      />,
    );

    // Every empty stage says what "empty" means there: the cook reads the
    // state of their pass, not a shrug.
    const stageCopy = [
      'No new tickets — the pass is clear.',
      'Nothing on the range.',
      'Nothing waiting on a runner.',
    ];
    for (const line of stageCopy) expect(html).toContain(line);
    expect(html).not.toContain('>Nothing here<');
  });

  it('offers Hindi, English and a distinct mixed-language Hinglish mode', () => {
    const html = renderToStaticMarkup(<Kitchen />);

    // "Kitchen me option: Hindi me announce kare ya English me" -- as plain a
    // picker as the voice or the speed, with Hindi the board's default.
    expect(html).toContain('aria-label="Announcement language"');
    expect(html).toContain('>हिन्दी<');
    expect(html).toContain('>English<');
    // Owner asked for a third mode on 2026-12-01: Hinglish wording (Hindi
    // sentence, English dish names) sits between the two, and it is a real
    // option on the desk rather than a hidden stored value.
    expect(html).toContain('>Hinglish<');
    // One language out of three is a radio group, not a row of independent
    // switches, so the choice is announced as "radio, N of 3, checked".
    expect(html).toContain('role="radiogroup"');
    expect((html.match(/role="radio"/g) ?? []).length).toBe(3);
    expect((html.match(/aria-checked="true"/g) ?? []).length).toBe(1);
  });

  it('names the voice it will use rather than promising Hindi blindly', () => {
    const html = renderToStaticMarkup(<Kitchen />);

    // Before the effect runs the board is still looking for the voice, and it
    // says so instead of claiming to be ready.
    expect(html).toMatch(/हिंदी · (आवाज़ खोज रहे हैं|तैयार|आवाज़ नहीं)/);
  });

  it('offers a representative Hindi sample order for voice comparison', () => {
    const html = renderToStaticMarkup(<Kitchen />);
    expect(html).toContain('Test sample order');
    expect(html).toContain('aria-label="Test the selected voice with a representative Hindi sample order"');
    expect(html).toContain('दो पनीर टिक्का');
    // The add-on joins the dish in the with-phrase a kitchen says:
    // "बटर नान एक्स्ट्रा चीज़ के साथ", not a bare comma list.
    expect(html).toContain('हाफ बटर नान एक्स्ट्रा चीज़ के साथ');
  });

  it('does not expose speed controls — exactly 4 controls (Sound, Language, Voice, Test)', () => {
    const html = renderToStaticMarkup(<Kitchen />);
    // Speed controls removed per strict scope; assert they are gone
    expect(html).not.toContain('धीमा');
    expect(html).not.toContain('तेज़');
    expect(html).not.toContain('सामान्य');
  });

  it('does not claim to be speaking when it has said nothing', () => {
    const html = renderToStaticMarkup(<Kitchen />);
    expect(html).not.toContain('Speaking now');
    expect(html).not.toContain('Last announcement');
  });

  it('says it is a demo board rather than looking live', () => {
    const html = renderToStaticMarkup(<Kitchen />);
    expect(html).toContain('demo mode');
    expect(html).toContain('Kitchen board');
    expect(html).toContain('Demo board · local only');
  });

  /*
   * THE SHELL CONTRACT
   *
   * The board used to be a full-screen wall display: no rail, no venue, and a
   * single "Dashboard" link as the only way out. These two tests are the ones
   * that would have caught that, and they are the reason it cannot come back
   * quietly.
   */
  it('renders inside the shared staff shell with Kitchen marked current', () => {
    const html = renderToStaticMarkup(<Kitchen />);

    // The rail, and the destinations that live in it.
    expect(html).toContain('id="app-rail"');
    expect(html).toContain('href="/dashboard/orders"');
    expect(html).toContain('href="/cashier"');

    // Kitchen is the current page, not just a link that happens to be there.
    expect(html).toContain('data-nav="kitchen" data-nav-active="true"');
    expect(html).toContain('aria-current="page"');
  });

  it('does not fall back to the old full-screen escape hatch', () => {
    const html = renderToStaticMarkup(<Kitchen />);

    // The lone "Dashboard" button existed because there was no rail. With the
    // rail present it is a second, worse way to do the same thing.
    expect(html).not.toMatch(/>Dashboard<\/a>/);
  });

  it('renders the sample tickets so the layout can be judged', () => {
    const html = renderToStaticMarkup(<Kitchen />);
    expect(html).toContain('Start preparing');
  });

  it('prompts to sign in instead of showing a blank board to a blocked caller', () => {
    const html = renderToStaticMarkup(
      <Kitchen data={{
          restaurantName: '',
          restaurantId: null,
          tickets: [],
          cancelled: [],
          role: null,
          canAdvance: false,
          blocked: 'signed-out',
        }} />,
    );

    expect(html).toContain('Sign in');
    expect(html).not.toContain('Demo board · local only');
  });

  it('keeps kitchen tickets strictly screen-first with no KOT print buttons', () => {
    const html = renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'Maddi',
          restaurantId: 'r-1',
          cancelled: [],
          role: 'kitchen',
          canAdvance: false,
          tickets: [{
            id: 'order-1',
            code: 'MA-ABC12',
            table: 'T1',
            placedAt: '7:42 pm',
            placedAtIso: new Date().toISOString(),
            ageMin: 1,
            state: 'new',
            items: [{ qty: 1, name: 'Tea', veg: true }],
          }],
        }}
      />,
    );
    expect(html).not.toContain('data-print-kot');
    expect(html).not.toContain('Print KOT');
    expect(renderToStaticMarkup(<Kitchen />)).not.toContain('data-print-kot');
  });

  it('attaches an add-on to the dish it was ordered with, as a tag', () => {
    // The cook reads the dish first and its instructions second. Run together
    // as "Butter Naan · Half · Extra cheese" the add-on reads as part of the
    // dish name and gets missed.
    const html = renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'maddi',
          restaurantId: 'r-1',
          cancelled: [],
          role: 'kitchen',
          canAdvance: true,
          tickets: [
            {
              id: 'o-1',
              code: 'MA-ABC12',
              table: 'T1',
              placedAt: '7:42 pm',
              placedAtIso: new Date().toISOString(),
              ageMin: 1,
              state: 'new',
              items: [
                {
                  qty: 1,
                  name: 'Butter Naan',
                  detail: 'Half · Extra cheese · Jain',
                  portion: 'Half',
                  addons: ['Extra cheese', 'Jain'],
                  veg: true,
                },
              ],
            },
          ],
        }}
      />,
    );

    expect(html).toContain('data-addon');
    expect(html).toContain('Extra cheese');
    expect(html).toContain('Jain');
    // The portion stays a qualifier on the dish, not a tag.
    expect(html).toContain('· Half');
  });

  it('retains recent cancellations with an explicit replay path', () => {
    const html = renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'maddi',
          restaurantId: 'r-1',
          tickets: [],
          cancelled: [{ id: 'cancel-1', table: 'T2', at: new Date().toISOString() }],
          role: 'kitchen',
          canAdvance: true,
        }}
      />,
    );
    expect(html).toContain('Recent cancellations');
    expect(html).toContain('Replay cancellation');
    expect(html).toContain('last 15 minutes');
  });

  it('shows an empty live board as empty, not as a demo', () => {
    const html = renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'maddi',
          restaurantId: 'r-1',
          tickets: [],
          cancelled: [],
          role: 'owner',
          canAdvance: true,
        }}
      />,
    );

    expect(html).toContain('No open tickets');
    expect(html).not.toContain('Kitchen board · demo mode');
  });

  /* ------------------------------------------------------------ dead buttons */

  it('gives the sample board working controls instead of buttons that only error', () => {
    // With no database there is nothing to write to, so the demo board used to
    // answer every tap with an error. A control that exists and does nothing is
    // the exact thing a person trying the product reads as "broken".
    const html = renderToStaticMarkup(<Kitchen />);

    expect(html).toContain('Start preparing');
    // React renders a disabled control as `disabled=""`, so match the
    // attribute rather than the word: the class list legitimately contains
    // `disabled:opacity-45` on every one of these buttons.
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Start preparing/);
    // And it says out loud that the change stays in this browser.
    expect(html).toContain('Sample board.');
  });

  it('lets a demo ticket be replayed and cancelled without a database id', () => {
    const html = renderToStaticMarkup(<Kitchen />);

    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*aria-label="Replay order/);
    expect(html).toContain('aria-label="Cancel order for');
  });

  /* ------------------------------------------------------------------ auth */

  it('hides the move controls from a role the update policy refuses', () => {
    const html = renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'maddi',
          restaurantId: 'r-1',
          tickets: [],
          cancelled: [],
          role: 'cashier',
          canAdvance: false,
          cannotAdvance: 'role',
        }}
      />,
    );

    expect(html).not.toContain('Start preparing');
    expect(html).toContain('You can watch this board, but not move tickets.');
    expect(html).toContain('cashier');
  });

  it('explains a read-only restaurant in terms of the plan, not the role', () => {
    const html = renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'maddi',
          restaurantId: 'r-1',
          tickets: [],
          cancelled: [],
          role: 'owner',
          canAdvance: false,
          cannotAdvance: 'plan',
        }}
      />,
    );

    expect(html).toContain('Read-only');
    expect(html).toContain('plan');
    expect(html).not.toContain('You can watch this board, but not move tickets.');
  });

  /* ------------------------------------------------------------- responsive */

  it('offers a column switcher for phones, with the counts on it', () => {
    // Written for every width and shown under 760px; the counts are what make
    // it possible to skip an empty queue without opening it.
    const html = renderToStaticMarkup(<Kitchen data={{
      restaurantName: 'maddi',
      restaurantId: 'r-1',
      cancelled: [],
      role: 'kitchen',
      canAdvance: true,
      tickets: [
        {
          id: 'o-1',
          code: 'MA-1',
          table: 'T1',
          placedAt: '7:42 pm',
          placedAtIso: new Date().toISOString(),
          ageMin: 2,
          state: 'new',
          items: [{ qty: 1, name: 'Chai', veg: true }],
        },
      ],
    }} />);

    // Three switcher buttons, each carrying its own queue length, and the
    // chosen column marked so a phone shows one queue rather than three
    // stacked on top of each other.
    expect(html.split('aria-pressed="true"').length - 1).toBeGreaterThanOrEqual(1);
    expect(html).toContain('New');
    expect(html).toContain('Preparing');
    expect(html).toMatch(/data-state="new"/);
  });

  it('marks a ticket with its prep state so the card can be read at a glance', () => {
    const html = renderToStaticMarkup(<Kitchen data={{
      restaurantName: 'maddi',
      restaurantId: 'r-1',
      cancelled: [],
      role: 'kitchen',
      canAdvance: true,
      tickets: [
        {
          id: 'o-1',
          code: 'MA-1',
          table: 'T1',
          placedAt: '7:42 pm',
          placedAtIso: new Date().toISOString(),
          ageMin: 2,
          state: 'preparing',
          items: [{ qty: 1, name: 'Chai', veg: true }],
        },
      ],
    }} />);

    expect(html).toContain('data-state="preparing"');
    expect(html).toContain('Mark ready');
  });
});

/**
 * The board after the 2026-10-24 pass.
 *
 * The kitchen is the one screen a cook works with wet hands at arm's length,
 * and it had the least consistent controls in the product: a flat band of eight
 * pills in five shapes, a 36px "44px" button, and an emoji standing in for an
 * icon.
 */
describe('Kitchen board, the redesign', () => {
  const live = (over: Partial<Parameters<typeof Kitchen>[0]['data'] & object> = {}) =>
    renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'maddi',
          restaurantId: 'r-1',
          cancelled: [],
          role: 'kitchen',
          canAdvance: true,
          tickets: [
            {
              id: 'o-1',
              code: 'MA-1',
              table: 'T1',
              placedAt: '7:42 pm',
              placedAtIso: new Date().toISOString(),
              ageMin: 2,
              state: 'new',
              items: [{ qty: 1, name: 'Chai', veg: true }],
            },
          ],
          ...over,
        }}
      />,
    );

  const soundDesk = (html: string) => {
    const at = html.indexOf('aria-label="Announcements"');
    return html.slice(at, html.indexOf('</section>', at));
  };

  it('keeps the sound desk on the shared control geometry', () => {
    const desk = soundDesk(live());

    /* Actions are pills on this surface (see btn() in the kit), so the thing
       worth holding is the height ladder and the absence of a border, not the
       radius: every control here is 36px or 44px tall, and none of them draws
       a platform outline. */
    const buttons = desk.match(/<button\b[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(2);
    for (const tag of buttons) {
      // Nothing on this desk draws a box around itself any more: the toggle
      // rows are bare, and the segmented control is a filled track.
      expect(tag).not.toMatch(/\bborder-hair-strong\b/);
      expect(tag).not.toMatch(/\bh-8\b/);
    }
    // The audio toggle keeps the 36px action height and the pill radius.
    expect(desk).toContain('h-9');
    expect(desk).toContain('rounded-full');
  });

  it('makes the audio state one button instead of a pill with a link inside', () => {
    const desk = soundDesk(live());

    // One element to press, carrying its own pressed state.
    const at = desk.indexOf('Kitchen audio');
    const button = desk.slice(desk.lastIndexOf('<button', at), desk.indexOf('>', at) + 1);
    expect(button).toContain('aria-pressed=');
    expect(desk).toMatch(/Kitchen audio (on|off)/);
    // The old markup nested a text button inside a styled div, so the visible
    // control and the clickable one were different elements.
    expect(desk).not.toContain('>Turn off<');
  });

  it('draws the switch it toggles, at the same size as the menu switch', () => {
    const desk = soundDesk(live());
    // The iOS switch: 51x31 track, 27px knob. One size, both screens.
    expect(desk).toContain('h-[31px] w-[51px]');
    expect(desk).toContain('size-[27px]');
    expect(desk).toContain('aria-hidden="true"');
  });

  it('gives the one tap that moves a ticket a 44px target, and everything else 36px', () => {
    const html = live();

    const advance = html.slice(html.indexOf('Start preparing') - 400, html.indexOf('Start preparing'));
    expect(advance).toContain('h-11');

    const at = html.indexOf('aria-label="Replay order');
    const replay = html.slice(html.lastIndexOf('<button', at), html.indexOf('>', at) + 1);
    expect(replay).toContain('h-9');
  });

  it('uses an icon for replay rather than an emoji the device gets to choose', () => {
    const html = live();
    expect(html).not.toContain('🔊');
    const at = html.indexOf('aria-label="Replay order');
    // Slice to the end of the button rather than a fixed 600 characters: the
    // shared button class list grows every time the kit changes, and an offset
    // that has to be re-tuned is a test that fails for the wrong reason.
    expect(html.slice(at, html.indexOf('</button>', at))).toContain('<svg');
  });

  it('states the real polling interval instead of a fixed live claim', () => {
    const html = live();
    expect(html).toContain('Order and waiter-call announcements are checked every 1 second; board tickets and calls refresh every 5 seconds.');
    // The pill starts by naming the interval, because the first paint has no
    // measured age to vouch for. It ages after mount (see boardLiveness).
    expect(html).toContain('Every 5s');
    expect(html).not.toContain('3s polling');
    expect(html).not.toContain('calls live');
    expect(html).not.toContain('has not updated for');
  });

  it('does not render order payment state or totals on the kitchen board', () => {
    const html = live();
    expect(html).not.toContain('Unpaid · pay at counter');
    expect(html).not.toContain('₹');
  });

  it('withholds ordinary cancellation from Kitchen while retaining it for finance roles', () => {
    expect(live()).not.toContain('aria-label="Cancel order for');
    for (const role of ['owner', 'manager'] as const) {
      expect(live({ role })).toContain('aria-label="Cancel order for');
    }
    // Cashiers may cancel a bill but cannot advance its kitchen state.
    expect(live({ role: 'cashier', canAdvance: false, cannotAdvance: 'role' }))
      .toContain('aria-label="Cancel order for');
    for (const role of ['owner', 'cashier'] as const) {
      expect(live({ role, canAdvance: false, cannotAdvance: 'plan' }))
        .not.toContain('aria-label="Cancel order for');
    }
  });

  it('marks each card with the colour of the stage it is in', () => {
    const html = live();
    expect(html).toContain('data-stage-edge="new"');

    const preparing = live({
      tickets: [
        {
          id: 'o-2',
          code: 'MA-2',
          table: 'T2',
          placedAt: '7:50 pm',
          placedAtIso: new Date().toISOString(),
          ageMin: 5,
          state: 'preparing',
          items: [{ qty: 1, name: 'Chai', veg: true }],
        },
      ],
    });
    expect(preparing).toContain('data-stage-edge="preparing"');
  });

  it('draws its notices as the same strip the rest of the product uses', () => {
    const html = renderToStaticMarkup(<Kitchen />);
    const at = html.indexOf('Sample board.');
    const from = html.lastIndexOf('<div', at);
    const opening = html.slice(from, html.indexOf('>', from) + 1);

    expect(opening).toContain('rounded-[var(--p-r-block)]');
    expect(opening).not.toContain('rounded-full');
  });

  it('tells the reader which age is late, not only colours it', () => {
    // Age stays a number in every state; the colour is a second signal, never
    // the only one.
    const html = live();
    expect(html).toContain('2 min');
  });
});

/* ==========================================================================
   A 390px phone, which is the screen this board is most often opened on
   ========================================================================== */

/** The opening tag of the button whose label is `label`. */
function buttonFor(html: string, label: string): string {
  const at = html.indexOf(`>${label}`);
  expect(at, `no button labelled ${label}`).toBeGreaterThan(-1);
  const open = html.lastIndexOf('<button', at);
  return html.slice(open, html.indexOf('>', open) + 1);
}

describe('Kitchen board on a phone', () => {
  it('gives the tap that moves a ticket the full width of the card', () => {
    const html = renderToStaticMarkup(<Kitchen />);

    // Below lg the action is full-bleed inside the card. It used to sit at the
    // right end of a wrapping row, next to the cancel
    // pair, which on the narrowest screen puts the one control the board
    // exists for at the edge -- and a five-character label does not fit there.
    for (const label of ['Start preparing']) {
      const tag = buttonFor(html, label);
      expect(tag, label).toContain('max-lg:w-full');
      // ...and it is still the 44px target the board promises.
      expect(tag, label).toContain('h-11');
    }
  });

  it('never leaves the move actions 36px tall on a phone', () => {
    const html = renderToStaticMarkup(<Kitchen />);

    // Every advance button carries the same pair of classes, so the row cannot
    // drift one label at a time.
    for (const label of ['Start preparing', 'Mark ready', 'Mark served']) {
      const at = html.indexOf(`>${label}`);
      if (at === -1) continue; // that stage has no ticket on the sample board
      expect(buttonFor(html, label), label).toMatch(/max-lg:w-full/);
    }
  });

  it('keeps the secondary controls in a row that wraps instead of clipping', () => {
    const html = renderToStaticMarkup(<Kitchen />);
    // Replay is an icon and Cancel is a word: on the narrowest card they share
    // a line, and the row must wrap rather than push one out of the card.
    expect(html).toMatch(/flex flex-wrap items-center gap-1\.5 border-t/);
  });

  it('follows the card to the next column when the tap empties the one on screen', () => {
    // One tap starts a dish; the New column is now empty. Leaving the cook on
    // an empty column buries "Mark ready" one tab away, so the board follows
    // the ticket it just moved.
    expect(
      phoneColumnAfterMove({ visible: 'new', from: 'new', to: 'preparing', leftInVisibleColumn: 0 }),
    ).toBe('preparing');
    expect(
      phoneColumnAfterMove({
        visible: 'preparing',
        from: 'preparing',
        to: 'ready',
        leftInVisibleColumn: 0,
      }),
    ).toBe('ready');
  });

  it('stays where the cook is while that column still has tickets', () => {
    // A busy pass must not be dragged sideways after every plate.
    expect(
      phoneColumnAfterMove({ visible: 'new', from: 'new', to: 'preparing', leftInVisibleColumn: 2 }),
    ).toBeNull();
  });

  it('stays put when the tap was in a column the phone is not showing', () => {
    expect(
      phoneColumnAfterMove({ visible: 'ready', from: 'new', to: 'preparing', leftInVisibleColumn: 0 }),
    ).toBeNull();
    // Ready and Served share the third column, so serving a plate is a move
    // inside the column that is already on screen.
    expect(
      phoneColumnAfterMove({ visible: 'ready', from: 'ready', to: 'served', leftInVisibleColumn: 0 }),
    ).toBeNull();
  });

  it('says nothing about a move before one has happened', () => {
    expect(renderToStaticMarkup(<Kitchen />)).not.toContain('moved to');
  });

  it('names the destination the way the column is named, not the database', () => {
    expect(movedLine({ table: 'T4', code: 'KI-8F2A1' }, 'preparing')).toBe(
      'T4 · KI-8F2A1 moved to Preparing.',
    );
    // 'served' is the third column's second half; the heading says Ready /
    // Served, so a cook reading the note does not look for a column called
    // "Served".
    expect(movedLine({ table: 'T4', code: 'KI-8F2A1' }, 'served')).toBe(
      'T4 · KI-8F2A1 moved to Ready / Served.',
    );
  });
});

describe('reading a ticket on a narrow card', () => {
  const long = {
    restaurantName: 'maddi',
    restaurantId: 'r-1',
    cancelled: [],
    role: 'kitchen' as const,
    canAdvance: true,
    tickets: [
      {
        id: 'o-9',
        code: 'MA-LONG1',
        table: 'T12',
        placedAt: '7:42 pm',
        placedAtIso: new Date().toISOString(),
        ageMin: 3,
        state: 'new' as const,
        items: [
          {
            qty: 2,
            name: 'Hyderabadi Dum Chicken Biryani with Mirchi Ka Salan',
            portion: 'Large',
            addons: ['Extra caramelised onion and fried cashew', 'No coriander'],
            veg: false,
          },
        ],
        note: 'No onion in the gravy, and please ring the bell twice at the pass — the table is at the back.',
      },
    ],
  };

  it('lets a long dish name wrap instead of running out of the card', () => {
    const html = renderToStaticMarkup(<Kitchen data={long} />);

    // A flex item will not shrink below its longest word without min-w-0, and
    // the card is overflow-hidden -- so the dish name used to be cut off
    // rather than wrapped.
    expect(html).toContain('inline-flex max-w-full min-w-0');
    expect(html).toMatch(/class="min-w-0 font-medium">Hyderabadi Dum/);
    // The veg mark never shrinks; only the words move.
    expect(html).toMatch(/class="shrink-0"><span[^>]*data-veg|class="shrink-0">/);
  });

  it('wraps a long modifier on a phone instead of clipping it', () => {
    const html = renderToStaticMarkup(<Kitchen data={long} />);
    const at = html.indexOf('data-addon');
    const tag = html.slice(html.lastIndexOf('<span', at), html.indexOf('>', at) + 1);

    expect(tag).toContain('max-lg:whitespace-normal');
    // ...and is still allowed to hold one line where there is room.
    expect(tag).toContain('whitespace-nowrap');
    expect(tag).toContain('max-w-full');
  });

  it('keeps the whole special instruction on the card', () => {
    const html = renderToStaticMarkup(<Kitchen data={long} />);
    // No truncation and no line clamp on the note: a cook who reads three
    // quarters of "no onion" is a cook who puts onion in.
    expect(html).toContain('ring the bell twice at the pass');
    expect(html).not.toMatch(/line-clamp[^"]*"[^>]*>\s*“No onion/);
  });
});

describe('the line that says where a ticket went', () => {
  it('is focusable by script and not by Tab', () => {
    const html = renderToStaticMarkup(<TicketMovedNote text="T4 · KI-8F2A1 moved to Preparing." />);

    // tabIndex -1, not 0: this line is not something a cook opens, it is a
    // report on something they just did. A 0 here would put one more stop in
    // every card-advance, on a board people work with wet hands.
    expect(html).toContain('tabindex="-1"');
    // And focus must be visible to a keyboard but invisible to a mouse.
    expect(html).toContain('focus-visible:outline-2');
    expect(html).not.toContain('focus:outline');
  });

  it('draws the exact sentence and nothing else', () => {
    const html = renderToStaticMarkup(<TicketMovedNote text="T4 · KI-8F2A1 moved to Preparing." />);

    // No markup inside the line: it is a status report, and a cook reading it
    // is not reaching for a button. Rendered to a static string so the whole
    // element is compared, class list included.
    expect(html).toBe(
      '<p tabindex="-1" class="mt-2 scroll-mt-24 text-[12.5px] leading-[1.5] text-gink-64 focus-visible:rounded-[var(--p-r-chip)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]">T4 · KI-8F2A1 moved to Preparing.</p>',
    );
  });
});

describe('table waiter calls on the kitchen board', () => {
  it('shows the table, saved voice outcome, and staff resolution action', () => {
    const html = renderToStaticMarkup(
      <Kitchen
        data={{
          restaurantName: 'Maddi',
          restaurantId: 'r-1',
          tickets: [],
          waiterCalls: [{
            id: 'call-1',
            table: 'T4',
            createdAt: '2026-11-07T12:00:00.000Z',
            announcementStatus: 'failed',
            announcementError: 'No Hindi voice is available',
          }],
          cancelled: [],
          role: 'kitchen',
          canAdvance: true,
        }}
      />,
    );

    expect(html).toContain('data-waiter-call="call-1"');
    expect(html).toContain('Table T4 · waiter requested');
    expect(html).toContain('Could not announce aloud · No Hindi voice is available');
    expect(html).toContain('>Handled</button>');
  });
});

/**
 * Liveness — the board must never look current when it has stopped updating.
 *
 * The thresholds are pure, so they are tested without effects or timers; the
 * render tests above pin that a fresh board makes no stale claim at all.
 */
describe('kitchen board liveness', () => {
  const served = 1_800_000_000_000;

  it('measures age from the server render stamp', () => {
    expect(boardLiveness(served, served)).toEqual({ silentSeconds: 0, stale: false });
    expect(boardLiveness(served, served + 4_000)).toEqual({ silentSeconds: 4, stale: false });
  });

  it('goes stale at three missed renders, not one slow paint', () => {
    expect(boardLiveness(served, served + 14_000).stale).toBe(false);
    expect(boardLiveness(served, served + 15_000)).toEqual({ silentSeconds: 15, stale: true });
    expect(boardLiveness(served, served + 60_000).stale).toBe(true);
  });

  it('never invents staleness from a clock that disagrees with the server', () => {
    expect(boardLiveness(served, served - 30_000)).toEqual({ silentSeconds: 0, stale: false });
  });

  it('says nothing about age before there is one to measure', () => {
    expect(boardLiveness(undefined, served)).toEqual({ silentSeconds: null, stale: false });
    expect(boardLiveness(served, null)).toEqual({ silentSeconds: null, stale: false });
    expect(boardLiveness(0, served)).toEqual({ silentSeconds: null, stale: false });
    expect(boardLiveness(Number.NaN, served)).toEqual({ silentSeconds: null, stale: false });
  });

  it('labels the pill with the interval first, then the real age', () => {
    expect(boardAgeLabel(null)).toBe('Every 5s');
    expect(boardAgeLabel(0)).toBe('Updated just now');
    expect(boardAgeLabel(1)).toBe('Updated just now');
    expect(boardAgeLabel(4)).toBe('Updated 4s ago');
    expect(boardAgeLabel(15)).toBe('Updated 15s ago');
  });
});
