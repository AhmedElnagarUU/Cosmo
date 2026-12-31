import { chromium, type Browser } from 'playwright-core';
import { AppError } from './errors';

// Turns a page made by our own code into a PDF, with a real browser: it writes Arabic correctly (C-115).
// Scripts are off and the page cannot reach the network, so a name saved by a customer can do nothing here.

const IDLE_MS = 60_000;
const TIMEOUT_MS = 20_000;
// Pages open at the same moment. The others wait, so many taps never fill the memory.
const AT_ONCE = 2;
const MAX_WAITING = 20;

let browser: Promise<Browser> | null = null;
let idle: NodeJS.Timeout | undefined;
let open = 0;
const waiting: Array<() => void> = [];

const unavailable = () =>
  new AppError(503, 'SERVER_ERROR', { en: 'The PDF cannot be made now. Use "Print" and choose "Save as PDF"', ar: 'لا يمكن إنشاء ملف PDF الآن. اضغط "طباعة" ثم اختر "حفظ بتنسيق PDF"' });

// CHROMIUM_PATH on a server. Without it: Chrome or Edge of this computer, or the browser of the e2e tests.
async function launch(): Promise<Browser> {
  const path = process.env.CHROMIUM_PATH;
  const choices = path ? [{ executablePath: path }] : [{ channel: 'chrome' }, { channel: 'msedge' }, {}];
  let last: unknown;
  for (const c of choices) {
    try {
      return await chromium.launch({ ...c, timeout: TIMEOUT_MS });
    } catch (e) {
      last = e;
    }
  }
  console.error('No browser for PDF files. Set CHROMIUM_PATH.', last instanceof Error ? last.message.split('\n')[0] : last);
  throw unavailable();
}

function running(): Promise<Browser> {
  if (browser) return browser;
  const mine = launch();
  browser = mine;
  const forget = () => {
    if (browser === mine) browser = null;
  };
  mine.then((b) => b.on('disconnected', forget), forget);
  return mine;
}

export async function closePdf() {
  clearTimeout(idle);
  const b = browser;
  browser = null;
  await b?.then((x) => x.close()).catch(() => {});
}

export async function htmlToPdf(html: string, footer: string): Promise<Buffer> {
  if (open < AT_ONCE) open++;
  else if (waiting.length >= MAX_WAITING) throw unavailable();
  // The one who finishes gives its place, so "open" does not change
  else await new Promise<void>((next) => waiting.push(next));
  clearTimeout(idle);
  try {
    const b = await running();
    const context = await b.newContext({ javaScriptEnabled: false, offline: true });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(TIMEOUT_MS);
      await page.setContent(html, { waitUntil: 'load' });
      return await page.pdf({
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: footer,
        margin: { top: '12mm', bottom: '16mm', left: '12mm', right: '12mm' },
      });
    } finally {
      await context.close().catch(() => {});
    }
  } catch (e) {
    if (e instanceof AppError) throw e;
    console.error(e);
    throw unavailable();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else if (--open === 0) {
      idle = setTimeout(() => void closePdf(), IDLE_MS);
      idle.unref();
    }
  }
}
