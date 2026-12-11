import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { MAX_MENU_PAGES, validatePdfPageCount } from './pdf-pages';

async function pdfWithPages(count: number): Promise<ArrayBuffer> {
  const document = await PDFDocument.create();
  for (let page = 0; page < count; page += 1) document.addPage();
  const bytes = await document.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe('validatePdfPageCount', () => {
  it('accepts readable one- and three-page PDFs', async () => {
    expect(await validatePdfPageCount(await pdfWithPages(1))).toEqual({ ok: true, pageCount: 1 });
    expect(await validatePdfPageCount(await pdfWithPages(MAX_MENU_PAGES))).toEqual({
      ok: true,
      pageCount: MAX_MENU_PAGES,
    });
  });

  it('refuses a PDF over the advertised page limit', async () => {
    const result = await validatePdfPageCount(await pdfWithPages(MAX_MENU_PAGES + 1));
    expect(result).toMatchObject({ ok: false, code: 'too-many-pages' });
  });

  it('fails clearly for malformed PDFs', async () => {
    const bytes = new TextEncoder().encode('%PDF-not-a-document');
    const result = await validatePdfPageCount(bytes.buffer as ArrayBuffer);
    expect(result).toMatchObject({ ok: false, code: 'bad-file' });
  });
});
