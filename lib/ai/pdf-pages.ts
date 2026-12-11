import { PDFDocument } from 'pdf-lib';

/** The reader accepts at most three PDF pages; image uploads always have one. */
export const MAX_MENU_PAGES = 3;

export type PdfPageValidation =
  | { ok: true; pageCount: number }
  | { ok: false; code: 'bad-file' | 'too-many-pages'; reason: string };

/**
 * Parse the PDF page tree before sending the document to a vision provider.
 * The model prompt is guidance, not enforcement: providers may read every page
 * unless the server rejects larger documents first.
 */
export async function validatePdfPageCount(bytes: ArrayBuffer): Promise<PdfPageValidation> {
  try {
    const document = await PDFDocument.load(bytes, { updateMetadata: false });
    const pageCount = document.getPageCount();
    if (pageCount === 0) {
      return { ok: false, code: 'bad-file', reason: 'That PDF has no pages. Choose a readable menu PDF.' };
    }
    if (pageCount > MAX_MENU_PAGES) {
      return {
        ok: false,
        code: 'too-many-pages',
        reason: `That PDF has ${pageCount} pages. The limit is ${MAX_MENU_PAGES} pages; split it and try again.`,
      };
    }
    return { ok: true, pageCount };
  } catch {
    return {
      ok: false,
      code: 'bad-file',
      reason: 'That PDF could not be opened. Save it as a standard, unprotected PDF and try again.',
    };
  }
}
