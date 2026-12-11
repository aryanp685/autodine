import type { PhotoBox } from '@/lib/ai/menu-vision';
import type { Confidence } from '@/lib/ai/brand-vision';

/** A one-page image can be cropped; a PDF or later-page box needs another path. */
export function canCropPrintedLogo(
  file: Pick<File, 'name' | 'type'> | null,
  box: PhotoBox | null | undefined,
  confidence: Confidence | null | undefined,
): boolean {
  return Boolean(
    file &&
      box &&
      box.page === 0 &&
      confidence === 'high' &&
      file.type !== 'application/pdf' &&
      !/\.pdf$/i.test(file.name),
  );
}
