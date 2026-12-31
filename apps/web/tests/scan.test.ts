import { describe, expect, it } from 'vitest';
import { scannedCode } from '../lib/scan';

describe('a barcode from a scanner (STK-09)', () => {
  it('is digits, letters, and "-", with at least one digit', () => {
    expect(scannedCode(' 6221234567890 ')).toBe('6221234567890');
    expect(scannedCode('٦٢٢١٢٣')).toBe('622123');
    expect(scannedCode('AB-12')).toBe('AB-12');
  });
  it('is not a name that a person typed', () => {
    for (const text of ['panadol', 'بنادول', 'panadol 500', '12', '']) expect(scannedCode(text)).toBeNull();
  });
});
