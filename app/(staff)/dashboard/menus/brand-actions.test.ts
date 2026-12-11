import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
  response: null as unknown,
  validateBrandCapture: vi.fn(),
  extractBrandFromImage: vi.fn(),
  validatePdfPageCount: vi.fn(),
  from: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  select: vi.fn(),
  createImportedMenuAction: vi.fn(),
  getDraftForMenu: vi.fn(),
  publishPair: vi.fn(),
  sanitiseBrandDraft: vi.fn(),
  upsertBrandDraft: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: (path: string) => mocks.revalidatePath(path) }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    mocks.redirect(path);
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
}));
vi.mock('@/app/(staff)/dashboard/menus/import-actions', () => ({
  createImportedMenuAction: mocks.createImportedMenuAction,
}));
vi.mock('@/lib/ai/brand-vision', () => ({
  extractBrandFromImage: mocks.extractBrandFromImage,
  validateBrandCapture: mocks.validateBrandCapture,
}));
vi.mock('@/lib/ai/pdf-pages', () => ({ validatePdfPageCount: mocks.validatePdfPageCount }));
vi.mock('@/lib/branding/brand-data', () => ({
  getDraftForMenu: mocks.getDraftForMenu,
  publishPair: mocks.publishPair,
  recordBrandAsset: vi.fn(),
  rollbackLastPublish: vi.fn(),
  upsertBrandDraft: mocks.upsertBrandDraft,
}));
vi.mock('@/lib/branding/draft', () => ({ sanitiseBrandDraft: mocks.sanitiseBrandDraft }));
vi.mock('@/lib/branding/designs', () => ({ designCandidates: vi.fn(() => []) }));
vi.mock('@/lib/branding/theme', () => ({ parseTheme: vi.fn() }));
vi.mock('@/lib/branding/uploads', () => ({
  prepareAsset: vi.fn(),
  assetObjectPath: vi.fn(),
}));
vi.mock('@/lib/storage/assets', () => ({ publicAssetUrl: vi.fn() }));

import {
  createImportPairAction,
  extractBrandFromPhotoAction,
  publishImportAction,
  updateAnnouncementAction,
  updateOrderingStatusAction,
} from './brand-actions';

function staff(
  role: 'owner' | 'manager' | 'cashier' | 'kitchen' = 'owner',
  entitlement: { features: string[] } | null = { features: ['import'] },
  restaurantId = 'restaurant-1',
) {
  mocks.staff.result = {
    ok: true,
    context: {
      role,
      restaurantId,
      entitlement,
      supabase: { from: mocks.from },
    },
  };
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function redirectOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('redirect:')) return message.slice('redirect:'.length);
    throw error;
  }
  throw new Error('the action returned instead of redirecting');
}

function resultUrl(path: string) {
  return new URL(path, 'https://autodine.test');
}

