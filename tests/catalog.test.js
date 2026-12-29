import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHANNEL_ID, parsePost } from '../src/catalog.js';
import { openStore, catalog, products, validateOrder } from '../src/store.js';
import { createSync, previewAlbums } from '../src/sync.js';
import { createBot, orderMessage } from '../src/telegram.js';
const text = 'Зіп-худі Stone Island\n➖розміра:\nS, M, L, XL 🧾\n➖доставка: 1-2 дні 📦\n➖ціна: 2️⃣0️⃣0️⃣0️⃣🔤';
const msg = (mid, caption) => ({
  message_id: mid,
  chat: { type: 'channel', id: CHANNEL_ID },
  media_group_id: '451',
  photo: [{ file_id: 'photo' + mid, file_unique_id: 'unique' + mid }],
  caption,
});
test('Catalog photographs and unique variant IDs', () => {
  assert.equal(new Set(products.map((p) => p.id)).size, products.length);
  for (const p of products) {
    assert.ok(p.sizes.length > 0 && p.price > 0);
    for (const img of p.images || [p.image])
      assert.ok(existsSync(new URL('../public' + img, import.meta.url)), img);
  }
});
test('Caption rules: emoji prices, size ranges, availability, posts without products', () => {
  const parse = (t) => parsePost(t, 100, ['/img/a.jpg']);
  assert.equal(parse(text)[0].price, 2000);
  assert.deepEqual(parse('Кросівки Jordan 13\nРозміри: 41-44\nЦіна: 2 750 грн')[0].sizes, [
    '41',
    '42',
    '43',
    '44',
  ]);
  assert.deepEqual(parse('Худі\nРозмір: XS-L\nЦіна: 899')[0].sizes, ['XS', 'S', 'M', 'L']);
  assert.equal(parse(text + '\n#hide').length, 0);
  assert.equal(parse('Розіграш! Підпишіться на канал').length, 0);
  assert.equal(parse('Худі\nЦіна: 499').length, 0);
  assert.equal(parse('Худі\nРозмір: M\nЦіна: 1999-2300')[0].inquiry, true);
  assert.equal(parse('Худі\nРозмір: M\nЦіна: 19.99 €').length, 0);
});
test('Public preview extracts captions and album photos without following caption links', () => {
  const result = previewAlbums(
    `<div data-post="sky_shop15/9511"><a class="tgme_widget_message_photo_wrap" style="background-image:url('https://cdn.telegram-cdn.org/abc.jpg')" href="https://t.me/sky_shop15/9511?single"></a><div class="tgme_widget_message_text js-message_text"><b>Худі</b><br/>Розмір: M<br/>Ціна: 999</div></div>`,
  );
  assert.equal(result[0].photos[0].mid, 9511);
  assert.equal(parsePost(result[0].caption, 9511, ['test.jpg'])[0].price, 999);
});
test('Bot receives channel posts, persists album, retries photos, edits, orders and hides sold products', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sky-sync-'));
  const db = openStore(join(dir, 'test.db'));
  const initial = products.slice();
  let calls = 0,
    fail = true;
  const api = async (method, args, signal) => {
    if (method === 'getUpdates') {
      assert.ok(
        args.allowed_updates.includes('channel_post') && args.allowed_updates.includes('edited_channel_post'),
      );
      if (!calls++)
        return [
          { update_id: 101, channel_post: msg(99992) },
          { update_id: 102, channel_post: msg(99991, text) },
        ];
      return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(new Error('stopped')), { once: true }),
      );
    }
    if (method === 'getFile') return { file_path: 'photos/' + args.file_id + '.jpg' };
    if (method === 'getMe') return { username: 'skyshop_order_bot', first_name: 'SKY SHOP | ЗАМОВЛЕННЯ' };
    return {};
  };
  const config = {
    db,
    dir,
    api,
    catalog,
    backup: false,
    download: async () => {
      if (fail) throw new Error('network');
      return Buffer.from([255, 216, 255, 217]);
    },
  };
  let sync = createSync(config);
  const bot = createBot({ db, api, sync, deposit: 200 });
  t.after(async () => {
    await bot.stop();
    await sync.stop();
    db.close();
    catalog.replace(initial);
    rmSync(dir, { recursive: true, force: true });
  });
  bot.start();
  await new Promise((resolve) => setTimeout(resolve, 35));
  await bot.stop();
  assert.equal(db.get('offset'), '103');
  await sync.runDue(true);
  assert.equal(products.length, initial.length);
  fail = false;
  await sync.stop();
  sync = createSync(config);
  await sync.runDue(true);
  assert.equal(products.length, initial.length + 1);
  assert.equal(products[0].images.length, 2);
  assert.equal(products[0].post, 99991);
  assert.equal(products[0].price, 2000);
  sync.accept({ ...msg(99991, text), chat: { type: 'channel', id: 99 } });
  sync.accept(msg(99991, text.replace('2️⃣0️⃣0️⃣0️⃣', '1799')));
  await sync.runDue(true);
  assert.equal(products[0].price, 1799);
  assert.equal(products.length, initial.length + 1);
  assert.equal(products[0].images.length, 2);
  const input = {
    name: 'Тестове Замовлення',
    city: 'Київ',
    branch: '5',
    phone: '0000000000',
    telegram: 'sky_test',
    payment: 'cod',
    items: [{ id: 'tg-99991', size: 'S', qty: 1, shade: 'чорний' }],
  };
  const data = validateOrder(input, 200);
  assert.equal(data.total, 1799);
  assert.match(orderMessage({ id: 'TEST', data, created: Date.now() }), /sky_shop15\/99991.*чорний/);
  sync.accept({
    chat: msg(1).chat,
    message_id: 99993,
    text: 'Нова ціна 1590 грн',
    reply_to_message: { message_id: 99991 },
  });
  assert.equal(products[0].price, 1590);
  sync.accept({
    chat: msg(1).chat,
    message_id: 99994,
    text: 'Продано',
    reply_to_message: { message_id: 99991 },
  });
  assert.equal(products.length, initial.length);
  assert.throws(() => validateOrder(input, 200));
});
