import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createShopServer } from '../src/http.js';
import { openStore, products, validateOrder } from '../src/store.js';
import { createBot, orderMessage, shop } from '../src/telegram.js';

const first = products[0];
const sample = () => ({
  requestId: randomUUID(),
  name: 'Тестове Замовлення',
  phone: '+38 (000) 000-00-00',
  city: 'Київ',
  branch: '№ 12',
  telegram: '@sky_test',
  payment: 'cod',
  items: [{ id: first.id, size: first.sizes[0], qty: 2, price: 1 }],
});
const manager = {
  text: '/start',
  chat: { type: 'private', id: 123 },
  from: { id: 123, username: 'SkyShop_MANAGER' },
};
function harness(t, handler, db = openStore(':memory:')) {
  const calls = [];
  const api = async (method, args) => {
    calls.push({ method, ...args });
    if (handler) return handler(method, args);
    return { message_id: 999 };
  };
  const bot = createBot({ api, db, deposit: 200, site: 'https://sky-shop.example', interval: 0 });
  t.after(async () => {
    await bot.stop();
    db.close();
  });
  return { bot, db, calls };
}
async function web(t, state) {
  const server = createShopServer({ ...state, deposit: 200 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  return {
    get: (path) => fetch(base + path),
    post: (data, headers = {}) =>
      fetch(base + '/api/orders', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json', ...headers },
      }),
  };
}

test('Catalogue images, main page, public API and privacy boundaries', async (t) => {
  const state = harness(t),
    { get } = await web(t, state);
  assert.equal((await get('/')).status, 200);
  assert.equal((await get('/healthz')).status, 200);
  const info = await (await get('/api/shop')).json();
  assert.equal(info.products.length, products.length);
  assert.equal(info.deposit, 200);
  assert.ok(!('token' in info));
  for (const p of products) {
    assert.ok(existsSync(new URL('../public' + p.image, import.meta.url)));
    assert.equal((await get(p.image)).status, 200);
  }
  for (const p of [
    '/.env',
    '/data/shop.sqlite',
    '/server.js',
    '/src/store.js',
    '/api/orders',
    '/img/%2e%2e/.env',
  ]) {
    assert.equal((await get(p)).status, 404);
  }
});

test('Authoritative prices, phone normalization, both payment modes', () => {
  const input = sample();
  const order = validateOrder(input, 200);
  assert.equal(order.phone, '+380000000000');
  assert.equal(order.telegram, 'sky_test');
  assert.equal(order.total, first.price * 2);
  assert.equal(order.prepay, Math.min(order.total, 200));
  assert.equal(validateOrder({ ...input, payment: 'card' }, 200).prepay, order.total);
  assert.equal(validateOrder({ ...input, phone: '0000000000' }, 200).phone, order.phone);
});

test('Reject malformed requests, bogus sizes, prices and overfull orders', () => {
  const input = sample();
  for (const patch of [
    { name: 'Тест' },
    { phone: '123' },
    { city: '' },
    { branch: '--' },
    { telegram: '?x' },
    { payment: 'invalid' },
    { expectedTotal: 1 },
    { items: [] },
    { items: [null] },
    { items: [{ ...input.items[0], qty: 0 }] },
    { items: [{ ...input.items[0], qty: 1.2 }] },
    { items: [{ ...input.items[0], qty: 11 }] },
    { items: [{ ...input.items[0], size: 'unknown-size' }] },
    { items: [...input.items, ...input.items] },
    { items: Array(21).fill(input.items[0]) },
  ])
    assert.throws(() => validateOrder({ ...input, ...patch }, 200));
});

test('Manager registration is private, case-insensitive, pinned to the first account', async (t) => {
  const { db, bot, calls } = harness(t);
  await bot.onMessage({ ...manager, chat: { ...manager.chat, type: 'group' } });
  await bot.onMessage({ ...manager, from: { ...manager.from, id: 456 } });
  assert.equal(calls.length, 0);
  await bot.onMessage({ ...manager, text: '/setadmin', from: { id: 123, username: 'anyone' } });
  assert.equal(db.get('manager'), undefined);
  assert.match(calls.at(-1).text, /лише менеджеру/);
  await bot.onMessage({ ...manager, text: '/setadmin' });
  assert.equal(db.get('manager'), '123');
  await bot.onMessage({ ...manager, chat: { type: 'private', id: 789 }, from: { ...manager.from, id: 789 } });
  assert.equal(db.get('manager'), '123');
});

test('Telegram client gets site, contact links and copy button, never gains privileges', async (t) => {
  const { calls, bot, db } = harness(t);
  await bot.onMessage({ ...manager, from: { id: 123, username: 'client' } });
  const buttons = calls[0].reply_markup.inline_keyboard.flat();
  assert.deepEqual(
    buttons.filter((b) => b.url).map((b) => b.url),
    ['https://sky-shop.example', 'https://t.me/' + shop.channel, 'https://t.me/' + shop.manager],
  );
  assert.equal(buttons.at(-1).copy_text.text, shop.card);
  assert.equal(db.get('manager'), undefined);
});

test('POST → SQLite → Telegram sendMessage, with no duplicate on retry', async (t) => {
  const state = harness(t),
    { db, bot, calls } = state;
  await bot.onMessage(manager);
  const { post } = await web(t, state);
  const input = sample();
  const res = await post(input);
  assert.equal(res.status, 201);
  const order = await res.json();
  assert.equal(order.delivered, true);
  const message = calls.at(-1);
  assert.equal(message.method, 'sendMessage');
  assert.equal(message.chat_id, 123);
  for (const value of [
    order.id,
    first.name,
    first.sizes[0],
    input.name,
    input.telegram,
    'Київ',
    '№ 12',
    String(Math.min(200, first.price * 2)),
    'Післяплата',
  ])
    assert.ok(message.text.includes(value));
  assert.equal(db.count(), 0);
  assert.equal((await (await post(input)).json()).id, order.id);
  assert.equal((await post({ ...input, city: 'Львів' })).status, 409);
  assert.equal(calls.length, 2);
});

test('Order survives process restart and waits until manager presses /start', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sky-shop-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const file = join(dir, 'test.sqlite');
  const firstDB = openStore(file);
  const order = firstDB.save(sample(), 200);
  assert.equal(firstDB.isSent(order.id), false);
  firstDB.close();
  const { db, bot, calls } = harness(t, null, openStore(file));
  await bot.flush();
  assert.equal(db.count(), 1);
  assert.equal(calls.length, 0);
  await bot.onMessage(manager);
  assert.equal(calls.length, 2);
  assert.ok(db.isSent(order.id));
  const reopened = openStore(file);
  assert.equal(reopened.get('manager'), '123');
  assert.equal(reopened.count(), 0);
  reopened.close();
});