function cleanupFrom(failCategoryRead = false) {
  return vi.fn((table: string) => {
    let operation: 'select' | 'delete' = 'select';
    const builder: Record<string, unknown> = {};
    builder.select = vi.fn(() => builder);
    builder.eq = vi.fn(() => builder);
    builder.in = vi.fn(() => builder);
    builder.delete = vi.fn(() => {
      operation = 'delete';
      return builder;
    });
    builder.maybeSingle = vi.fn(async () => ({
      data: table === 'menus' && operation === 'delete' ? { id: 'menu-new' } : null,
      error: null,
    }));
    (builder as { then?: unknown }).then = (
      resolve?: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => {
      const result = table === 'categories' && operation === 'select'
        ? failCategoryRead
          ? { data: null, error: { message: 'section read failed' } }
          : { data: [{ id: 'category-1' }], error: null }
        : { data: [], error: null };
      return Promise.resolve(result).then(resolve, reject);
    };
    return builder;
  });
}

beforeEach(() => {
  mocks.validateBrandCapture.mockReset();
  mocks.extractBrandFromImage.mockReset();
  mocks.validatePdfPageCount.mockReset();
  mocks.from.mockReset();
  mocks.update.mockReset();
  mocks.eq.mockReset();
  mocks.select.mockReset();
  mocks.createImportedMenuAction.mockReset();
  mocks.getDraftForMenu.mockReset();
  mocks.sanitiseBrandDraft.mockReset().mockImplementation((draft: unknown) => draft);
  mocks.upsertBrandDraft.mockReset();
  mocks.publishPair.mockReset().mockResolvedValue({ ok: true, value: { already: false } });
  mocks.redirect.mockReset();
  mocks.revalidatePath.mockReset();
  mocks.response = { data: [{ id: 'restaurant-1' }], error: null };

  const query = {
    update: mocks.update,
    eq: mocks.eq,
    select: mocks.select,
  };
  mocks.from.mockReturnValue(query);
  mocks.update.mockReturnValue(query);
  mocks.eq.mockReturnValue(query);
  mocks.select.mockImplementation(() => Promise.resolve(mocks.response));
  staff();
});

describe('import pair creation', () => {
  const importId = '11111111-2222-4333-8444-555555555555';
  const payload = {
    menu: { importId, categories: [] },
    brand: { importId, theme: { colors: { primary: '#7a2e1b' } } },
  };

  it('removes the menu it just created if saving the brand half fails', async () => {
    mocks.createImportedMenuAction.mockResolvedValue({ ok: true, menuId: 'menu-new', items: 2 });
    mocks.upsertBrandDraft.mockResolvedValue({ ok: false, error: 'Could not create the brand draft.' });
    mocks.from.mockImplementation(cleanupFrom());

    await expect(createImportPairAction(payload)).resolves.toEqual({
      ok: false,
      error: 'Could not create the brand draft.',
    });
    expect(mocks.from).toHaveBeenCalledWith('categories');
    expect(mocks.from).toHaveBeenCalledWith('items');
    expect(mocks.from).toHaveBeenCalledWith('menus');
  });

  it('never removes an existing idempotent menu when the brand retry fails', async () => {
    mocks.createImportedMenuAction.mockResolvedValue({
      ok: true,
      menuId: 'menu-winner',
      items: 2,
      existing: true,
    });
    mocks.upsertBrandDraft.mockResolvedValue({ ok: false, error: 'Could not update the brand draft.' });

    await expect(createImportPairAction(payload)).resolves.toEqual({
      ok: false,
      error: 'Could not update the brand draft.',
    });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('reports when rollback cannot be confirmed, rather than claiming the pair was removed', async () => {
    mocks.createImportedMenuAction.mockResolvedValue({ ok: true, menuId: 'menu-new', items: 2 });
    mocks.upsertBrandDraft.mockResolvedValue({ ok: false, error: 'Could not create the brand draft.' });
    mocks.from.mockImplementation(cleanupFrom(true));

    await expect(createImportPairAction(payload)).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('menu draft could not be removed'),
    });
    expect(mocks.from).toHaveBeenCalledWith('categories');
    expect(mocks.from).not.toHaveBeenCalledWith('items');
  });

  it('rejects menu and brand drafts with different import identifiers before writing', async () => {
    await expect(createImportPairAction({
      menu: { importId, categories: [] },
      brand: { importId: '22222222-3333-4444-8555-666666666666', theme: { colors: { primary: '#7a2e1b' } } },
    })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('share an import id') });
    expect(mocks.createImportedMenuAction).not.toHaveBeenCalled();
  });
});

