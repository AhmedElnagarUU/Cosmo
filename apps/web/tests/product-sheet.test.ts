import { describe, expect, it } from 'vitest';
import { IMPORT_MAX_FILE_BYTES, IMPORT_MAX_ROWS } from '@cosmo/shared';
import { readSheet } from '@/lib/product-sheet';

// jsdom's File has no arrayBuffer(), so the file is a small stand-in with only what readSheet uses
function file(content: string | Uint8Array, name = 'products.csv', size?: number): File {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  return { name, type: '', size: size ?? bytes.length, arrayBuffer: async () => bytes.slice().buffer } as unknown as File;
}
const rowsOf = async (f: File) => {
  const sheet = await readSheet(f);
  return sheet.read(sheet.sheets[0]!);
};

describe('reading a product sheet', () => {
  it('reads names, keeps the row number of the sheet, and skips empty rows and columns', async () => {
    expect(await rowsOf(file('Name,Price,\nPanadol, 52.50 ,\n,,\n"Nivea, soft",95,\n'))).toEqual({
      headers: ['Name', 'Price'],
      rows: [{ row: 2, cells: ['Panadol', '52.50'] }, { row: 3, cells: ['Nivea, soft', '95'] }],
    });
  });

  it('reads Arabic saved as UTF-8 with a mark, and as old Windows letters', async () => {
    expect((await rowsOf(file('\ufeffالاسم,السعر\nبنادول,5'))).headers).toEqual(['الاسم', 'السعر']);
    // "اسم" and "دواء" as Excel in Arabic writes them
    const old = new Uint8Array([0xc7, 0xd3, 0xe3, 0x0a, 0xcf, 0xe6, 0xc7, 0xc1]);
    expect(await rowsOf(file(old))).toEqual({ headers: ['اسم'], rows: [{ row: 2, cells: ['دواء'] }] });
  });

  it('says what is wrong with a file it cannot use', async () => {
    await expect(rowsOf(file('Name,Price\n'))).rejects.toMatchObject({ code: 'empty' });
    await expect(rowsOf(file('x', 'a.csv', IMPORT_MAX_FILE_BYTES + 1))).rejects.toMatchObject({ code: 'too_big' });
    await expect(rowsOf(file('Name\n' + 'x\n'.repeat(IMPORT_MAX_ROWS + 1)))).rejects.toMatchObject({ code: 'too_many_rows' });
    await expect(rowsOf(file('not a real excel file', 'a.xlsx'))).rejects.toMatchObject({ code: 'unreadable' });
  });
});
