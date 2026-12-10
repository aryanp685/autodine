// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/app/(staff)/dashboard/menus/brand-actions', () => ({
  applyDesignAction: async () => {},
}));

import { StorefrontDesignPicker } from './StorefrontDesignPicker';
import { designCandidates } from '@/lib/branding/designs';

const designs = designCandidates(null);
const dishes = [{ category: 'Mains', name: 'Dal Makhani', pricePaise: 22000 }];
let host: HTMLDivElement;
let root: Root;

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

function renderPicker(currentDesignId: 'warm-classic' | 'fresh-modern' | null, canEdit = true) {
  act(() => {
    root.render(
      <StorefrontDesignPicker
        designs={designs}
        currentDesignId={currentDesignId}
        name="The Courtyard"
        dishes={dishes}
        published
        canEdit={canEdit}
      />,
    );
  });
}

function chooseButton(id: 'warm-classic' | 'fresh-modern'): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>(`[data-design="${id}"] button`);
  if (!button) throw new Error(`missing choose button for ${id}`);
  return button;
}

function applyButton(): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')]
    .find((candidate) => candidate.textContent?.trim() === 'Apply design');
  if (!button) throw new Error('missing Apply design button');
  return button;
}

describe('StorefrontDesignPicker selection', () => {
  it('lets an owner switch away from the currently live built-in design', () => {
    renderPicker('warm-classic');

    const other = chooseButton('fresh-modern');
    expect(other.disabled).toBe(false);

    act(() => other.click());

    expect(host.querySelector<HTMLInputElement>('input[name="designId"]')?.value).toBe('fresh-modern');
    expect(host.querySelector('[data-design="fresh-modern"]')?.getAttribute('data-selected')).toBe('true');
    expect(applyButton().disabled).toBe(false);
  });

  it('lets an owner choose a built-in design when the live theme is custom', () => {
    renderPicker(null);

    const initialApply = applyButton();
    expect(initialApply.disabled).toBe(true);
    expect(chooseButton('warm-classic').disabled).toBe(false);

    act(() => chooseButton('warm-classic').click());

    expect(host.querySelector<HTMLInputElement>('input[name="designId"]')?.value).toBe('warm-classic');
    expect(applyButton().disabled).toBe(false);
  });

  it('keeps both selection and apply disabled for a staff member without edit access', () => {
    renderPicker('warm-classic', false);

    expect(chooseButton('fresh-modern').disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
  });
});
