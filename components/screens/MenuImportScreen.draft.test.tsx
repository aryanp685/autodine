// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MenuImportScreen } from './MenuImportScreen';
import type { PhotoDraft } from '@/components/PhotoImportPanel';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/dashboard/menus/import',
}));

vi.mock('@/app/(staff)/dashboard/menus/import-actions', () => ({
  attachImportPhotosAction: async () => ({ ok: true, attached: 0, skipped: 0, skippedNames: [] }),
  previewTextMenuImportAction: async (value: string) => ({
    ok: true as const,
    draft: {
      categories: [
        {
          name: 'Curries',
          items: [{ name: 'Dal Makhani', pricePaise: value.includes(' 0') ? 0 : 28000 }],
        },
      ],
      issues: [],
      source: 'text' as const,
    },
  }),
}));

vi.mock('@/app/(staff)/dashboard/menus/brand-actions', () => ({
  createImportPairAction: async () => ({ ok: false }),
  extractBrandFromPhotoAction: async () => ({ ok: false }),
  uploadBrandAssetAction: async () => ({ ok: false }),
}));

vi.mock('@/components/screens/BrandReview', () => ({
  BrandReview: () => <div data-brand-review>brand review</div>,
  brandStateToDraft: () => null,
}));

vi.mock('@/components/screens/DesignChooser', () => ({
  DesignChooser: () => <div data-design-chooser>designs</div>,
}));

const photoDraft: PhotoDraft = {
  payload: {
    categories: [
      {
        name: 'Starters',
        items: [
          { name: 'Paneer Tikka', pricePaise: 32000, description: '', isVeg: true },
          { name: 'Chicken Tikka', pricePaise: 38000, description: '', isVeg: false },
        ],
      },
    ],
  },
  missingPrice: false,
  crops: [],
  file: null,
};

vi.mock('@/components/PhotoImportPanel', () => ({
  PhotoImportPanel: ({ onDraftChange }: { onDraftChange: (draft: PhotoDraft | null) => void }) => (
    <div data-photo-panel>
      <button type="button" data-testid="photo-read" onClick={() => onDraftChange(photoDraft)}>
        read photo
      </button>
    </div>
  ),
}));

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

function click(node: Element | null) {
  expect(node).not.toBeNull();
  return act(async () => (node as HTMLElement).click());
}

function typeInto(node: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  return act(async () => {
    setter?.call(node, value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('one draft slot per reader', () => {
  it('keeps a read photo when the owner starts typing in the paste box', async () => {
    await act(async () => root.render(<MenuImportScreen visionEnabled role="owner" />));
    await click(host.querySelector('[data-testid="photo-read"]'));

    expect(host.textContent).toContain('Draft from your photo');
    expect(host.textContent).toContain('2 dishes · 1 category');

    const textarea = host.querySelector('textarea') as HTMLTextAreaElement;
    await typeInto(textarea, 'STARTERS\nPaneer Tikka 320');

    // Clearing the paste must not silently discard the photo draft the save
    // would still write.
    expect(host.textContent).toContain('Draft from your photo');
    expect(host.textContent).toContain('2 dishes · 1 category');
  });

  it('switches to the paste draft once the paste is read, and keeps the photo read', async () => {
    await act(async () => root.render(<MenuImportScreen visionEnabled role="owner" />));
    await click(host.querySelector('[data-testid="photo-read"]'));

    const textarea = host.querySelector('textarea') as HTMLTextAreaElement;
    await typeInto(textarea, 'CURRIES\nDal Makhani 280');
    const readButton = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Read the menu'),
    );
    await click(readButton ?? null);

    expect(host.textContent).toContain('Draft from your paste');
    expect(host.textContent).toContain('1 dish · 1 category');
    expect(host.textContent).toContain('The other read is kept, not thrown away.');
  });
});

describe('saving a draft', () => {
  it('blocks a draft whose dishes have no usable price and says how many', async () => {
    await act(async () => root.render(<MenuImportScreen visionEnabled role="owner" />));

    const textarea = host.querySelector('textarea') as HTMLTextAreaElement;
    await typeInto(textarea, 'CURRIES\nDal Makhani 0');
    const readButton = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Read the menu'),
    );
    await click(readButton ?? null);

    const save = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('as a draft'),
    ) as HTMLButtonElement | undefined;
    expect(save).toBeDefined();
    expect(save?.disabled).toBe(true);
    expect(host.textContent).toContain('1 need a price');
  });

  it('keeps the save reachable for a fully priced draft', async () => {
    await act(async () => root.render(<MenuImportScreen visionEnabled role="owner" />));

    const textarea = host.querySelector('textarea') as HTMLTextAreaElement;
    await typeInto(textarea, 'CURRIES\nDal Makhani 280');
    const readButton = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Read the menu'),
    );
    await click(readButton ?? null);

    const save = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('as a draft'),
    ) as HTMLButtonElement | undefined;
    expect(save?.disabled).toBe(false);
    expect(host.textContent).toContain('Ready to save');
  });
});
