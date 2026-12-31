// The only place that talks to the speech-to-text service (C-121).
// Callers never talk to SpeechClient directly. They use transcribe in ./ai, which checks and counts the cost.

export interface SpeechFile {
  mediaType: 'audio/webm' | 'audio/mp4' | 'audio/ogg';
  data: string;
}

export interface SpeechClient {
  model: string;
  // keyterms: names the service should expect to hear. seconds is null when the service does not say.
  transcribe(q: { file: SpeechFile; keyterms: string[] }): Promise<{ text: string; seconds: number | null }>;
}

// status is set when the service refused the request. It never holds what was sent or answered.
export class SpeechError extends Error {
  constructor(public status?: number) {
    super('speech service error');
    this.name = 'SpeechError';
  }
}

const TIMEOUT_MS = 30_000;
const EXTENSION = { 'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/ogg': 'ogg' } as const;

export function createSpeechClient(apiKey: string, baseUrl = 'https://api.elevenlabs.io', timeoutMs = TIMEOUT_MS): SpeechClient {
  const model = 'scribe_v2';
  return {
    model,
    async transcribe({ file, keyterms }) {
      const form = new FormData();
      form.append('model_id', model);
      form.append('file', new Blob([Buffer.from(file.data, 'base64')], { type: file.mediaType }), `recording.${EXTENSION[file.mediaType]}`);
      form.append('language_code', 'ar');
      form.append('tag_audio_events', 'false');
      form.append('diarize', 'false');
      form.append('timestamps_granularity', 'none');
      form.append('no_verbatim', 'true');
      for (const k of keyterms) form.append('keyterms', k);

      const res = await fetch(`${baseUrl}/v1/speech-to-text`, {
        method: 'POST',
        headers: { 'xi-api-key': apiKey },
        body: form,
        // The key must never follow a redirect to another address
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        throw new SpeechError(res.status);
      }
      const body = (await res.json().catch(() => null)) as { text?: unknown; audio_duration_secs?: unknown } | null;
      // Answered, but not with a text: it may be billed, so it has no status
      if (typeof body?.text !== 'string') throw new SpeechError();
      const seconds = body.audio_duration_secs;
      return { text: body.text, seconds: typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 ? seconds : null };
    },
  };
}

// A-42: US dollars for one hour of sound
const PRICE_PER_HOUR = 0.22;

// Keyterms add 20%. With more than 100 of them, at least 20 seconds are billed.
export function speechCostUsd(seconds: number, keytermCount: number): number {
  const billed = keytermCount > 100 ? Math.max(20, seconds) : seconds;
  return (billed / 3600) * PRICE_PER_HOUR * (keytermCount > 0 ? 1.2 : 1);
}
