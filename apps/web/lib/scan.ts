// A scanner works like a keyboard: it types the barcode, then presses Enter.
// Gives the barcode, or null when the text is a name that a person typed.
export function scannedCode(text: string): string | null {
  const code = text.trim().replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) % 16));
  return /^[0-9A-Za-z-]{3,64}$/.test(code) && /\d/.test(code) ? code : null;
}

// A short high sound for a right scan, a long low one for a wrong scan. The person often does not look at the screen.
let sound: AudioContext | null = null;
export function beep(ok: boolean) {
  try {
    sound ??= new AudioContext();
    const tone = sound.createOscillator();
    const volume = sound.createGain();
    tone.frequency.value = ok ? 1200 : 220;
    volume.gain.value = 0.15;
    tone.connect(volume).connect(sound.destination);
    tone.start();
    tone.stop(sound.currentTime + (ok ? 0.08 : 0.5));
  } catch {
    // No sound on this device. The words on the screen are enough.
  }
}
