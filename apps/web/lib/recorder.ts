// Recording in the browser, for ordering by voice (C-121). The recording stays in memory only.

export const RECORD_MAX_SECONDS = 120;

// The first one the browser can make
const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];

export interface AudioFile {
  mediaType: string;
  data: string;
}

// null: this browser cannot record, or the page is not on HTTPS
export function recordingType(): string | null {
  if (typeof window === 'undefined' || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return null;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

export type MicrophoneProblem = 'denied' | 'missing' | 'failed';
export function microphoneProblem(e: unknown): MicrophoneProblem {
  const name = (e as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  return 'failed';
}

export function audioFile(blob: Blob, type: string): Promise<AudioFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    // The data is after the last comma. The server wants the type without ";codecs=…".
    reader.onload = () => resolve({ mediaType: type.split(';')[0]!, data: String(reader.result).slice(String(reader.result).lastIndexOf(',') + 1) });
    reader.readAsDataURL(blob);
  });
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
