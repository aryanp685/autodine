// @vitest-environment jsdom
import { act, Profiler } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MenuImportScreen } from './MenuImportScreen';

/**
 * The import screen must settle.
 *
 * The readers (photo and text) report their draft to this screen through an
 * effect that depends on the `onDraftChange` prop. When the screen handed them
 * a callback built inline, that prop was a new function on every render, so
 * each render re-fired the effect, the effect wrote a draft back into state,
 * and the screen rendered again -- forever. On a real machine that read as a
 * screen that "hangs": it never stopped working, so a tap on another screen
 * had no idle frame to land in and nothing opened.
 *
 * This renders the real screen with the real readers (only the server actions
 * are stubbed) and counts committed renders. A loop counts in the thousands; a
 * settled screen counts a handful.
 */

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/dashboard/menus/import',
}));

vi.mock('@/app/(staff)/dashboard/menus/import-actions', () => ({
  attachImportPhotosAction: async () => ({ ok: true, attached: 0, skipped: 0, skippedNames: [] }),
  previewTextMenuImportAction: async () => ({ ok: false, error: 'not read here' }),
  extractMenuFromPhotoAction: async () => ({ ok: false, error: 'not read here' }),
}));

vi.mock('@/app/(staff)/dashboard/menus/brand-actions', () => ({
  createImportPairAction: async () => ({ ok: false, error: 'nope' }),
  extractBrandFromPhotoAction: async () => ({ ok: false }),
  uploadBrandAssetAction: async () => ({ ok: false }),
}));

vi.mock('@/lib/import/crop', () => ({
  cropFromImage: async () => ({ dataUrl: 'data:image/jpeg;base64,AAAA' }),
}));

let root: Root;
let host: HTMLDivElement;
let renders = 0;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  renders = 0;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('MenuImportScreen', () => {
  it('stops rendering once the screen is up', async () => {
    await act(async () => {
      root.render(
        <Profiler id="import" onRender={() => { renders += 1; }}>
          <MenuImportScreen role="owner" visionEnabled />
        </Profiler>,
      );
    });

    // Settle whatever the readers schedule on mount.
    for (let i = 0; i < 5; i += 1) await act(async () => {});

    expect(host.querySelector('[data-photo-import]')).not.toBeNull();
    // A loop blows past this in a couple of ticks; a settling screen never does.
    expect(renders).toBeLessThan(30);
  });
});
