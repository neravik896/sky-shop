import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { shop } from './telegram.js';
import { products, version, ShopError } from './store.js';

const staticRoot = new URL('../public/', import.meta.url);
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.avif': 'image/avif',
  '.ttf': 'font/ttf',
};

async function body(req, limit = 16384) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
    throw new ShopError('Потрібен формат JSON.', 415);
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    if ((length += chunk.length) > limit) throw new ShopError('Запит надто великий.', 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new ShopError('Некоректний формат даних.');
  }
}

export function createShopServer({ db, bot, deposit, media, webhook, cloud, render = false }) {
  const limits = new Map();
  function limit(req) {
    const ip =
      (render && req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()) || req.socket.remoteAddress;
    const now = Date.now();
    for (const [key, bucket] of limits) if (now > bucket.expires) limits.delete(key);
    if (!limits.has(ip)) limits.set(ip, { count: 0, expires: now + 60000 });
    if (++limits.get(ip).count > 15) throw new ShopError('Забагато запитів. Спробуйте за хвилину.', 429);
  }
  return createServer({ requestTimeout: 15000, headersTimeout: 12000 }, async (req, res) => {
    res.setHeader(
      'Content-Security-Policy',
      (cloud ? "img-src 'self' " + new URL(cloud.urlFor('')).origin + '; ' : '') +
        "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    const json = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value));
    };
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path === '/api/telegram' && webhook && bot && req.method === 'POST') {
        if (req.headers['x-telegram-bot-api-secret-token'] !== webhook)
          return json(403, { error: 'Forbidden' });
        await bot.receive(await body(req, 1048576));
        return json(200, { ok: true });
      }
      if (path === '/api/orders' && req.method === 'POST') {
        if (
          req.headers['sec-fetch-site'] === 'cross-site' ||
          (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
        )
          throw new ShopError('Запит з іншого сайту відхилено.', 403);
        limit(req);
        const order = await db.acceptOrder(await body(req), deposit);
        if (bot) {
          const delivery = bot
            .flush()
            .catch(() => console.warn('Замовлення збережено для повторної спроби.'));
          let timer;
          await Promise.race([
            delivery,
            new Promise((resolve) => {
              timer = setTimeout(resolve, 2500);
            }),
          ]);
          clearTimeout(timer);
        }
        return json(order.duplicate ? 200 : 201, { ...order, delivered: db.isSent(order.id) });
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new ShopError('Метод не підтримується.', 405);
      if (path === '/healthz') return json(200, { ok: true, telegram: bot?.online ?? false });
      if (path === '/api/shop') return json(200, { products, deposit, version, ...shop });
      if (path === '/api/version') return json(200, { version });
      if (media && /^\/media\/tg-[0-9]+-[a-z0-9_-]+\.jpg$/i.test(path)) {
        if (cloud) {
          res.writeHead(302, { Location: cloud.urlFor(path.slice(7)) });
          return res.end();
        }
        const data = await readFile(join(media, path.slice(7)));
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
        return res.end(data);
      }
      const file = path === '/' ? 'index.html' : path.slice(1);
      const type = mime[extname(file)];
      if (!type || !/^(?:(?:fonts|img)\/)?[a-zA-Z0-9_-]+\.[a-z]+$/.test(file))
        throw new ShopError('Сторінку не знайдено.', 404);
      const data = await readFile(new URL(file, staticRoot));
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': data.length,
        'Cache-Control': /^(fonts|img)\//.test(file) ? 'public, max-age=3600' : 'no-cache',
      });
      res.end(data);
    } catch (error) {
      if (error instanceof ShopError) return json(error.status, { error: error.message });
      if (error.code === 'ENOENT') return json(404, { error: 'Файл не знайдено.' });
      console.error('Помилка HTTP:', error.code || error.name);
      json(500, { error: 'Помилка сервера. Спробуйте ще раз.' });
    }
  });
}
