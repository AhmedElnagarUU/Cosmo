import { config } from './config';

// Tells the developer about a problem, by sending a short text to ALERT_URL (for example a topic on ntfy.sh).
// It goes to another company, so it never has a name, a number, or an amount. Without the address it does nothing.
export async function sendAlert(text: string): Promise<void> {
  if (!config.alertUrl) return;
  try {
    const r = await fetch(config.alertUrl, { method: 'POST', body: text, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) console.error(`Alert not sent: ${r.status}`);
  } catch (e) {
    console.error('Alert not sent', e instanceof Error ? e.message : e);
  }
}
