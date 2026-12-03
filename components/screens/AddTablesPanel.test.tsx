// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AddTablesPanel } from './AddTablesPanel';

/**
 * "Add tables" must be a button, and pressing it must reveal the batch form.
 * A <summary> looks the same and is not a button to a screen reader or to a
 * browser check, which is how the form once became unreachable.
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

describe('AddTablesPanel', () => {
  it('opens the batch form from a real button', () => {
    act(() => {
      root.render(<AddTablesPanel action={async () => {}} />);
    });

    const trigger = host.querySelector<HTMLButtonElement>('button');
    expect(trigger?.textContent).toBe('Add tables');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('form')).toBeNull();

    act(() => {
      trigger?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    const form = host.querySelector('form');
    expect(form).not.toBeNull();
    expect(form?.querySelector('input[name="name"]')).not.toBeNull();
    expect(form?.querySelector('input[name="seats"]')?.getAttribute('max')).toBe('50');
    expect(form?.querySelector('input[name="count"]')?.getAttribute('max')).toBe('50');
  });
});
