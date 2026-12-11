// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhotoImportPanel, type PhotoDraft } from './PhotoImportPanel';

const mocks = vi.hoisted(() => ({
  extract: vi.fn(),
  upload: vi.fn(),
}));

vi.mock('@/app/(staff)/dashboard/menus/import-actions', () => ({
  extractMenuFromPhotoAction: mocks.extract,
}));
vi.mock('@/app/(staff)/dashboard/menus/brand-actions', () => ({
  uploadBrandAssetAction: mocks.upload,
}));

class TestFormData {
  private readonly values = new Map<string, unknown>();
  set(key: string, value: unknown) {
    this.values.set(key, value);
  }
  get(key: string) {
    return this.values.get(key) ?? null;
  }
}

const IMAGE_PREVIEW = {
  ok: true as const,
  draft: {
    model: 'test reader',
    notes: [],
    itemCount: 2,
    flaggedCount: 0,
    categories: [
      {
        name: 'Starters',
        items: [
          { name: 'Paneer Tikka', pricePaise: 12050, isVeg: true, flags: [], photo: null },
          { name: 'Dal Fry', pricePaise: 25000, isVeg: true, flags: [], photo: null },
        ],
      },
    ],
  },
};

const ONE_DISH_PREVIEW = {
  ok: true as const,
  draft: {
    model: 'test reader',
    notes: [],
    itemCount: 1,
    flaggedCount: 0,
    categories: [
      {
        name: 'Starters',
        items: [{ name: 'Paneer Tikka', pricePaise: 12050, isVeg: true, flags: [], photo: null }],
      },
    ],
  },
};

let root: Root;
let host: HTMLDivElement;
let lastDraft: PhotoDraft | null = null;
const onDraftChange = (draft: PhotoDraft | null) => {
  lastDraft = draft;
};

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('FormData', TestFormData);
  vi.stubGlobal(
    'URL',
    Object.assign(class TestURL extends URL {}, {
      createObjectURL: vi.fn((file: File) => `blob:${file.name}`),
      revokeObjectURL: vi.fn(),
    }),
  );
  mocks.extract.mockReset().mockImplementation(async (data: TestFormData) => {
    const file = data.get('photo') as File;
    return file.name === 'first.jpg' ? IMAGE_PREVIEW : ONE_DISH_PREVIEW;
  });
  mocks.upload.mockReset().mockResolvedValue({ ok: true, asset: { id: 'asset-1', url: '', kind: 'menu-photo' } });
  lastDraft = null;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function mount() {
  await act(async () => root.render(<PhotoImportPanel canWrite onDraftChange={onDraftChange} />));
}

async function chooseFile(file: File) {
  const input = host.querySelector('input[type="file"]');
  expect(input).not.toBeNull();
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: { 0: file, length: 1, item: () => file },
  });
  await act(async () => input?.dispatchEvent(new Event('change', { bubbles: true })));
}

async function clickButton(label: string) {
  const button = Array.from(host.querySelectorAll('button')).find((item) => item.textContent?.trim() === label);
  expect(button, `button ${label}`).toBeDefined();
  await act(async () => (button as HTMLButtonElement).click());
}

async function readCurrentFile() {
  await clickButton('Read this menu');
}

function editInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  return act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('PhotoImportPanel review state', () => {
  it('clears positional removals when a replacement photo is read', async () => {
    await mount();
    await chooseFile(new File(['old'], 'first.jpg', { type: 'image/jpeg' }));
    await readCurrentFile();

    expect(lastDraft?.payload.categories[0]?.items.map((item) => item.name)).toEqual([
      'Paneer Tikka',
      'Dal Fry',
    ]);
    await clickButton('Remove');
    expect(lastDraft?.payload.categories[0]?.items.map((item) => item.name)).toEqual(['Dal Fry']);

    await chooseFile(new File(['new'], 'replacement.jpg', { type: 'image/jpeg' }));
    expect(lastDraft).toBeNull();
    await readCurrentFile();

    expect(lastDraft?.payload.categories[0]?.items.map((item) => item.name)).toEqual(['Paneer Tikka']);
    expect(lastDraft?.payload.categories[0]?.items[0]?.pricePaise).toBe(12050);
  });

  it('preserves exact paise and shows malformed prices and empty names as blocking review issues', async () => {
    await mount();
    await chooseFile(new File(['menu'], 'replacement.jpg', { type: 'image/jpeg' }));
    await readCurrentFile();

    const price = host.querySelector<HTMLInputElement>('input[aria-label="Price for Paneer Tikka"]');
    const name = host.querySelector<HTMLInputElement>('input[aria-label="Dish name for Paneer Tikka"]');
    expect(price?.value).toBe('120.5');
    expect(lastDraft?.payload.categories[0]?.items[0]?.pricePaise).toBe(12050);

    await editInput(price!, '-50');
    await editInput(name!, '');

    expect(lastDraft?.payload.categories[0]?.items[0]).toMatchObject({ name: '', pricePaise: 0 });
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Price for item 1"]')?.getAttribute('aria-invalid')).toBe('true');
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Dish name for item 1"]')?.getAttribute('aria-invalid')).toBe('true');
    expect(host.textContent).toContain('Enter a valid price');
    expect(host.textContent).toContain('Add a dish name');
  });
});
