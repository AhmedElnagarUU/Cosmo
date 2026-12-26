'use client';

// Makes a phone photo smaller before it is sent: quick to upload, cheap to read, and still clear.
// Drawing it again also turns it the right way up and leaves out the place where it was taken.

const LONGEST_SIDE = 2000;

export interface PhotoFile {
  mediaType: 'image/jpeg';
  data: string;
}

async function open(file: File): Promise<{ image: CanvasImageSource; width: number; height: number; close: () => void }> {
  try {
    const b = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { image: b, width: b.width, height: b.height, close: () => b.close() };
  } catch {
    // Some phones open more photo types this way
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  }
}

// Throws when the device cannot open the file as a photo
export async function shrinkPhoto(file: File): Promise<PhotoFile> {
  const photo = await open(file);
  try {
    if (!photo.width || !photo.height) throw new Error('empty photo');
    const scale = Math.min(1, LONGEST_SIDE / Math.max(photo.width, photo.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(photo.width * scale));
    canvas.height = Math.max(1, Math.round(photo.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo.image, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.85);
    const data = url.split(',')[1];
    if (!url.startsWith('data:image/jpeg') || !data) throw new Error('no jpeg');
    return { mediaType: 'image/jpeg', data };
  } finally {
    photo.close();
  }
}