describe('brand photo extraction entitlement and upload boundary', () => {
  it('fails closed when the plan is unknown or does not include import', async () => {
    staff('owner', null);
    await expect(extractBrandFromPhotoAction(new FormData())).resolves.toMatchObject({
      ok: false,
      code: 'plan-unknown',
      error: expect.stringContaining('could not confirm'),
    });

    staff('owner', { features: [] });
    await expect(extractBrandFromPhotoAction(new FormData())).resolves.toMatchObject({
      ok: false,
      code: 'not-in-plan',
      error: expect.stringContaining('Professional and Business'),
    });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('rejects image bytes that do not match the claimed type before calling vision', async () => {
    staff('owner', { features: ['import'] }, 'restaurant-image-boundary');
    mocks.validateBrandCapture.mockReturnValue({ ok: true, mimeType: 'image/png' });
    const photo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], 'menu.png', {
      type: 'image/png',
    });
    const data = new FormData();
    data.set('photo', photo);

    await expect(extractBrandFromPhotoAction(data)).resolves.toMatchObject({
      ok: false,
      code: 'bad-file',
      error: expect.stringContaining('contents do not match'),
    });
    expect(mocks.extractBrandFromImage).not.toHaveBeenCalled();
  });

  it('rejects an over-page-limit PDF before calling vision', async () => {
    staff('owner', { features: ['import'] }, 'restaurant-pdf-boundary');
    mocks.validateBrandCapture.mockReturnValue({ ok: true, mimeType: 'application/pdf' });
    mocks.validatePdfPageCount.mockResolvedValue({
      ok: false,
      code: 'too-many-pages',
      reason: 'That PDF has 4 pages. The limit is 3 pages.',
    });
    const pdf = new File(['%PDF-'], 'menu.pdf', { type: 'application/pdf' });
    const data = new FormData();
    data.set('photo', pdf);

    await expect(extractBrandFromPhotoAction(data)).resolves.toMatchObject({
      ok: false,
      code: 'too-many-pages',
    });
    expect(mocks.validatePdfPageCount).toHaveBeenCalledOnce();
    expect(mocks.extractBrandFromImage).not.toHaveBeenCalled();
  });
});

describe('import pair publishing trusts stored review state, not browser flags', () => {
  const checks = { nameConfirmed: true, unresolvedConflicts: 0 };

  it('publishes a linked, reviewed draft even if the stale browser flags say otherwise', async () => {
    mocks.getDraftForMenu.mockResolvedValue({
      ok: true,
      value: { id: 'brand-1', draft: { name: null, nameConfirmed: true, conflicts: [] } },
    });

    await expect(
      publishImportAction('menu-1', 'brand-1', { nameConfirmed: false, unresolvedConflicts: 4 }),
    ).resolves.toEqual({ ok: true, already: false });
    expect(mocks.getDraftForMenu).toHaveBeenCalledWith('menu-1');
    expect(mocks.publishPair).toHaveBeenCalledWith('menu-1', 'brand-1');
  });

  it('returns the database idempotent result when a prior publish already changed status', async () => {
    mocks.getDraftForMenu.mockResolvedValue({ ok: true, value: null });
    mocks.publishPair.mockResolvedValue({ ok: true, value: { already: true } });

    await expect(publishImportAction('menu-1', 'brand-1', checks)).resolves.toEqual({
      ok: true,
      already: true,
    });
    expect(mocks.publishPair).toHaveBeenCalledWith('menu-1', 'brand-1');
  });

  it('blocks an unconfirmed name even when the saved name is null and the browser claims it is confirmed', async () => {
    mocks.getDraftForMenu.mockResolvedValue({
      ok: true,
      value: { id: 'brand-1', draft: { name: null, nameConfirmed: false, conflicts: [] } },
    });

    await expect(publishImportAction('menu-1', 'brand-1', checks)).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('Confirm the restaurant name'),
    });
    expect(mocks.publishPair).not.toHaveBeenCalled();
  });

  it('blocks stored conflicts, a mismatched profile, and a failed draft lookup', async () => {
    mocks.getDraftForMenu.mockResolvedValueOnce({
      ok: true,
      value: { id: 'brand-1', draft: { name: 'Old Name', nameConfirmed: true, conflicts: [{ field: 'logo' }] } },
    });
    await expect(publishImportAction('menu-1', 'brand-1', checks)).resolves.toMatchObject({ ok: false });
    expect(mocks.publishPair).not.toHaveBeenCalled();

    mocks.getDraftForMenu.mockResolvedValueOnce({
      ok: true,
      value: { id: 'other-profile', draft: { name: null, nameConfirmed: true, conflicts: [] } },
    });
    await expect(publishImportAction('menu-1', 'brand-1', checks)).resolves.toMatchObject({ ok: false });
    expect(mocks.publishPair).not.toHaveBeenCalled();

    mocks.getDraftForMenu.mockResolvedValueOnce({ ok: false, error: 'lookup failed' });
    await expect(publishImportAction('menu-1', 'brand-1', checks)).resolves.toEqual({
      ok: false,
      error: 'lookup failed',
    });
    expect(mocks.publishPair).not.toHaveBeenCalled();
  });
});

