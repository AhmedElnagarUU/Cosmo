import request from 'supertest';
import type { Express } from 'express';
import type { Box } from '@cosmo/shared';
import { createApp } from '../src/app';
import type { AiAnswer, AiClient, AiQuestion } from '../src/core/ai';
import { createDb, type Db } from '../src/core/db';
import type { SpeechClient } from '../src/core/speech';
import { createWholesaler } from '../src/modules/platform/platform.service';

export const ORIGIN = 'http://localhost:3000';

// The people of a normal wholesaler, and their boxes. Before boxes, these were the five job roles:
// migration 0014 gave everyone these same boxes.
const jobs = {
  sales: ['selling'],
  stock_manager: ['orders', 'preparation', 'stock', 'suppliers', 'returns'],
  delivery_manager: ['delivery_planning'],
  accountant: ['money'],
  delivery: ['my_deliveries'],
} satisfies Record<string, Box[]>;
export type Job = keyof typeof jobs;
export const JOBS: Record<Job, Box[]> & Record<string, Box[]> = jobs;

let counter = 0;
export function uniquePhone(): string {
  counter += 1;
  return '010' + String(Date.now() % 100000).padStart(5, '0').slice(0, 5) + String(counter).padStart(3, '0');
}

export function setup(ai: AiClient | null = null, speech: SpeechClient | null = null) {
  const db: Db = createDb(process.env.DATABASE_URL!);
  const ownerDb: Db = createDb(process.env.MIGRATION_DATABASE_URL!);
  // undefined keeps the platform key of the environment
  const app: Express = createApp(db, ai, undefined, speech);
  return { db, ownerDb, app };
}

// The app itself, or the address of a running one (the browser tests in apps/e2e use that)
export type App = Express | string;

// A logged-in browser: keeps its cookie and always sends our Origin header
export function client(app: App) {
  const agent = request.agent(app);
  const withOrigin = <T extends request.Test>(t: T) => t.set('Origin', ORIGIN).set('Accept-Language', 'en');
  return {
    agent,
    get: (url: string) => withOrigin(agent.get(url)),
    post: (url: string, body?: object) => withOrigin(agent.post(url)).send(body ?? {}),
    patch: (url: string, body?: object) => withOrigin(agent.patch(url)).send(body ?? {}),
    put: (url: string, body?: object) => withOrigin(agent.put(url)).send(body ?? {}),
    del: (url: string) => withOrigin(agent.delete(url)),
  };
}
export type Client = ReturnType<typeof client>;

export const NEW_PASSWORD = 'a-good-password-1';

// Logs in with a temporary password and changes it, like a person on the first day
export async function firstLogin(app: App, loginCode: string, phone: string, temporaryPassword: string) {
  const c = client(app);
  const login = await c.post('/api/v1/auth/login', { loginCode, phone, password: temporaryPassword });
  if (login.status !== 200) throw new Error('login failed: ' + JSON.stringify(login.body));
  const change = await c.post('/api/v1/auth/change-password', { currentPassword: temporaryPassword, newPassword: NEW_PASSWORD });
  if (change.status !== 200) throw new Error('change failed: ' + JSON.stringify(change.body));
  return c;
}

let codeCounter = 0;
export async function newWholesaler(ownerDb: Db, app: App) {
  codeCounter += 1;
  // The browser tests run in more than one process
  const loginCode = `test-${process.pid}-${Date.now() % 100000}-${codeCounter}`;
  const ownerPhone = uniquePhone();
  const w = await createWholesaler(ownerDb, { name: 'Test ' + loginCode, loginCode, ownerName: 'Owner', ownerPhone });
  const owner = await firstLogin(app, loginCode, ownerPhone, w.temporaryPassword);
  return { ...w, ownerPhone, owner };
}

// Stands in for the LLM. `reply` gets each question and returns the output, null for an unusable answer, or throws.
export function fakeAi(reply: (q: AiQuestion<unknown>) => unknown, costUsd = 0.01) {
  const asked: Array<AiQuestion<unknown>> = [];
  const ai: AiClient = {
    model: 'fake-model',
    async ask<T>(q: AiQuestion<T>): Promise<AiAnswer<T>> {
      asked.push(q);
      const output = reply(q);
      return { model: 'fake-model', inputTokens: 100, outputTokens: 50, costUsd, output: output === null ? null : q.schema.parse(output) };
    },
  };
  return { ai, asked };
}

// Stands in for speech-to-text. `reply` returns what was heard, or throws.
export function fakeSpeech(reply: () => { text: string; seconds: number | null }) {
  const sent: Array<Parameters<SpeechClient['transcribe']>[0]> = [];
  const speech: SpeechClient = {
    model: 'scribe_v2',
    async transcribe(q) {
      sent.push(q);
      return reply();
    },
  };
  return { speech, sent };
}
