import { describe, expect, it } from 'vitest';
import { canCropPrintedLogo } from './logo-crop';

describe('canCropPrintedLogo', () => {
  const box = { page: 0, x: 0.1, y: 0.1, w: 0.2, h: 0.2 };

  it('offers a crop only for a high-confidence mark on the first page of an image', () => {
    expect(canCropPrintedLogo({ name: 'menu.jpg', type: 'image/jpeg' }, box, 'high')).toBe(true);
    expect(canCropPrintedLogo({ name: 'menu.png', type: 'image/png' }, box, 'low')).toBe(false);
    expect(canCropPrintedLogo({ name: 'menu.jpg', type: 'image/jpeg' }, { ...box, page: 1 }, 'high')).toBe(false);
  });

  it('never offers a PDF crop, even if its MIME type is missing', () => {
    expect(canCropPrintedLogo({ name: 'menu.pdf', type: '' }, box, 'high')).toBe(false);
    expect(canCropPrintedLogo({ name: 'menu.pdf', type: 'application/pdf' }, box, 'high')).toBe(false);
  });
});
