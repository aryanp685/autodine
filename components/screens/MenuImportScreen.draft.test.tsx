// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MenuImportScreen } from './MenuImportScreen';
import type { PhotoDraft } from '@/components/PhotoImportPanel';

const state = vi.hoisted(() => ({
  pairOk: false,
  pairThrows: false,
  attachFails: false,
  attachThrows: false,
  attachCalls: 0,
  cropCount: 1,
  invalidDraft: 'none' as 'none' | 'name' | 'price',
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
  attachImportPhotosAction: async (_menuId: string, crops: unknown[]) => {
    state.attachCalls += 1;
    if (state.attachThrows) throw new Error('server action request rejected');
    return state.attachFails
      ? { ok: false as const, error: 'The photo upload failed.' }
      : { ok: true as const, attached: crops.length, skipped: 0, skippedNames: [] };
  },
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
  createImportPairAction: async () => {
    if (state.pairThrows) throw new Error('server action request rejected');
    return state.pairOk
      ? { ok: true as const, menuId: 'm-imported', items: 2 }
      : { ok: false as const, error: 'nope' };
  },
  extractBrandFromPhotoAction: async () => ({ ok: false }),
  uploadBrandAssetAction: async () => ({ ok: false }),
}));

vi.mock('@/components/screens/BrandReview', () => ({
  BrandReview: ({ canWrite, canRead, readOnlyMessage }: { canWrite: boolean; canRead: boolean; readOnlyMessage: string }) => (
    <div
      data-brand-review
      data-can-write={String(canWrite)}
      data-can-read={String(canRead)}
      data-read-only-message={readOnlyMessage}
    >
      brand review
    </div>
  ),
  brandStateToDraft: () => null,
}));

vi.mock('@/components/screens/DesignChooser', () => ({
  DesignChooser: ({ disabled }: { disabled: boolean }) => (
    <div data-design-chooser data-disabled={String(disabled)}>designs</div>
  ),
}));

vi.mock('@/lib/import/crop', () => ({
  cropFromImage: async () => ({ dataUrl: 'data:image/jpeg;base64,/9j/AA==', bytes: 3 }),
}));

function makePhotoDraft(cropCount = 1): PhotoDraft {
  const count = Math.max(2, cropCount);
  return {
    payload: {
      categories: [
        {
          name: 'Starters',
          items: Array.from({ length: count }, (_, index) => ({
            name: index === 0 ? 'Paneer Tikka' : `Dish ${index + 1}`,
            pricePaise: 32000 + index * 100,
            description: '',
            isVeg: true,
          })),
        },
      ],
    },
    crops: Array.from({ length: cropCount }, (_, index) => ({
      categoryIndex: 0,
      itemIndex: index,
      box: { page: 0, x: 0, y: 0, w: 0.2, h: 0.2 },
    })),
    file: new File(['x'], 'menu.jpg', { type: 'image/jpeg' }),
  };
}

