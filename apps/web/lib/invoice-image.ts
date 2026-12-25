'use client';

// Makes a photo of an invoice smaller on the device, so it travels fast and small print stays readable.
// A PDF is sent as it is. Nothing is kept: the file goes to the backend once (C-96).

const LONGEST_SIDE = 2500;
const MAX_BYTES = 6 * 1024 * 1024;

export interface InvoiceFile {
  mediaType: 'image/jpeg' | 'application/pdf';
  data: string;
}

export class InvoiceFileError extends Error {
  constructor(public reason: 'wrongType' | 'tooLarge' | 'cannotOpen') {
    super(reason);
  }
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new InvoiceFileError('cannotOpen'));
    reader.readAsDataURL(blob);
  });
}

// An <img> turns a phone photo the right way up by itself, in every browser we support
function openImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve(img);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new InvoiceFileError('cannotOpen'));
    };
    img.src = url;
  });
}

export async function prepareInvoiceFile(file: File): Promise<InvoiceFile> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > MAX_BYTES) throw new InvoiceFileError('tooLarge');
    return { mediaType: 'application/pdf', data: await toBase64(file) };
  }
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) throw new InvoiceFileError('wrongType');

  const img = await openImage(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new InvoiceFileError('cannotOpen');
  // A see-through PNG would become black
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  for (const quality of [0.88, 0.75, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new InvoiceFileError('cannotOpen');
    if (blob.size <= MAX_BYTES) return { mediaType: 'image/jpeg', data: await toBase64(blob) };
  }
  throw new InvoiceFileError('tooLarge');
}
