import { describe, expect, it } from 'vitest';
import { cropFromImage } from './crop';

describe('cropFromImage', () => {
  it('refuses a crop from a later PDF page instead of applying it to an image page', async () => {
    const source = new File(['image'], 'menu.jpg', { type: 'image/jpeg' });
    await expect(
      cropFromImage(source, { page: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }),
    ).resolves.toBeNull();
  });
});
