// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RemoveAllTables } from './RemoveAllTables';

/**
 * Removing every table is the one action on this screen nobody can undo from
 * it. The form must not exist until it is asked for, and it must ask the owner
 * to type the phrase rather than press a button that is already loaded.
 */

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('RemoveAllTables', () => {
  it('mounts the confirmation form only when opened, and names the count', () => {
    act(() => {
      root.render(<RemoveAllTables action={async () => {}} total={12} />);
    });

    const trigger = host.querySelector<HTMLButtonElement>('button[aria-expanded]');
    expect(trigger?.textContent).toBe('Remove all tables');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('input[name="confirm"]')).toBeNull();

    act(() => {
      trigger?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    const input = host.querySelector<HTMLInputElement>('input[name="confirm"]');
    // The phrase to type is the current count, not a fixed word: it changes
    // with the floor, so it cannot be typed from memory.
    expect(input?.placeholder).toBe('12');
    expect(host.textContent).toContain('how many tables there are');
    expect(host.textContent).toContain('archived and disabled; otherwise they are deleted');
    expect(host.textContent).toContain('active guest session');
    expect(host.textContent).toContain('Archived tables\' QR codes are revoked');
    expect(host.textContent).toContain('create a new code before re-enabling a table');
    expect(host.textContent).toContain('Remove all 12 tables');
  });
});
