import request from 'supertest';
import { expect, it } from 'vitest';
import { setup } from './helpers';
import { newWorld, steps } from './world';

// The first steps of a new owner (OWN-19), and the invoice of an order (ACC-01)

const { app, ownerDb } = setup();

it('the start list is only for the owner, and goes away with the first order', async () => {
  const w = await newWorld(ownerDb, app);
  const start = async (by = w.owner) => (await by.get('/api/v1/dashboard').expect(200)).body.start;
  expect(await start()).toMatchObject({ products: false, stock: false, customers: true, employees: true });
  expect(await start(w.as.stock_manager)).toBeUndefined();
  const id = await w.product('First', { stock: 5 });
  expect(await start()).toMatchObject({ products: true, stock: true });

  const s = steps(w);
  const waiting = await s.order(id, 1);
  expect(await start()).toBeNull();
  const seen = async (orderId: string, by = w.owner) => (await by.get(`/api/v1/orders/${orderId}`).expect(200)).body.invoiceId;
  expect(await seen(waiting.id)).toBeNull();
  const { orderId } = await s.delivered(id, 1);
  const invoiceId = await seen(orderId);
  await w.owner.get(`/api/v1/invoices/${invoiceId}`).expect(200);
  expect(await seen(orderId, w.as.customer)).toBe(invoiceId);
  // Someone who cannot open invoices gets no link to one
  expect(await seen(orderId, w.as.stock_manager)).toBeNull();
});

it('health says when the database answers', async () => {
  expect((await request(app).get('/health')).body).toEqual({ ok: true });
});