test('Transient Telegram error is retried without losing the order', async (t) => {
  let fail = true;
  const { db, bot, calls } = harness(t, () => {
    if (fail) throw Object.assign(new Error('test'), { code: 429, retry: 0.01 });
    return { message_id: 41 };
  });
  db.set('manager', 123);
  const order = db.save(sample(), 200);
  await bot.flush();
  assert.equal(db.count(), 1);
  fail = false;
  await new Promise((r) => setTimeout(r, 40));
  await Promise.all([bot.flush(), bot.flush()]);
  assert.ok(db.isSent(order.id));
  assert.equal(calls.length, 2);
});

test('No format injection in Telegram and no cross-site order submissions', async (t) => {
  const state = harness(t);
  const { post } = await web(t, state);
  const input = { ...sample(), city: 'Київ <b>місто</b> & околиці' };
  const result = state.db.save(input, 200);
  assert.ok(result.id);
  assert.match(orderMessage(state.db.next()), /&lt;b&gt;місто&lt;\/b&gt; &amp;/);
  assert.equal((await post(sample(), { Origin: 'https://invalid.test' })).status, 403);
  assert.equal((await post(sample(), { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post({ ...sample(), name: 'X'.repeat(17000) })).status, 413);
  assert.equal((await post({})).status, 400);
});
