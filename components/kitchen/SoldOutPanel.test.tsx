// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/**
 * The pass's 86 board.
 *
 * What is pinned here is the part a cook's thumb depends on: it starts closed
 * and quiet, it reads the live menu when opened, a tap flips the row at once,
 * a write the database refused is undone instead of left showing a lie, and a
 * read-only account gets switches that cannot be pressed.
 */

const actions = vi.hoisted(() => ({
  load: vi.fn(),
  set: vi.fn(),
}));

vi.mock('@/app/(staff)/kitchen/actions', () => ({
  loadSoldOutMenuAction: (...args: unknown[]) => actions.load(...args),
  setItemSoldOutAction: (...args: unknown[]) => actions.set(...args),
}));

const { SoldOutPanel } = await import('./SoldOutPanel');

const MENU = {
  dishes: [
    { id: 'i-1', name: 'Paneer Tikka', category: 'Starters', available: true },
    { id: 'i-2', name: 'Butter Chicken', category: 'Mains', available: true },
  ],
  readOnlyReason: null as 'role' | 'plan' | null,
};

let container: HTMLDivElement;
let root: Root;

function button(label: string) {
  const match = [...container.querySelectorAll('button')].find(
    (element) => element.getAttribute('aria-label') === label
  );
  if (!match) throw new Error(`No button labelled ${label}`);
  return match as HTMLButtonElement;
}

function trigger() {
  const match = container.querySelector('[data-sold-out-panel] button[aria-expanded]');
  if (!match) throw new Error('No sold-out trigger');
  return match as HTMLButtonElement;
}

async function open() {
  await act(async () => {
    trigger().click();
  });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  actions.load.mockReset().mockResolvedValue({ ok: true, menu: MENU });
  actions.set.mockReset().mockResolvedValue({ ok: true, name: 'Paneer Tikka', available: false });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('SoldOutPanel', () => {
  it('starts closed: no list and no menu read until the cook opens it', () => {
    act(() => root.render(<SoldOutPanel />));

    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('input[type="search"]')).toBeNull();
    expect(actions.load).not.toHaveBeenCalled();
  });

  it('opens onto the live menu, grouped by category', async () => {
    act(() => root.render(<SoldOutPanel />));
    await open();

    expect(actions.load).toHaveBeenCalledTimes(1);
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(container.textContent).toContain('Starters');
    expect(container.textContent).toContain('Mains');
    expect(container.textContent).toContain('Paneer Tikka');
    expect(button('Butter Chicken: available')).not.toBeNull();
  });

  it('filters by dish name', async () => {
    act(() => root.render(<SoldOutPanel />));
    await open();

    const search = container.querySelector('input[type="search"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(search, 'butter');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(container.textContent).toContain('Butter Chicken');
    expect(container.textContent).not.toContain('Paneer Tikka');
  });

  it('takes a dish off the menu in one tap and confirms it', async () => {
    act(() => root.render(<SoldOutPanel />));
    await open();

    await act(async () => {
      button('Paneer Tikka: available').click();
    });

    expect(actions.set).toHaveBeenCalledWith('i-1', true);
    const pressed = button('Paneer Tikka: sold out');
    expect(pressed.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('Paneer Tikka is sold out.');
    expect(container.textContent).toContain('1 dish off the menu right now.');
  });

  it('puts a dish back on the menu', async () => {
    actions.load.mockResolvedValue({
      ok: true,
      menu: { dishes: [{ ...MENU.dishes[0], available: false }], readOnlyReason: null },
    });
    actions.set.mockResolvedValue({ ok: true, name: 'Paneer Tikka', available: true });

    act(() => root.render(<SoldOutPanel />));
    await open();

    await act(async () => {
      button('Paneer Tikka: sold out').click();
    });

    expect(actions.set).toHaveBeenCalledWith('i-1', false);
    expect(button('Paneer Tikka: available').getAttribute('aria-pressed')).toBe('false');
    expect(container.textContent).toContain('Paneer Tikka is back on the menu.');
  });

  it('undoes a refused write instead of leaving the row showing it', async () => {
    actions.set.mockResolvedValue({
      ok: false,
      error: 'Only an owner, a manager or kitchen staff can mark a dish sold out.',
    });

    act(() => root.render(<SoldOutPanel />));
    await open();

    await act(async () => {
      button('Paneer Tikka: available').click();
    });

    expect(button('Paneer Tikka: available').getAttribute('aria-pressed')).toBe('false');
    expect(container.textContent).toContain('Only an owner, a manager or kitchen staff');
  });

  it('leaves the switches unpressed when the plan has ended', async () => {
    actions.load.mockResolvedValue({
      ok: true,
      menu: { ...MENU, readOnlyReason: 'plan' },
    });

    act(() => root.render(<SoldOutPanel />));
    await open();

    expect(button('Paneer Tikka: available').disabled).toBe(true);
    expect(container.textContent).toContain('The menu is read-only.');
    expect(container.querySelector('input[type="search"]')).toBeNull();
  });

  it('says so when the live menu has no dishes', async () => {
    actions.load.mockResolvedValue({ ok: true, menu: { dishes: [], readOnlyReason: null } });

    act(() => root.render(<SoldOutPanel />));
    await open();

    expect(container.textContent).toContain('No dishes are on the live menu yet.');
  });

  it('offers a retry when the read fails', async () => {
    actions.load.mockResolvedValueOnce({ ok: false, error: 'Could not load dishes: boom.' });

    act(() => root.render(<SoldOutPanel />));
    await open();
    expect(container.textContent).toContain('Could not load dishes: boom.');

    await act(async () => {
      const retry = [...container.querySelectorAll('button')].find(
        (element) => element.textContent === 'Try again'
      ) as HTMLButtonElement;
      retry.click();
    });

    expect(container.textContent).toContain('Paneer Tikka');
  });

  it('keeps every switch at least 44px tall', async () => {
    act(() => root.render(<SoldOutPanel />));
    await open();

    const toggle = button('Paneer Tikka: available');
    expect(toggle.className).toContain('h-11');
  });
});
