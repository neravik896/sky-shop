import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

export const products = JSON.parse(readFileSync(new URL('../products.json', import.meta.url)));
export const inventory = new Map(products.map((p) => [p.id, p]));
if (
  !products.length ||
  inventory.size !== products.length ||
  products.some(
    (p) =>
      !/^[a-z0-9-]+$/.test(p.id) ||
      !p.name ||
      p.name.length > 70 ||
      !p.category ||
      !Number.isSafeInteger(p.price) ||
      p.price < 1 ||
      p.price > 1e7 ||
      !Array.isArray(p.sizes) ||
      !p.sizes.length ||
      p.sizes.some((s) => typeof s !== 'string' || !s || s.length > 16) ||
      !/^\/img\/[a-z0-9_-]+\.(webp|jpg|png|avif)$/.test(p.image),
  )
)
  throw new Error('Перевірте products.json');

export let version = randomUUID();
export const catalog = {
  products,
  replace(items) {
    products.splice(0, products.length, ...items);
    inventory.clear();
    for (const p of products) inventory.set(p.id, p);
    version = randomUUID();
  },
};
export class ShopError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function field(value, label, max) {
  if (
    typeof value !== 'string' ||
    value.trim().length < 1 ||
    value.length > max ||
    /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)
  ) {
    throw new ShopError('Перевірте поле «' + label + '».');
  }
  return value.trim().replace(/\s+/g, ' ');
}

export function validateOrder(input, deposit) {
  const name = field(input.name, 'ПІБ', 95);
  if (!/^[\p{L}’ʼ'. -]+$/u.test(name) || !/\p{L}.* \p{L}/u.test(name))
    throw new ShopError('Вкажіть прізвище та ім’я.');
  let phone = field(input.phone, 'Телефон', 30).replace(/[() -]/g, '');
  if (/^0\d{9}$/.test(phone)) phone = '38' + phone;
  if (!/^\+?380\d{9}$/.test(phone)) throw new ShopError('Перевірте український номер телефону.');
  phone = '+' + phone.replace(/^\+/, '');
  const telegram = field(input.telegram, 'Telegram', 33).replace(/^@/, '');
  if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(telegram))
    throw new ShopError('Вкажіть Telegram у форматі @username.');
  const city = field(input.city, 'Місто', 75);
  const branch = field(input.branch, 'Відділення Нової пошти', 100);
  if (!/\p{L}/u.test(city) || !/\d/.test(branch)) throw new ShopError('Перевірте місто й номер відділення.');
  const payment = input.payment;
  if (!['card', 'cod'].includes(payment)) throw new ShopError('Оберіть спосіб оплати.');
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > 20)
    throw new ShopError('Кошик має містити від 1 до 20 позицій.');
  const seen = new Set();
  let total = 0;
  const items = input.items.map((line) => {
    const product = inventory.get(line?.id);
    if (!product || product.inquiry || !product.sizes.includes(line.size))
      throw new ShopError('Перевірте товар і розмір у кошику.');
    const { size, qty } = line;
    const shade = line.shade ? field(line.shade, 'Колір', 25) : '';
    const key = JSON.stringify([product.id, size, shade]);
    if (seen.has(key) || !Number.isInteger(qty) || qty < 1 || qty > 10)
      throw new ShopError('Перевірте кількість товару. Максимум 10 одиниць одного розміру.');
    seen.add(key);
    total += qty * product.price;
    return { id: product.id, name: product.name, size, qty, price: product.price, post: product.post, shade };
  });
  if (input.expectedTotal !== undefined && total !== input.expectedTotal)
    throw new ShopError('Ціна змінилася. Оновіть сторінку та перевірте кошик.', 409);
  return {
    name,
    phone,
    telegram,
    city,
    branch,
    payment,
    items,
    total,
    prepay: payment === 'card' ? total : Math.min(deposit, total),
  };
}

export function openStore(filename, cloud) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, request_id TEXT UNIQUE NOT NULL, payload TEXT NOT NULL,
      created INTEGER NOT NULL, sent INTEGER, message_id INTEGER,
      attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS pending ON orders(retry_at,created) WHERE sent IS NULL;
  `);
  const get = (key) => db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value;
  const restoreSetting = (key, value) =>
    db.prepare('INSERT OR REPLACE INTO settings VALUES (?,?)').run(key, String(value));
  const set = (key, value) => {
    restoreSetting(key, value);
    cloud?.track(key, value);
  };
  function restoreOrder(row) {
    db.prepare(
      'INSERT OR REPLACE INTO orders(id,request_id,payload,created,sent,message_id) VALUES (?,?,?,?,?,?)',
    ).run(row.id, row.request_id, row.payload, row.created, row.sent ?? null, row.message_id ?? null);
  }
  return {
    get,
    set,
    restoreOrder,
    restoreSetting,
    persist() {
      return cloud?.flush();
    },
    async acceptOrder(input, deposit) {
      if (!cloud) return this.save(input, deposit);
      if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input?.requestId))
        throw new ShopError('Оновіть сторінку.');
      const order = validateOrder(input, deposit);
      const id = 'SKY-' + randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase();
      const payload = JSON.stringify(order);
      const row = await cloud.call('save', { id, request_id: input.requestId, payload, created: Date.now() });
      if (row.payload !== payload) throw new ShopError('Дані замовлення змінилися.', 409);
      if (!this.isSent(row.id)) restoreOrder(row);
      return { id: row.id, total: order.total, prepay: order.prepay, duplicate: row.id !== id };
    },
    entries(prefix) {
      return db
        .prepare('SELECT key,value FROM settings WHERE key LIKE ?')
        .all(prefix + '%')
        .map((o) => [o.key, o.value]);
    },
    save(input, deposit) {
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(input?.requestId))
        throw new ShopError('Оновіть сторінку та спробуйте ще раз.');
      const order = validateOrder(input, deposit);
      const payload = JSON.stringify(order);
      const previous = db
        .prepare('SELECT id, payload, sent FROM orders WHERE request_id=?')
        .get(input.requestId);
      if (previous && previous.payload !== payload)
        throw new ShopError('Дані замовлення змінилися. Перевірте кошик.', 409);
      const id = previous?.id ?? 'SKY-' + randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase();
      if (!previous)
        db.prepare('INSERT INTO orders(id,request_id,payload,created) VALUES(?,?,?,?)').run(
          id,
          input.requestId,
          payload,
          Date.now(),
        );
      return { id, total: order.total, prepay: order.prepay, duplicate: !!previous };
    },
    next() {
      const row = db
        .prepare('SELECT * FROM orders WHERE sent IS NULL AND retry_at<=? ORDER BY created, rowid LIMIT 1')
        .get(Date.now());
      if (row) return { ...row, data: JSON.parse(row.payload) };
    },
    retry(id, delay) {
      db.prepare('UPDATE orders SET attempts=attempts+1, retry_at=? WHERE id=?').run(Date.now() + delay, id);
    },
    wake() {
      db.exec('UPDATE orders SET retry_at=0 WHERE sent IS NULL');
    },
    delivered(id, messageId) {
      db.prepare('UPDATE orders SET sent=?,message_id=? WHERE id=?').run(Date.now(), messageId, id);
      if (cloud) return cloud.call('sent', { id, message_id: messageId });
    },
    isSent(id) {
      return !!db.prepare('SELECT sent FROM orders WHERE id=?').get(id)?.sent;
    },
    count() {
      return db.prepare('SELECT count(*) AS n FROM orders WHERE sent IS NULL').get().n;
    },
    close() {
      db.close();
    },
  };
}