describe('restaurant settings actions report only confirmed writes', () => {
  it('confirms an announcement only after the restaurant row was updated', async () => {
    const url = await redirectOf(() => updateAnnouncementAction(form({ text: '  Kitchen   closes at 10  ', on: 'on' })));

    expect(resultUrl(url).searchParams.get('notice')).toBe('The announcement is on the guest menu now.');
    expect(resultUrl(url).searchParams.has('error')).toBe(false);
    expect(mocks.from).toHaveBeenCalledWith('restaurants');
    expect(mocks.update).toHaveBeenCalledWith({ announcement_text: 'Kitchen closes at 10', announcement_on: true });
    expect(mocks.eq).toHaveBeenCalledWith('id', 'restaurant-1');
    expect(mocks.select).toHaveBeenCalledWith('id');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/menu');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/dashboard/branding');
  });

  it('does not report success or revalidate when RLS matches no announcement row', async () => {
    mocks.response = { data: [], error: null };

    const url = await redirectOf(() => updateAnnouncementAction(form({ text: 'Closed for lunch', on: 'on' })));

    expect(resultUrl(url).searchParams.get('error')).toBe('Could not save the announcement. Nothing was changed.');
    expect(resultUrl(url).searchParams.has('notice')).toBe(false);
    expect(mocks.select).toHaveBeenCalledWith('id');
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('confirms an ordering-status change only after the restaurant row was updated', async () => {
    const url = await redirectOf(() => updateOrderingStatusAction(form({ open: 'closed' })));

    expect(resultUrl(url).searchParams.get('notice')).toContain('Your storefront is closed.');
    expect(resultUrl(url).searchParams.has('error')).toBe(false);
    expect(mocks.update).toHaveBeenCalledWith({ is_active: false });
    expect(mocks.eq).toHaveBeenCalledWith('id', 'restaurant-1');
    expect(mocks.select).toHaveBeenCalledWith('id');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/menu');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/dashboard/branding');
  });

  it('does not claim the storefront changed when RLS matches no restaurant row', async () => {
    mocks.response = { data: [], error: null };

    const url = await redirectOf(() => updateOrderingStatusAction(form({ open: 'closed' })));

    expect(resultUrl(url).searchParams.get('error')).toBe('Could not save the ordering status. Nothing was changed.');
    expect(resultUrl(url).searchParams.has('notice')).toBe(false);
    expect(mocks.select).toHaveBeenCalledWith('id');
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('allows a Manager to use both role-gated restaurant settings actions', async () => {
    staff('manager');

    const announcementUrl = await redirectOf(() => updateAnnouncementAction(form({ text: 'Notice', on: 'on' })));
    expect(resultUrl(announcementUrl).searchParams.get('notice')).toBe('The announcement is on the guest menu now.');

    const orderingUrl = await redirectOf(() => updateOrderingStatusAction(form({ open: 'closed' })));
    expect(resultUrl(orderingUrl).searchParams.get('notice')).toContain('Your storefront is closed.');
    expect(mocks.from).toHaveBeenCalledTimes(2);
  });

  it('does not convert announcement database errors into success', async () => {
    mocks.response = { data: null, error: { message: 'permission denied for table restaurants' } };

    const url = await redirectOf(() => updateAnnouncementAction(form({ text: 'Notice', on: 'on' })));

    expect(resultUrl(url).searchParams.get('error')).toContain('Could not save the announcement');
    expect(resultUrl(url).searchParams.has('notice')).toBe(false);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('does not convert storefront database errors into success', async () => {
    mocks.response = { data: null, error: { message: 'permission denied for table restaurants' } };

    const url = await redirectOf(() => updateOrderingStatusAction(form({ open: 'closed' })));

    expect(resultUrl(url).searchParams.get('error')).toContain('Could not save the ordering status');
    expect(resultUrl(url).searchParams.has('notice')).toBe(false);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('blocks an operational staff role before sending either write', async () => {
    staff('cashier');

    const announcementUrl = await redirectOf(() => updateAnnouncementAction(form({ text: 'Notice', on: 'on' })));
    expect(resultUrl(announcementUrl).searchParams.get('error')).toMatch(/owner or manager/i);

    const orderingUrl = await redirectOf(() => updateOrderingStatusAction(form({ open: 'closed' })));
    expect(resultUrl(orderingUrl).searchParams.get('error')).toMatch(/owner or manager/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