vi.mock('@/components/PhotoImportPanel', () => ({
  PhotoImportPanel: ({
    canWrite,
    onDraftChange,
  }: {
    canWrite: boolean;
    onDraftChange: (draft: PhotoDraft | null) => void;
  }) => (
    <div data-photo-panel data-can-write={String(canWrite)}>
      <button
        type="button"
        data-testid="photo-read"
        onClick={() => {
          const baseDraft = makePhotoDraft(state.cropCount);
          const firstCategory = baseDraft.payload.categories[0];
          const items = firstCategory?.items ?? [];
          const adjusted =
            state.invalidDraft === 'name'
              ? { ...items[0], name: '' }
              : state.invalidDraft === 'price'
                ? { ...items[0], pricePaise: 0 }
                : null;
          const draft = adjusted && firstCategory
            ? {
                ...baseDraft,
                payload: {
                  categories: [
                    { ...firstCategory, items: [adjusted, ...items.slice(1)] },
                  ],
                },
              }
            : baseDraft;
          onDraftChange(draft);
        }}
      >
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
  state.pairThrows = false;
  state.attachFails = false;
  state.attachThrows = false;
  state.attachCalls = 0;
  state.cropCount = 1;
  state.invalidDraft = 'none';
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
    expect(host.querySelector('[data-brand-review]')?.getAttribute('data-can-read')).toBe('true');
    expect(host.querySelector('[data-design-chooser]')?.getAttribute('data-disabled')).toBe('true');
    expect(host.textContent).toContain('Your trial or paid period has ended');
    expect(Array.from(host.querySelectorAll('button')).some((button) =>
      button.textContent?.includes('as a draft'),
    )).toBe(false);
    expect(state.pushed).toEqual([]);
  });

  it('fails closed for photo reading when plan access is unknown', async () => {
    await act(async () => root.render(
      <MenuImportScreen
        visionEnabled
        role="owner"
        canSaveDraft={false}
        planAccessUnknown
      />,
    ));

    expect(host.querySelector('[data-photo-panel]')?.getAttribute('data-can-write')).toBe('false');
    expect(host.querySelector('[data-brand-review]')?.getAttribute('data-can-read')).toBe('false');
    expect(host.querySelector('[data-brand-review]')?.getAttribute('data-read-only-message'))
      .toContain('could not confirm this account’s plan access');
    expect(host.textContent).toContain('Plan access unavailable');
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

  it.each([
    ['empty dish name', 'name', '1 need a name'],
    ['invalid paise price', 'price', '1 need a price'],
  ] as const)('blocks a draft with an %s', async (_label, invalidDraft, notice) => {
    state.invalidDraft = invalidDraft;
    await act(async () => root.render(<MenuImportScreen visionEnabled role="owner" />));
    await click(host.querySelector('[data-testid="photo-read"]'));

    const save = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('as a draft'),
    ) as HTMLButtonElement | undefined;
    expect(save?.disabled).toBe(true);
    expect(host.textContent).toContain(notice);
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
    expect(decodeURIComponent(handoff)).toContain('may not have copied');
    expect(handoff).toContain('menu=m-imported');
    expect(state.attachCalls).toBe(1);
  });

  it('does not claim nothing changed when the save Server Action rejects', async () => {
    state.pairThrows = true;
    await act(async () => root.render(<MenuImportScreen visionEnabled role="owner" />));
    await click(host.querySelector('[data-testid="photo-read"]'));

    const save = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('as a draft'),
    );
    await click(save ?? null);
    await act(async () => {});

    expect(host.textContent).toContain('could not confirm whether the menu and brand draft were saved');
    expect(host.textContent).toContain('Check the menu board before retrying');
    expect(host.textContent).not.toContain('nothing was changed');
    expect(state.pushed).toEqual([]);
  });

  it('continues to the saved draft when a photo Server Action rejects', async () => {
    state.pairOk = true;
    state.attachThrows = true;
    await act(async () => root.render(<MenuImportScreen visionEnabled role="owner" />));
    await click(host.querySelector('[data-testid="photo-read"]'));

    const save = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('as a draft'),
    );
    await click(save ?? null);
    await act(async () => {});

    const handoff = state.pushed.at(-1) ?? '';
    expect(decodeURIComponent(handoff)).toContain('may not have copied');
    expect(handoff).toContain('menu=m-imported');
    expect(decodeURIComponent(handoff)).not.toContain('nothing was changed');
  });

  it('uploads many dish photos in bounded Server Action batches', async () => {
    state.pairOk = true;
    state.cropCount = 9;
    await act(async () => root.render(<MenuImportScreen visionEnabled role="owner" />));
    await click(host.querySelector('[data-testid="photo-read"]'));

    const save = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('as a draft'),
    );
    await click(save ?? null);
    await act(async () => {});

    expect(state.attachCalls).toBe(3);
    expect(state.pushed.at(-1)).toContain('menu=m-imported');
  });
});
