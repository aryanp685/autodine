// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MenuImportScreen } from './MenuImportScreen';
import type { PhotoDraft } from '@/components/PhotoImportPanel';

const state = vi.hoisted(() => ({
  pairOk: false,
  attachFails: false,
  pushed: [] as string[],
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: () => {},
    push: (url: string) => state.pushed.push(url),
  }),
  usePathname: () => '/dashboard/menus/import',
}));

vi.mock('@/app/(staff)/dashboard/menus/import-actions', () => ({
  attachImportPhotosAction: async () =>
    state.attachFails
      ? { ok: false as const, error: 'The photo upload failed.' }
      : { ok: true as const, attached: 1, skipped: 0, skippedNames: [] },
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
  createImportPairAction: async () =>
    state.pairOk ? { ok: true as const, menuId: 'm-imported', items: 2 } : { ok: false as const, error: 'nope' },
  extractBrandFromPhotoAction: async () => ({ ok: false }),
  uploadBrandAssetAction: async () => ({ ok: false }),
}));

vi.mock('@/components/screens/BrandReview', () => ({
  BrandReview: ({ canWrite }: { canWrite: boolean }) => (
    <div data-brand-review data-can-write={String(canWrite)}>brand review</div>
  ),
  brandStateToDraft: () => null,
}));

vi.mock('@/components/screens/DesignChooser', () => ({
  DesignChooser: ({ disabled }: { disabled: boolean }) => (
    <div data-design-chooser data-disabled={String(disabled)}>designs</div>
  ),
}));

vi.mock('@/lib/import/crop', () => ({
  cropFromImage: async () => ({ dataUrl: 'data:image/jpeg;base64,AAAA' }),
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
  crops: [{ categoryIndex: 0, itemIndex: 0, box: { page: 1, x: 0, y: 0, w: 10, h: 10 } }],
  file: new File(['x'], 'menu.jpg', { type: 'image/jpeg' }),
};

vi.mock('@/components/PhotoImportPanel', () => ({
  PhotoImportPanel: ({
    canWrite,
    onDraftChange,
  }: {
    canWrite: boolean;
    onDraftChange: (draft: PhotoDraft | null) => void;
  }) => (
    <div data-photo-panel data-can-write={String(canWrite)}>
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
  state.pairOk = false;
  state.attachFails = false;
  state.pushed = [];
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

describe('reading a pasted menu', () => {
  it('shows the draft from a paste without pressing Read the menu', async () => {
    vi.useFakeTimers();
    try {
      await act(async () => root.render(<MenuImportScreen visionEnabled role="owner" />));
      const textarea = host.querySelector('textarea') as HTMLTextAreaElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      await act(async () => {
        setter?.call(textarea, 'CURRIES\nDal Makhani 280');
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(800);
      });

      expect(host.textContent).toContain('Draft from your paste');
      expect(host.textContent).toContain('1 dish · 1 category');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('saving a draft', () => {
  it('keeps previews available but gates saving for an expired read-only account', async () => {
    await act(async () => root.render(
      <MenuImportScreen
        visionEnabled
        role="owner"
        canSaveDraft={false}
        writeBlockedByPlan
      />,
    ));
    await click(host.querySelector('[data-testid="photo-read"]'));

    expect(host.textContent).toContain('Draft from your photo');
    expect(host.textContent).toContain('designs');
    expect(host.querySelector('[data-photo-panel]')?.getAttribute('data-can-write')).toBe('true');
    expect(host.querySelector('[data-brand-review]')?.getAttribute('data-can-write')).toBe('true');
    expect(host.querySelector('[data-design-chooser]')?.getAttribute('data-disabled')).toBe('true');
    expect(host.textContent).toContain('Your trial or paid period has ended');
    expect(Array.from(host.querySelectorAll('button')).some((button) =>
      button.textContent?.includes('as a draft'),
    )).toBe(false);
    expect(state.pushed).toEqual([]);
  });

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

  it('tells the owner when the dish photos could not be copied', async () => {
    // The menu saves without its photos when the upload fails. Swallowing that
    // leaves empty photo slots the owner cannot explain.
    state.pairOk = true;
    state.attachFails = true;
    await act(async () => root.render(<MenuImportScreen visionEnabled role="owner" />));
    await click(host.querySelector('[data-testid="photo-read"]'));

    const save = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('as a draft'),
    );
    await click(save ?? null);
    await act(async () => {});

    const handoff = state.pushed.at(-1) ?? '';
    expect(decodeURIComponent(handoff)).toContain('could not be copied');
    expect(handoff).toContain('menu=m-imported');
  });
});
