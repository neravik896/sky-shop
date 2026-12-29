import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createShopServer } from './src/http.js';
import { cloudStore } from './src/cloud.js';
import { createSync } from './src/sync.js';
import { openStore, catalog } from './src/store.js';
import { telegramAPI, createBot, shop } from './src/telegram.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const envPath = resolve(root, '.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);
process.umask(0o077);
const env = process.env;
shop.card = env.SHOP_CARD || shop.card;
const host = env.HOST || (env.RENDER ? '0.0.0.0' : '127.0.0.1');
const port = Number(env.PORT || 3000);
const deposit = Number(env.COD_DEPOSIT || 200);
const site = env.SITE_URL || env.RENDER_EXTERNAL_URL || '';
const dir = resolve(root, env.DATA_DIR || 'data');
if (site && new URL(site).protocol !== 'https:') throw new Error('SITE_URL має починатися з https://');
if (!Number.isSafeInteger(deposit) || deposit < 1) throw new Error('Перевірте COD_DEPOSIT');
if (env.MANAGER_ID && !/^\d+$/.test(env.MANAGER_ID)) throw new Error('Перевірте MANAGER_ID');
if (env.RENDER && !env.BOT_TOKEN) throw new Error('Додайте BOT_TOKEN у Render');
mkdirSync(dir, { recursive: true, mode: 0o700 });
const cloud = env.SKY_API_URL && env.SKY_API_SECRET ? cloudStore(env.SKY_API_URL, env.SKY_API_SECRET) : null;
const webhook = env.WEBHOOK_SECRET;
if (env.RENDER && (!webhook || !site || !cloud || !env.SHOP_CARD))
  throw new Error('Перевірте налаштування Render');
const db = openStore(cloud ? ':memory:' : resolve(dir, 'shop.sqlite'), cloud);
if (cloud) await cloud.restore(db);
const api = telegramAPI(env.BOT_TOKEN);
const sync = createSync({
  api,
  db,
  dir,
  catalog,
  cloud,
  token: env.BOT_TOKEN,
  backup: env.CHANNEL_PREVIEW !== '0',
});
const bot = env.BOT_TOKEN
  ? createBot({ db, api, sync, webhook, site, deposit, managerId: env.MANAGER_ID })
  : null;
const server = createShopServer({
  db,
  bot,
  deposit,
  media: sync.media,
  webhook,
  cloud,
  render: !!env.RENDER,
});
server.listen(port, host, () => {
  console.log('SKY SHOP: ' + (site || 'http://' + host + ':' + port));
  if (bot) {
    bot.start();
    sync.start();
  } else console.warn('BOT_TOKEN відсутній. Замовлення зберігаються в черзі.');
});
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  await new Promise((done) => server.close(done));
  await bot?.stop();
  await sync.stop();
  await db.persist();
  db.close();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
