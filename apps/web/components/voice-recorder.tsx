'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { RECORD_MAX_SECONDS, audioFile, clock, microphoneProblem, recordingType, type AudioFile } from '@/lib/recorder';
import { Icon } from './icon';

type State = 'idle' | 'asking' | 'recording' | 'reading';
interface Running {
  recorder?: MediaRecorder;
  stream?: MediaStream;
  timer?: ReturnType<typeof setInterval>;
  finishing?: boolean;
}
const PROBLEMS = { denied: 'errDenied', missing: 'errMissing', failed: 'errFailed', cannot: 'errCannot' } as const;

// One button: record, then "I finished". At the limit it stops by itself and is read (C-121).
// onRecorded handles its own errors. onBusy: the screen blocks what would throw the recording away.
export function VoiceRecorder({ label, disabled = false, primary = false, onBusy, onRecorded }: { label: string; disabled?: boolean; primary?: boolean; onBusy?: (busy: boolean) => void; onRecorded: (file: AudioFile) => Promise<void> }) {
  const t = useTranslations('voice');
  const tApp = useTranslations('app');
  const [state, setState] = useState<State>('idle');
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null);
  // The recording that is running now. Refs, so two quick taps are seen as one.
  const current = useRef<Running | null>(null);
  // The newest callbacks, because a recording ends long after it started
  const callbacks = useRef({ onBusy, onRecorded });
  callbacks.current = { onBusy, onRecorded };

  const release = useCallback(() => {
    const c = current.current;
    current.current = null;
    if (!c) return;
    clearInterval(c.timer);
    if (c.recorder && c.recorder.state !== 'inactive') c.recorder.stop();
    c.stream?.getTracks().forEach((track) => track.stop());
  }, []);
  const end = useCallback((failed: keyof typeof PROBLEMS | null = null) => {
    release();
    setProblem(failed);
    setState('idle');
    callbacks.current.onBusy?.(false);
  }, [release]);
  // Leaving the screen gives the microphone back and sends nothing
  useEffect(() => release, [release]);

  async function start() {
    if (current.current || state !== 'idle') return;
    const type = recordingType();
    if (!type) return setProblem('cannot');
    const c: Running = {};
    current.current = c;
    setProblem(null);
    setState('asking');
    callbacks.current.onBusy?.(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Cancelled, or the screen was left, while the browser was asking
      if (current.current !== c) return stream.getTracks().forEach((track) => track.stop());
      c.stream = stream;
      const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32_000 });
      c.recorder = recorder;
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      recorder.onerror = () => {
        if (current.current === c) end('failed');
      };
      recorder.onstop = () => {
        // Cancelled: nothing is sent
        if (current.current !== c) return;
        void send(new Blob(parts, { type }), type);
      };
      recorder.start();
      const from = Date.now();
      setSeconds(0);
      setState('recording');
      c.timer = setInterval(() => {
        const passed = Math.floor((Date.now() - from) / 1000);
        setSeconds(Math.min(passed, RECORD_MAX_SECONDS));
        if (passed >= RECORD_MAX_SECONDS) finish();
      }, 250);
    } catch (e) {
      if (current.current === c) end(c.stream ? 'failed' : microphoneProblem(e));
    }
  }

  function finish() {
    const c = current.current;
    if (!c?.recorder || c.finishing) return;
    c.finishing = true;
    clearInterval(c.timer);
    setState('reading');
    if (c.recorder.state !== 'inactive') c.recorder.stop();
    c.stream?.getTracks().forEach((track) => track.stop());
  }

  async function send(blob: Blob, type: string) {
    // The browser can also stop a recording by itself
    finish();
    try {
      if (!blob.size) return end('failed');
      await callbacks.current.onRecorded(await audioFile(blob, type));
      end();
    } catch {
      end('failed');
    }
  }

  return (
    <div className="space-y-3">
      {state === 'idle' && (
        <button type="button" className={`btn min-h-14 w-full ${primary ? 'btn-primary' : 'btn-secondary'}`} disabled={disabled} onClick={() => void start()}>
          <Icon name="mic" size={22} /> {label}
        </button>
      )}
      {state !== 'idle' && (
        <div className="flex items-center justify-center gap-3 rounded-2xl bg-[var(--soft-blue)] p-3 text-center font-medium">
          {state === 'recording' && <span aria-hidden className="h-3 w-3 shrink-0 animate-pulse rounded-full bg-red-600" />}
          <p role="status">{t(state)}</p>
          {state === 'recording' && (
            <span className="tabular-nums" dir="ltr">
              {clock(seconds)} / {clock(RECORD_MAX_SECONDS)}
            </span>
          )}
        </div>
      )}
      {(state === 'asking' || state === 'recording') && (
        <div className="flex flex-wrap gap-2">
          {state === 'recording' && (
            <button type="button" className="btn btn-primary min-h-14 flex-[2]" onClick={finish}>
              <Icon name="check" size={22} /> {t('finish')}
            </button>
          )}
          <button type="button" className="btn btn-secondary min-h-14 flex-1" onClick={() => end()}>
            {tApp('cancel')}
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {t(PROBLEMS[problem])}
        </p>
      )}
    </div>
  );
}
