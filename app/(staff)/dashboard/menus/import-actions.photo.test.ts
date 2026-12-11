import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staffResult: null as unknown,
  extract: vi.fn(),
  validatePdf: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ set: vi.fn() }) }));
vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staffResult),
}));
vi.mock('@/lib/ai/menu-vision', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/menu-vision')>();
  return {
    ...actual,
    visionConfigured: () => true,
    extractMenuFromImage: mocks.extract,
  };
});
vi.mock('@/lib/ai/pdf-pages', () => ({ validatePdfPageCount: mocks.validatePdf }));

import { MAX_MENU_PHOTO_BYTES } from '@/lib/ai/menu-vision';
import { extractMenuFromPhotoAction } from './import-actions';

function photoForm(file: File): FormData {
  const form = new FormData();
  form.set('photo', file);
  return form;
}

beforeEach(() => {
  mocks.staffResult = {
    ok: true,
    context: {
      role: 'owner',
      restaurantId: 'restaurant-1',
      entitlement: { features: ['import'] },
    },
  };
  mocks.extract.mockReset().mockResolvedValue({ ok: true, draft: { categories: [] } });
  mocks.validatePdf.mockReset().mockResolvedValue({ ok: true, pageCount: 1 });
});

describe('menu photo upload boundary', () => {
  it('rejects an image whose bytes disagree with its claimed image type before calling vision', async () => {
    const spoofed = new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], 'menu.png', {
      type: 'image/png',
    });

    await expect(extractMenuFromPhotoAction(photoForm(spoofed))).resolves.toMatchObject({
      ok: false,
      code: 'bad-file',
      error: expect.stringContaining('contents do not match'),
    });
    expect(mocks.extract).not.toHaveBeenCalled();
  });

  it('rejects a request over the shared four-MiB cap before reading its bytes', async () => {
    const oversized = new File([new Uint8Array(MAX_MENU_PHOTO_BYTES + 1)], 'menu.jpg', {
      type: 'image/jpeg',
    });

    await expect(extractMenuFromPhotoAction(photoForm(oversized))).resolves.toMatchObject({
      ok: false,
      code: 'too-large',
    });
    expect(mocks.extract).not.toHaveBeenCalled();
  });

  it('stops a PDF over the page limit before calling vision', async () => {
    mocks.validatePdf.mockResolvedValueOnce({
      ok: false,
      code: 'too-many-pages',
      reason: 'That PDF has 4 pages. The limit is 3 pages.',
    });
    const pdf = new File(['%PDF-'], 'menu.pdf', { type: 'application/pdf' });

    await expect(extractMenuFromPhotoAction(photoForm(pdf))).resolves.toMatchObject({
      ok: false,
      code: 'too-many-pages',
    });
    expect(mocks.validatePdf).toHaveBeenCalledOnce();
    expect(mocks.extract).not.toHaveBeenCalled();
  });
});
