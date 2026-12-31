// A scanner works like a keyboard: it types the barcode, then presses Enter.
// Gives the barcode, or null when the text is a name that a person typed.
export function scannedCode(text: string): string | null {
  const code = text.trim().replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) % 16));
  return /^[0-9A-Za-z-]{3,64}$/.test(code) && /\d/.test(code) ? code : null;
}
