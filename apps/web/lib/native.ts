'use client';

// Printing and saving files. A browser does both by itself. Inside the Android app (apps/mobile)
// the web view cannot, so the app's own plugin, CosmoShellPlugin.java, does it.

interface CosmoShell {
  print(): Promise<void>;
  saveFile(file: { name: string; mimeType: string; data: string }): Promise<void>;
}

function shell(): CosmoShell | undefined {
  return (window as { Capacitor?: { Plugins?: { CosmoShell?: CosmoShell } } }).Capacitor?.Plugins?.CosmoShell;
}

export function printPage() {
  const app = shell();
  if (app) void app.print();
  else window.print();
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function saveBlob(blob: Blob, fileName: string) {
  const app = shell();
  if (app) {
    const mimeType = blob.type.split(';')[0] || 'application/octet-stream';
    await app.saveFile({ name: fileName, mimeType, data: await toBase64(blob) });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
